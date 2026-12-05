import { createHash } from 'node:crypto';
import {verifyWasmAssets} from './wasm-assets.mjs';
import {compileWasmSketch} from './wasm-driver.mjs';

export const SOURCE_LIMIT = 32768;
export const BOARD = 'arduino-uno-r3';
export const COMPILER = 'avr-gcc-7.3.0 WebAssembly / ArduinoCore-avr-1.8.8';
const headers = new Set(['Arduino.h', 'EEPROM.h', 'Wire.h', 'SPI.h', 'SoftwareSerial.h',
  'math.h', 'stdint.h', 'stdbool.h', 'stdlib.h', 'string.h', 'ctype.h', 'limits.h',
  'avr/io.h', 'avr/pgmspace.h', 'avr/interrupt.h', 'util/delay.h']);

export class CompileError extends Error {
  constructor(code, message, status = 422, diagnostics = []) {
    super(message); Object.assign(this, { code, status, diagnostics });
  }
}

export function validateSource(source, board) {
  if (board !== BOARD) throw new CompileError('HARDWARE_BOARD_UNSUPPORTED', 'Chỉ hỗ trợ Arduino Uno R3 / ATmega328P.', 400);
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source, 'utf8') > SOURCE_LIMIT || source.includes('\0'))
    throw new CompileError('HARDWARE_SOURCE_INVALID', 'Mã Arduino cần có nội dung, tối đa 32 KiB và không chứa ký tự rỗng.', 400);
  // Phase-2 line splicing precedes preprocessing. Strip comments while retaining
  // strings so include paths remain explicit and cannot hide behind a macro.
  const folded = source.replace(/\\\r?\n/g, '').replace(/%:/g, '#');
  const cleaned = folded.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    value => value.startsWith('/*') || value.startsWith('//') ? value.replace(/[^\n]/g, ' ') : value);
  const codeOnly = cleaned.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, value => value.replace(/[^\n]/g, ' '));
  if (/\?\?[/=]/.test(folded) || /##|\b(?:asm|__asm|__asm__|__has_include|__has_include_next)\b|\.(?:incbin|include)\b/i.test(codeOnly))
    throw new CompileError('HARDWARE_SOURCE_INVALID', 'Mã chứa chỉ thị hợp ngữ hoặc tiền xử lý chưa được hỗ trợ.', 400);
  for (const line of cleaned.split(/\r?\n/)) {
    const directive = line.match(/^\s*#\s*([A-Za-z_][A-Za-z0-9_]*)\b(.*)$/);
    if (!directive) continue;
    const [, name, rest] = directive;
    if (name === 'include') {
      const include = rest.trim().match(/^(?:<([^<>]+)>|"([^"\\]+)")\s*$/);
      const header = include?.[1] || include?.[2];
      if (!header || !headers.has(header)) throw new CompileError('HARDWARE_LIBRARY_UNSUPPORTED',
        'Chỉ dùng thư viện có sẵn: Arduino, EEPROM, Wire, SPI, SoftwareSerial và các header C/AVR được hỗ trợ.', 400);
    } else if (!['define', 'if', 'ifdef', 'ifndef', 'elif', 'else', 'endif', 'undef', 'error', 'warning', 'line'].includes(name)) {
      throw new CompileError('HARDWARE_SOURCE_INVALID', 'Chỉ thị tiền xử lý này chưa được hỗ trợ.', 400);
    }
  }
  return createHash('sha256').update(source, 'utf8').digest('hex');
}

export function diagnosticsFrom(output) {
  const diagnostics = [];
  for (const line of String(output).split(/\r?\n/)) {
    const match = line.match(/(?:sketch\.ino|sketch\.cpp):(\d+)(?::(\d+))?:\s*(?:fatal\s+)?(error|warning|note):\s*(.*)/);
    if (!match) continue;
    const message = match[4].replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\/(?:tmp|opt|usr|sandbox)\/[^\s:'"]+/g, '[compiler]').slice(0, 300);
    diagnostics.push({ line: Math.min(Number(match[1]), 100000), ...(match[2] ? { column: Math.min(Number(match[2]), 100000) } : {}), severity: match[3], message });
    if (diagnostics.length === 24) break;
  }
  return diagnostics;
}

export function inspectHex(hex) {
  let upper = 0, eof = false, highest = -1, addressed = 0;
  const used = new Set();
  for (const raw of hex.trim().split(/\r?\n/)) {
    const line = raw.trim();
    if (!/^:[0-9a-fA-F]+$/.test(line) || line.length % 2 !== 1 || eof) throw Error('Invalid compiler HEX');
    const bytes = Buffer.from(line.slice(1), 'hex');
    if (bytes.length < 5 || bytes.length !== bytes[0] + 5 || bytes.reduce((a, b) => a + b, 0) % 256) throw Error('Invalid compiler HEX checksum');
    const address = bytes.readUInt16BE(1), type = bytes[3], data = bytes.subarray(4, -1);
    if (type === 0) {
      for (let i = 0; i < data.length; i++) {
        const at = upper + address + i;
        if (at >= 32256 || used.has(at)) throw Error('Firmware exceeds Uno application flash');
        used.add(at); highest = Math.max(highest, at); addressed++;
      }
    } else if (type === 1 && bytes[0] === 0 && address === 0) eof = true;
    else if (type === 4 && bytes[0] === 2 && address === 0) upper = data.readUInt16BE(0) * 65536;
    else if (type === 3 || type === 5) { if (bytes[0] !== 4) throw Error('Invalid HEX entry record'); }
    else throw Error('Unsupported compiler HEX record');
  }
  if (!eof || !used.has(0) || !addressed) throw Error('Incomplete compiler HEX');
  return { flashBytes: highest + 1, addressedBytes: addressed };
}

export class UnoCompiler {
  constructor({timeoutMs = 20000} = {}) { this.timeoutMs = timeoutMs; this.active = false; }
  async ready() { try { await verifyWasmAssets(); return true; } catch { return false; } }
  async cleanup() { /* Every tool worker has a private virtual filesystem and is discarded. */ }
  async compile({source, board}, {signal} = {}) {
    const sourceHash = validateSource(source, board);
    if (this.active) throw new CompileError('HARDWARE_COMPILER_BUSY', 'Máy chủ đang biên dịch bài khác. Hãy thử lại sau ít giây.', 503);
    if (signal?.aborted) throw new CompileError('HARDWARE_COMPILE_ABORTED', 'Yêu cầu biên dịch đã hủy.', 499);
    this.active = true;
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
    try {
      const result = await compileWasmSketch(source, combined);
      const diagnostics = diagnosticsFrom(result.logs);
      if (result.code) {
        if (!diagnostics.length && result.logs.trim()) diagnostics.push({severity: 'error', message: result.logs.trim()
          .replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\/(?:tmp|opt|usr|sandbox)\/[^\s:'"]+/g, '[compiler]').slice(-500)});
        throw new CompileError('HARDWARE_COMPILE_FAILED', 'Biên dịch chưa thành công. Kiểm tra các dòng lỗi trong mã.', 422, diagnostics);
      }
      return {board: BOARD, hex: result.hex, sourceHash, diagnostics, ...inspectHex(result.hex), compiler: COMPILER};
    } catch (error) {
      if (signal?.aborted) throw new CompileError('HARDWARE_COMPILE_ABORTED', 'Yêu cầu biên dịch đã hủy.', 499);
      if (deadline.signal.aborted) throw new CompileError('HARDWARE_COMPILE_TIMEOUT', 'Biên dịch quá thời gian cho phép; hãy rút gọn mã và thử lại.', 422);
      if (error instanceof CompileError) throw error;
      throw new CompileError('HARDWARE_COMPILER_FAILED', 'Bộ biên dịch WebAssembly chưa tạo được firmware hợp lệ. Vui lòng thử lại.', 503);
    } finally { clearTimeout(timer); this.active = false; }
  }
}
