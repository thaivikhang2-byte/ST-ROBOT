// Exercise the exact unprivileged deployment model: no capabilities, setuid,
// chroot, host device creation or network. Every owned container is cleaned up.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';

const exec = promisify(execFile);
const secret = 'fixture-only-portability-compiler-secret';
const env = {...process.env, HARDWARE_COMPILER_SECRET: secret};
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
const container = async script => {
  const name = 'strobot-compiler-portability-' + randomUUID().slice(0, 8);
  try {
    return await docker(['run', '--rm', '--name', name, '--network', 'none', '--memory', '384m',
      '--cpus', '1.5', '--pids-limit', '64', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
      '--user', '1000:1000', '-e', 'HARDWARE_COMPILER_SECRET', 'strobot-hardware-compiler:test',
      'node', '--input-type=module', '-e', script]);
  } finally {
    await docker(['rm', '-f', name], 10000).catch(() => {});
  }
};

const compile = await container(`
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {UnoCompiler,inspectHex} from '/app/compile.mjs';
assert.equal(process.getuid(),1000);
for (const [command,args] of [
  ['/bin/mknod',['/tmp/forbidden-null-probe','c','1','3']],
  ['/usr/sbin/chroot',['/','/bin/true']],
]) {
  const probe=spawnSync(command,args,{encoding:'utf8'});
  assert.equal(probe.error,undefined);
  assert.notEqual(probe.status,0);
  assert.match(probe.stderr,/Operation not permitted|Permission denied/i);
}
const compiler=new UnoCompiler();
assert.equal(await compiler.ready(),true);
const result=await compiler.compile({board:'arduino-uno-r3',source:'void setup(){pinMode(13,OUTPUT);}void loop(){digitalWrite(13,HIGH);delay(500);digitalWrite(13,LOW);delay(500);}'});
assert.ok(inspectHex(result.hex).flashBytes>500);
assert.match(result.compiler,/WebAssembly/);
console.log('COMPILED_WITHOUT_CAPABILITIES');
`);
assert.equal(compile.code, 0, compile.stderr);
assert.match(compile.stdout, /COMPILED_WITHOUT_CAPABILITIES/);
console.log('PASS genuine Uno compilation as UID1000 with every Linux capability dropped, no-new-privileges, denied mknod/chroot and no network');

const filesystem = await container(`
import assert from 'node:assert/strict';
import {writeFile,rm} from 'node:fs/promises';
import {loadWasmAssets,WASM_VENDOR} from '/app/wasm-assets.mjs';
const path='/tmp/actual-parent-private-file';
await writeFile(path,'PARENT_PRIVATE_VALUE');
try {
  const assets=await loadWasmAssets();
  const {default:create}=await import(new URL('cc1plus.mjs',WASM_VENDOR));
  const module=await create({noInitialRun:true,wasmBinary:assets.binaries.cc1plus,stdin:()=>null,stdout:()=>{},stderr:()=>{},print:()=>{},printErr:()=>{}});
  const FS=module.FS;
  assert.deepEqual(Object.keys(FS.filesystems),['MEMFS']);
  assert.ok(FS.isChrdev(FS.stat('/dev/null').mode));
  const stream=FS.open('/dev/null','r+');
  try {
    assert.equal(FS.write(stream,new Uint8Array([1,2,3]),0,3),3);
    assert.equal(FS.read(stream,new Uint8Array(16),0,16),0);
  } finally {FS.close(stream);}
  for(const target of [path,'/proc/1/environ','/app/server.mjs'])assert.throws(()=>FS.readFile(target));
  console.log('VIRTUAL_FILESYSTEM_ONLY');
} finally {await rm(path,{force:true});}
`);
assert.equal(filesystem.code, 0, filesystem.stderr);
assert.match(filesystem.stdout, /VIRTUAL_FILESYSTEM_ONLY/);
console.log('PASS null-device semantics live entirely in MEMFS; real parent files, application source and process environment stay inaccessible');

const corrupt = await container(`
import assert from 'node:assert/strict';
import {cp,appendFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const copy='/tmp/strobot-corrupt-toolchain';
try {
  await cp('/app',copy,{recursive:true});
  await appendFile(copy+'/vendor/avr-wasm-v1/cc1plus.mjs',' // tampered fixture');
  const child=spawnSync(process.execPath,[copy+'/server.mjs'],{encoding:'utf8',timeout:12000,env:{HARDWARE_COMPILER_SECRET:process.env.HARDWARE_COMPILER_SECRET,PORT:'8080'}});
  assert.equal(child.error,undefined,'corrupt assets must reject startup promptly instead of opening an HTTP server');
  assert.notEqual(child.status,0);
  assert.match(child.stdout+child.stderr,/HARDWARE_COMPILER_UNAVAILABLE|toolchain failed verification|checksum mismatch/i);
  assert.equal((child.stdout+child.stderr).includes(process.env.HARDWARE_COMPILER_SECRET),false);
  console.log('CORRUPT_TOOLCHAIN_STARTUP_REJECTED');
} finally {await rm(copy,{recursive:true,force:true});}
`);
assert.equal(corrupt.code, 0, corrupt.stderr);
assert.match(corrupt.stdout, /CORRUPT_TOOLCHAIN_STARTUP_REJECTED/);
console.log('PASS corrupted bundled toolchain is rejected before HTTP startup without exposing the worker credential');
