// Reproduce restricted image builds without weakening the runtime sandbox.
// Every command owns an offline, bounded container and leaves no server running.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';

const exec = promisify(execFile);
const env = {...process.env};
for (const key of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete env[key];
const docker = async (args, timeout = 45000) => {
  try {
    const result = await exec('docker', ['--host=unix:///var/run/docker.sock', ...args], {env, timeout, maxBuffer: 1024 * 1024});
    return {...result, code: 0};
  } catch (error) {
    if (error.killed || error.signal || typeof error.code !== 'number') throw error;
    return {stdout: error.stdout || '', stderr: error.stderr || '', code: error.code};
  }
};
const container = async (options, command, memory = '384m') => {
  const name = 'strobot-compiler-portability-' + randomUUID().slice(0, 8);
  try {
    return await docker(['run', '--rm', '--name', name, '--network', 'none', '--memory', memory,
      '--cpus', '1.5', '--pids-limit', '64', ...options, 'strobot-hardware-compiler:test', ...command]);
  } finally {
    await docker(['rm', '-f', name], 10000).catch(() => {});
  }
};

const build = await container(['--cap-drop', 'MKNOD', '--entrypoint', '/bin/sh'], ['-c', `
set -eu
if mknod /tmp/forbidden-null-probe c 1 3 2>/tmp/forbidden-null-error; then
  echo 'Fixture must actually deny mknod' >&2
  exit 1
fi
test ! -e /tmp/forbidden-null-probe
test ! -e /sandbox/dev/null
rm -rf /sandbox
/bin/sh /opt/build-sandbox.sh
test ! -e /sandbox/dev/null
test -x /sandbox/usr/bin/arduino-builder
echo BUILD_WITHOUT_MKNOD_OK
`], '768m');
assert.equal(build.code, 0, build.stderr);
assert.match(build.stdout, /BUILD_WITHOUT_MKNOD_OK/);
console.log('PASS compiler image preparation works with CAP_MKNOD denied and leaves runtime device provisioning to startup');

const ready = await container([], ['node', '--input-type=module', '-e', `
import assert from 'node:assert/strict';
import {open,stat} from 'node:fs/promises';
import {UnoCompiler} from '/app/compile.mjs';
const metadata=await stat('/sandbox/dev/null');
assert.equal(metadata.isCharacterDevice(),true);
assert.equal(metadata.rdev,259,'Linux null device must be character device 1:3');
const handle=await open('/sandbox/dev/null','r+');
try {
  assert.equal((await handle.write(Buffer.alloc(64,97))).bytesWritten,64);
  assert.equal((await handle.read(Buffer.alloc(16),0,16,null)).bytesRead,0);
} finally {await handle.close();}
assert.equal((await stat('/sandbox/dev/null')).size,0);
assert.equal(await new UnoCompiler().ready(),true);
console.log('REAL_NULL_AND_SANDBOX_READY');
`]);
assert.equal(ready.code, 0, ready.stderr);
assert.match(ready.stdout, /REAL_NULL_AND_SANDBOX_READY/);
console.log('PASS runtime startup provisions the real character null device with discard/EOF semantics before starting the application');

for (const [capability, explanation] of [['MKNOD', /CAP_MKNOD/i], ['SYS_CHROOT', /chroot/i]]) {
  const denied = await container(['--cap-drop', capability], ['node', '-e', 'console.log("APPLICATION_COMMAND_STARTED")']);
  assert.notEqual(denied.code, 0, `startup must fail when ${capability} is unavailable`);
  const output = denied.stdout + denied.stderr;
  assert.match(output, /HARDWARE_SANDBOX_UNAVAILABLE/);
  assert.match(output, explanation);
  assert.doesNotMatch(output, /APPLICATION_COMMAND_STARTED/, 'the server command must never start with a broken sandbox');
  console.log(`PASS runtime fails closed before the application starts when ${capability} is denied`);
}
