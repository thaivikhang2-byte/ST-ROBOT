import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {capWasmMemory} from './wasm-memory.mjs';

export const WASM_VENDOR = new URL('./vendor/avr-wasm-v1/', import.meta.url);
const tools = ['cc1plus', 'as', 'ld', 'objcopy'];
let pending;
let verification;

export function unpackSysroot(bytes) {
  const files = [];
  let at = 0, total = 0;
  while (at + 512 <= bytes.length) {
    const header = bytes.subarray(at, at + 512);
    if (header.every(byte => byte === 0)) {
      if (!bytes.subarray(at).every(byte => byte === 0)) throw Error('Invalid sysroot trailing data');
      return files;
    }
    const text = (from, length) => header.subarray(from, from + length).toString('utf8').replace(/\0.*$/s, '').trim();
    const name = [text(345, 155), text(0, 100)].filter(Boolean).join('/');
    const sizeText = text(124, 12), checkText = text(148, 8);
    const check = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
    if (!/^[0-7]+$/.test(sizeText) || !/^[0-7]+$/.test(checkText) || Number.parseInt(checkText, 8) !== check
      || !/^(sysroot|arduino)\//.test(name) || name.split('/').some(part => part === '..' || !part)
      || ![0, 48].includes(header[156])) throw Error('Invalid sysroot entry');
    const size = Number.parseInt(sizeText, 8);
    total += size;
    if (size > 16 * 1024 * 1024 || total > 16 * 1024 * 1024 || files.length >= 512 || at + 512 + size > bytes.length)
      throw Error('Sysroot size exceeded');
    files.push(['/' + name, new Uint8Array(bytes.subarray(at + 512, at + 512 + size))]);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  throw Error('Incomplete sysroot');
}

export async function verifyWasmAssets() {
  if (!verification) verification = (async () => {
    const sums = (await readFile(new URL('SHA256SUMS', WASM_VENDOR), 'utf8')).trim().split('\n');
    const verified = new Map(); let manifest;
    for (const line of sums) {
      const match = /^([a-f0-9]{64})  ([A-Za-z0-9_.-]+)$/.exec(line.trim());
      if (!match || verified.has(match[2])) throw Error('Invalid compiler checksums');
      const bytes = await readFile(new URL(match[2], WASM_VENDOR));
      if (createHash('sha256').update(bytes).digest('hex') !== match[1]) throw Error('Compiler checksum mismatch');
      verified.set(match[2], match[1]);
      if (match[2] === 'manifest.json') manifest = JSON.parse(bytes.toString('utf8'));
    }
    if (manifest?.toolchain !== '7.3.0-atmel3.6.1-arduino7' || manifest.core !== '1.8.8') throw Error('Unexpected compiler release');
    for (const tool of tools) {
      if (!verified.has(tool + '.mjs') || !verified.has(tool + '.wasm.gz')) throw Error('Missing compiler tool');
    }
    if (!verified.has('sysroot.tar.gz')) throw Error('Missing compiler sysroot');
    return {manifest};
  })().catch(error => { verification = undefined; throw error; });
  return verification;
}

export async function loadWasmToolAssets(tool) {
  if (!tools.includes(tool)) throw Error('Unsupported compiler tool');
  const {manifest} = await verifyWasmAssets();
  const binary = capWasmMemory(gunzipSync(await readFile(new URL(tool + '.wasm.gz', WASM_VENDOR)),
    {maxOutputLength: 64 * 1024 * 1024}), tool === 'cc1plus' ? 3072 : 1024);
  const files = unpackSysroot(gunzipSync(await readFile(new URL('sysroot.tar.gz', WASM_VENDOR)), {maxOutputLength: 16 * 1024 * 1024}));
  return {files, binary, manifest};
}

export async function loadWasmAssets() {
  if (!pending) pending = (async () => {
    const {manifest} = await verifyWasmAssets();
    const binaries = {};
    for (const tool of tools) binaries[tool] = (await loadWasmToolAssets(tool)).binary;
    const files = unpackSysroot(gunzipSync(await readFile(new URL('sysroot.tar.gz', WASM_VENDOR)), {maxOutputLength: 16 * 1024 * 1024}));
    return {files, binaries, manifest};
  })().catch(error => { pending = undefined; throw error; });
  return pending;
}
