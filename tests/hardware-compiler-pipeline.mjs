// Actual AVR compilation through the frontend controller and backend gateway.
// Owns a short-lived isolated compiler container; never opens a physical port.
import assert from 'node:assert/strict';
import {randomBytes, randomUUID, createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createHardwareController} from '../frontend/src/modules/hardware/HardwareController.js';
import {parseUnoHex} from '../frontend/src/modules/hardware/UnoUploader.js';

const require = createRequire(new URL('../backend/package.json', import.meta.url));
require('reflect-metadata');
const {ConfigService} = require('@nestjs/config');
const {HardwareService} = require('./dist/modules/hardware/hardware.service.js');
const {HardwareCompilerTransport} = require('./dist/modules/hardware/hardware-transport.js');
const run = promisify(execFile);
const name = 'strobot-compiler-pipeline-' + randomUUID().slice(0, 8);
const workerSecret = randomBytes(32).toString('hex');
const env = {...process.env, HARDWARE_COMPILER_SECRET: workerSecret};
for (const key of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete env[key];
const docker = (...args) => run('docker', ['--host=unix:///var/run/docker.sock', ...args], {env, timeout: 15000, maxBuffer: 1024 * 1024});
const transport = new HardwareCompilerTransport();
const source = await readFile(new URL('./fixtures/uno-distance.ino', import.meta.url), 'utf8');
const ledEffectsSource = await readFile(new URL('./fixtures/uno-led-effects.ino', import.meta.url), 'utf8');
const slow = process.argv.includes('--slow');
const actor = {id: 'pipeline-learner', sessionId: 'pipeline-session'};
const requests = [], assetRequests = [];
let actorChecks = 0, deviceRequests = 0;
const end = setTimeout(() => { console.error('Compiler pipeline timed out'); void docker('rm', '-f', name).finally(() => process.exit(1)); }, slow ? 90000 : 100000);
try {
  await docker('run', '--detach', '--rm', '--name', name, '--memory', '384m', '--cpus', '1.5', '--pids-limit', '128',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--user', '1000:1000',
    '-p', '127.0.0.1::8080', '-e', 'HARDWARE_COMPILER_SECRET', 'strobot-hardware-compiler:test');
  const {stdout} = await docker('port', name, '8080/tcp');
  const address = stdout.trim(); assert.match(address, /^127\.0\.0\.1:\d+$/);
  const baseUrl = 'http://' + address;
  for (let attempt = 0; ; attempt++) {
    try { const response = await fetch(baseUrl + '/health', {signal: AbortSignal.timeout(1000)}); const body = await response.json(); if (response.ok && body.status === 'ok') break; }
    catch { /* Allow the owned worker process to bind. */ }
    assert.ok(attempt < 120, 'owned WebAssembly compiler must become ready'); await new Promise(resolve => setTimeout(resolve, 100));
  }
  // Keep cold startup separate from the deliberate slow-compilation regression.
  // The actual frontend readiness API is still exercised after throttling.
  if (slow) await docker('update', '--cpus', '0.1', name);
  const config = new ConfigService({NODE_ENV: 'test', HARDWARE_COMPILER_ALLOW_LOCAL_HTTP: true,
    HARDWARE_COMPILER_URL: baseUrl, HARDWARE_COMPILER_SECRET: workerSecret});
  const service = new HardwareService(config,
    {$transaction: async callback => callback({})},
    {actor: async (_tx, actual, permission) => { assert.equal(actual, actor); assert.equal(permission, 'learning:read'); actorChecks++; return actor; }},
    {getClient: () => ({eval: async () => 1})}, transport);
  const account = {user: {id: actor.id}, sessionVersion: 1, request: async (path, options) => {
    requests.push({path, options});
    if (path === '/v1/hardware/prepare') {
      assert.equal(options.method, 'POST');
      assert.equal(Object.hasOwn(options, 'body'), false, 'readiness must not contain private source');
      return service.prepare(actor, options.signal);
    }
    assert.equal(path, '/v1/hardware/compile', 'only fixed authenticated hardware routes are permitted');
    return service.compile(actor, options.body, options.signal);
  }};
  const controller = createHardwareController({account, secureContext: true,
    navigatorObject: {serial: {requestPort: () => { deviceRequests++; throw Error('No physical USB allowed in pipeline fixture'); }}},
    fetchImpl: async url => { assetRequests.push(String(url)); assert.ok(String(url).endsWith('/manifest.json'));
      return new Response(JSON.stringify({version: 1, board: 'arduino-uno-r3', entries: {}})); }});
  if (!slow) {
    const firmware = await controller.compile({board: 'arduino-uno-r3', source});
    assert.equal(firmware.origin, 'source');
    assert.equal(firmware.sourceHash, createHash('sha256').update(source).digest('hex'));
    assert.ok(parseUnoHex(firmware.hex).byteLength > 1000);
    const changed = await controller.compile({board: 'arduino-uno-r3', source: source.replace('delay(300)', 'delay(750)')});
    assert.notEqual(changed.sourceHash, firmware.sourceHash);
    assert.notEqual(changed.hex, firmware.hex, 'edited code must produce newly compiled firmware');
  }
  const ledEffectsStarted = performance.now();
  const ledEffects = await controller.compile({board: 'arduino-uno-r3', source: ledEffectsSource});
  const ledEffectsElapsedMs = Math.round(performance.now() - ledEffectsStarted);
  assert.equal(ledEffects.origin, 'source');
  assert.equal(ledEffects.sourceHash, createHash('sha256').update(ledEffectsSource).digest('hex'));
  assert.ok(parseUnoHex(ledEffects.hex).byteLength > 1500, 'the complete five-effect program must produce real Uno firmware');
  const requestsBeforeReuse = requests.length, reuseStarted = performance.now();
  const reused = await controller.compile({board: 'arduino-uno-r3', source: ledEffectsSource});
  const reuseElapsedMs = Math.round(performance.now() - reuseStarted);
  assert.equal(reused.hex, ledEffects.hex);
  assert.equal(reused.sourceHash, ledEffects.sourceHash);
  assert.equal(requests.length, requestsBeforeReuse, 'unchanged verified source reuses the current account/session firmware without another worker job');
  if (!slow) {
    await assert.rejects(controller.compile({board: 'arduino-uno-r3', source: source.replace('Serial.begin(9600);', 'Serial.NOT_A_FUNCTION(9600);')}),
      error => error.code === 'HARDWARE_COMPILE_FAILED');
    config.set('HARDWARE_COMPILER_SECRET', 'invalid-fixture-secret-not-a-real-credential');
    controller.clearPrivateData();
    await assert.rejects(controller.compile({board: 'arduino-uno-r3', source}), error => error.code === 'HARDWARE_COMPILER_AUTH_FAILED');
  }
  assert.equal(deviceRequests, 0);
  assert.deepEqual(requests.map(request => request.path), slow
    ? ['/v1/hardware/prepare', '/v1/hardware/compile']
    : ['/v1/hardware/prepare', '/v1/hardware/compile', '/v1/hardware/compile', '/v1/hardware/compile',
      '/v1/hardware/compile', '/v1/hardware/prepare', '/v1/hardware/compile']);
  assert.ok(actorChecks >= (slow ? 3 : 8));
  assert.equal(assetRequests.length, 1, 'only metadata manifest is fetched; no HEX download/import workaround');
  console.log(slow
    ? 'PASS slow Arduino pipeline: source-free readiness then the full five-effect LED program compiles at0.1CPU through the account gateway into exact-source Uno firmware within the bounded request; no HEX import or USB selection'
    : 'PASS real Arduino pipeline: source-free readiness precedes HC-SR04/9600, edited source and complete five-effect LED compilation; exact-source Uno firmware and explicit syntax/auth failures; no HEX import/download or USB selection');
  console.log(JSON.stringify({mode: slow ? 'slow-0.1cpu' : 'standard', ledEffectsElapsedMs, reuseElapsedMs,
    ledEffectsFirmwareBytes: parseUnoHex(ledEffects.hex).byteLength}));
} finally {
  clearTimeout(end);
  await docker('rm', '-f', name).catch(() => {});
  await transport.onModuleDestroy();
}
