import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {capWasmMemory} from '../wasm-memory.mjs';

const header = [0, 97, 115, 109, 1, 0, 0, 0];
const leb = (value, width = 0) => {
  const result = [];
  do { result.push(value & 127); value = Math.floor(value / 128); } while (value);
  while (result.length < width) result.push(0);
  return result.map((byte, index) => byte | (index < result.length - 1 ? 128 : 0));
};
const section = (kind, data) => [kind, ...leb(data.length), ...data];
const moduleBytes = (...sections) => Uint8Array.from([...header, ...sections.flat()]);
const memory = (minimum = 1, maximum = 32768, flags = 1) => section(5, [1, flags, ...leb(minimum), ...leb(maximum)]);
const exportedMemory = section(7, [1, 6, ...Buffer.from('memory'), 2, 0]);

test('enforces a lower engine memory maximum without modifying original bytes or later section offsets', () => {
  const original = moduleBytes(memory(), exportedMemory);
  const snapshot = Uint8Array.from(original);
  const capped = capWasmMemory(original, 8);
  assert.notEqual(capped, original);
  assert.deepEqual(original, snapshot);
  assert.equal(capped.length, original.length);
  assert.deepEqual(capped.slice(-exportedMemory.length), original.slice(-exportedMemory.length));
  const instance = new WebAssembly.Instance(new WebAssembly.Module(capped));
  assert.equal(instance.exports.memory.buffer.byteLength, 65536);
  assert.equal(instance.exports.memory.grow(7), 1);
  assert.throws(() => instance.exports.memory.grow(1), RangeError);
});

test('accepts function imports and preserves legal padded limit encodings', () => {
  const types = section(1, [1, 0x60, 0, 0]);
  const imports = section(2, [1, 1, 0x6d, 1, 0x66, 0, 0]);
  const padded = section(5, [1, 1, ...leb(1), ...leb(32768, 5)]);
  const original = moduleBytes(types, imports, padded, exportedMemory);
  const capped = capWasmMemory(original, 2);
  assert.equal(WebAssembly.validate(capped), true);
  const instance = new WebAssembly.Instance(new WebAssembly.Module(capped), {m: {f() {}}});
  assert.throws(() => instance.exports.memory.grow(2), RangeError);
});

test('rejects imported, multiple, shared, unbounded and unsupported memory shapes', () => {
  const imported = section(2, [1, 1, 0x6d, 1, 0x6d, 2, 1, 1, 2]);
  const shapes = [
    moduleBytes(imported),
    moduleBytes(section(5, [2, 1, 1, 2, 1, 1, 2])),
    moduleBytes(memory(1, 2, 3)),
    moduleBytes(section(5, [1, 0, 1])),
    moduleBytes(memory(1, 2, 5)),
    moduleBytes(memory(), memory()),
    moduleBytes(),
  ];
  for (const bytes of shapes) assert.throws(() => capWasmMemory(bytes, 2), /WASM_MEMORY_UNSUPPORTED/);
  assert.throws(() => capWasmMemory(moduleBytes(memory(5, 4)), 4), /WASM_MEMORY_UNSUPPORTED/);
});

test('rejects invalid caps, malformed modules, truncated integers and invalid section contents', () => {
  const valid = moduleBytes(memory(2, 10));
  for (const pages of [0, -1, 1.5, NaN, Infinity, 65537, '4', 4n])
    assert.throws(() => capWasmMemory(valid, pages), RangeError);
  for (const pages of [1, 11]) assert.throws(() => capWasmMemory(valid, pages), RangeError);
  assert.throws(() => capWasmMemory(valid.buffer, 4), TypeError);
  for (const bytes of [
    valid.subarray(0, 7), Uint8Array.from([9, ...valid.subarray(1)]),
    moduleBytes([5, 10, 1]), moduleBytes([5, 0x80]),
    moduleBytes([5, 0xff, 0xff, 0xff, 0xff, 0x1f]),
    moduleBytes(section(2, [1, 20, 1])),
    moduleBytes(section(2, [1, 1, 0x6d, 1, 0x66, 0])),
    moduleBytes(section(2, [1, 1, 0x6d, 1, 0x74, 1, 0x70, 0, 1])),
    moduleBytes(memory(), section(7, [1, 1, 0x78, 2, 1])),
  ]) assert.throws(() => capWasmMemory(bytes, 4), /WASM_MEMORY_UNSUPPORTED/);
});

test('all pinned vendor modules retain their original hashes and validate with the production memory caps', async () => {
  const root = new URL('../vendor/avr-wasm-v1/', import.meta.url);
  const sums = new Map((await readFile(new URL('SHA256SUMS', root), 'utf8')).trim().split('\n').map(line => {
    const match = line.match(/^([a-f0-9]{64})  ([\w.-]+)$/); assert.ok(match); return [match[2], match[1]];
  }));
  for (const name of ['cc1plus', 'as', 'ld', 'objcopy']) {
    const compressed = await readFile(new URL(name + '.wasm.gz', root));
    const before = Buffer.from(compressed);
    assert.equal(createHash('sha256').update(compressed).digest('hex'), sums.get(name + '.wasm.gz'));
    const capped = capWasmMemory(gunzipSync(compressed), name === 'cc1plus' ? 3072 : 1024);
    assert.equal(WebAssembly.validate(capped), true);
    assert.deepEqual(compressed, before);
  }
});

test('actual cc1plus factory instantiates the engine cap and exposes only a virtual filesystem', async () => {
  const root = new URL('../vendor/avr-wasm-v1/', import.meta.url);
  const bytes = capWasmMemory(gunzipSync(await readFile(new URL('cc1plus.wasm.gz', root))), 3072);
  const compiled = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(compiled).some(value => value.kind === 'memory'), false);
  const {default: createTool} = await import(new URL('cc1plus.mjs', root));
  let actualMemory;
  const tool = await createTool({wasmBinary: bytes, print() {}, printErr() {},
    instantiateWasm(imports, receive) {
      const instance = new WebAssembly.Instance(compiled, imports);
      actualMemory = instance.exports.memory; receive(instance, compiled); return instance.exports;
    }});
  assert.equal(actualMemory.buffer.byteLength, 410 * 65536);
  assert.throws(() => actualMemory.grow(3072), RangeError);
  assert.deepEqual(Object.keys(tool.FS.filesystems), ['MEMFS']);
  assert.throws(() => tool.FS.readFile('/proc/1/environ'));
  assert.throws(() => tool.FS.readFile('/etc/hostname'));
});
