import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { createHash } from 'node:crypto';
import {mkdtemp, mkdir, writeFile, symlink, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import { validateSource, diagnosticsFrom, inspectHex, CompileError, UnoCompiler } from '../compile.mjs';
import { createCompilerServer } from '../server.mjs';

const sketch = 'void setup(){pinMode(13,OUTPUT);}\nvoid loop(){digitalWrite(13,HIGH);delay(500);}\n';
const secret = 'test-only-compiler-secret-'.repeat(3);
const hexLine = (address, type, data = []) => {
  const bytes = [data.length, address >> 8, address & 255, type, ...data];
  bytes.push((-bytes.reduce((sum, value) => sum + value, 0)) & 255);
  return ':' + Buffer.from(bytes).toString('hex').toUpperCase();
};
const validHex = hexLine(0, 0, [0x0c, 0x94, 0x5c, 0]) + '\n' + hexLine(0, 1) + '\n';

test('readiness rejects a missing, regular-file or linked /dev/null even when the builder exists', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'strobot-compiler-readiness-'));
  try {
    const compiler = new UnoCompiler({sandboxRoot: root});
    assert.equal(await compiler.ready(), false);
    await mkdir(path.join(root, 'usr/bin'), {recursive: true});
    await mkdir(path.join(root, 'dev'));
    await writeFile(path.join(root, 'usr/bin/arduino-builder'), 'fixture');
    assert.equal(await compiler.ready(), false);
    await writeFile(path.join(root, 'dev/null'), '');
    assert.equal(await compiler.ready(), false);
    await rm(path.join(root, 'dev/null'));
    await symlink('/dev/null', path.join(root, 'dev/null'));
    assert.equal(await compiler.ready(), false);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test('validates exact source hashing, Uno-only target, byte bounds and supported literal includes', () => {
  assert.equal(validateSource(sketch, 'arduino-uno-r3'), createHash('sha256').update(sketch).digest('hex'));
  assert.doesNotThrow(() => validateSource('#include <Wire.h>\nSerial.println("asm .incbin");\n', 'arduino-uno-r3'));
  assert.doesNotThrow(() => validateSource('#/**/include <Arduino.h> // supported\n' + sketch, 'arduino-uno-r3'));
  assert.throws(() => validateSource(sketch, 'arduino-uno-r4'), error => error.code === 'HARDWARE_BOARD_UNSUPPORTED');
  for (const source of ['', 'x'.repeat(32769), '\0', 'đ'.repeat(17000)])
    assert.throws(() => validateSource(source, 'arduino-uno-r3'), error => error.code === 'HARDWARE_SOURCE_INVALID');
});

test('rejects filesystem includes, macro indirection, alternate include forms and inline assembler', () => {
  for (const source of [
    '#include "/etc/passwd"', '#include "../../app/secret"', '#include <../passwd>',
    '#define H "/etc/passwd"\n#include H', '#include_next <Arduino.h>',
    '#inc\\\nlude "/etc/passwd"', '#include /* comment */ "/etc/passwd"',
    '#pragma GCC dependency "/etc/passwd"', 'asm(".incbin \\"/proc/self/environ\\"");',
    '#define CONCAT(a,b) a ## b', '#if __has_include("/etc/passwd")\n#endif',
    '??=include "/etc/passwd"',
    '%:include "/etc/passwd"', '%:include_next <Arduino.h>', '#define CONCAT(a,b) a %:%: b',
  ]) assert.throws(() => validateSource(source, 'arduino-uno-r3'), CompileError, source);
});

test('accepts only complete, checksummed application HEX without bootloader writes or overlap', () => {
  assert.deepEqual(inspectHex(validHex), { flashBytes: 4, addressedBytes: 4 });
  for (const value of [validHex.replace('5C', '5D'), hexLine(0, 0, [1]),
    hexLine(0x7e00, 0, [1]) + '\n' + hexLine(0, 1),
    hexLine(0, 0, [1]) + '\n' + hexLine(0, 0, [2]) + '\n' + hexLine(0, 1),
    validHex + hexLine(0, 0, [1]), hexLine(0, 4, [1, 0]) + '\n' + validHex])
    assert.throws(() => inspectHex(value));
});

test('diagnostics expose learner line/column without compiler filesystem paths or arbitrary output', () => {
  const values = diagnosticsFrom('/tmp/job/sketch/sketch.ino:3:9: error: expected ;\n/app/private: TOP_SECRET\n/tmp/job/sketch/sketch.ino:5: warning: /usr/private/file not found');
  assert.deepEqual(values[0], { line: 3, column: 9, severity: 'error', message: 'expected ;' });
  assert.equal(JSON.stringify(values).includes('TOP_SECRET'), false);
  assert.equal(JSON.stringify(values).includes('/usr/private'), false);
});

test('HTTP authenticates before compilation, validates JSON and keeps health free of compilation', async () => {
  let calls = 0;
  const compiler = { ready: async () => true, compile: async input => {
    calls++; validateSource(input.source, input.board);
    return { board: input.board, hex: validHex, sourceHash: createHash('sha256').update(input.source).digest('hex'), diagnostics: [] };
  }};
  assert.throws(() => createCompilerServer({ secret: 'weak', compiler }));
  const server = createCompilerServer({ secret, compiler });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const request = (body, authorized = true) => fetch(url + '/compile', { method: 'POST', headers: {
    'Content-Type': 'application/json', ...(authorized ? { Authorization: 'Bearer ' + secret } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  try {
    assert.equal((await fetch(url + '/health')).status, 200); assert.equal(calls, 0);
    assert.equal((await request({ board: 'arduino-uno-r3', source: sketch }, false)).status, 401); assert.equal(calls, 0);
    assert.equal((await request('not JSON')).status, 400);
    assert.equal((await request({ board: 'arduino-uno-r3', source: sketch, shell: 'never' })).status, 400);
    assert.equal((await request({ board: 'unknown', source: sketch })).status, 400);
    const response = await request({ board: 'arduino-uno-r3', source: sketch });
    assert.equal(response.status, 200); assert.equal((await response.json()).hex, validHex);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal((await request('x'.repeat(65537))).status, 413);
    // Deliberately split a multibyte source across HTTP chunks.
    const source = '// cảm biến ánh sáng\n' + sketch;
    const payload = Buffer.from(JSON.stringify({ source, board: 'arduino-uno-r3' }));
    const received = await new Promise((resolve, reject) => {
      const req = http.request(url + '/compile', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret } }, res => {
        const chunks = []; res.on('data', value => chunks.push(value)); res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks))));
      });
      req.on('error', reject); for (const byte of payload) req.write(Buffer.from([byte])); req.end();
    });
    assert.equal(received.sourceHash, createHash('sha256').update(source).digest('hex'));
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
