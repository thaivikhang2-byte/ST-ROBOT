import { createHash } from 'node:crypto';
import {verifyWasmAssets} from './wasm-assets.mjs';
import {compileWasmSketch} from './wasm-driver.mjs';

export const SOURCE_LIMIT = 32768;
export const BOARD = 'arduino-uno-r3';
export const COMPILER = 'avr-gcc-7.3.0 WebAssembly / ArduinoCore-avr-1.8.8';

export class CompileError extends Error {
  constructor(code, message, status = 422, diagnostics = []) {
    super(message); Object.assign(this, { code, status, diagnostics });
  }
}

export function validateSource(source, board) {
  if (board !== BOARD) throw new CompileError('HARDWARE_BOARD_UNSUPPORTED', 'Bộ biên dịch dành cho Arduino Uno dùng ATmega328P.', 400);
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source, 'utf8') > SOURCE_LIMIT || source.includes('\0'))
    throw new CompileError('HARDWARE_SOURCE_INVALID', 'Mã Arduino cần có nội dung, tối đa 32 KiB và không chứa ký tự rỗng.', 400);
  // GCC handles actual C++ syntax and available headers. The WebAssembly
  // filesystem, not a regex over source, isolates files and credentials.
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
  constructor({timeoutMs = 60000} = {}) { this.timeoutMs = timeoutMs; this.active = false; }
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
      if (result.failure) {
        const labels = {cc1plus: 'C++', as: 'hợp ngữ', ld: 'liên kết', objcopy: 'tạo HEX'};
        const stage = labels[result.stage] || 'xử lý';
        const error = new CompileError('HARDWARE_COMPILER_FAILED', `Bộ biên dịch gặp lỗi ở bước ${stage}. Chưa thể kết luận mã sai.`, 503,
          [{severity: 'error', message: 'Tiến trình biên dịch bị gián đoạn hoặc vượt giới hạn tài nguyên. Mã vẫn được giữ; hãy thử lại sau.'}]);
        error.stage = result.stage; throw error;
      }
      if (result.code) {
        if (!diagnostics.length && result.logs.trim()) diagnostics.push({severity: 'error', message: result.logs.trim()
          .replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\/(?:tmp|opt|usr|sandbox)\/[^\s:'"]+/g, '[compiler]').slice(-500)});
        const missingHeader = /fatal error:.*(?:No such file|file not found)/i.test(result.logs);
        const internal = /internal compiler error:/i.test(result.logs);
        const error = new CompileError(internal ? 'HARDWARE_COMPILER_FAILED' : missingHeader ? 'HARDWARE_LIBRARY_UNSUPPORTED' : 'HARDWARE_COMPILE_FAILED',
          internal ? 'Bộ biên dịch gặp lỗi nội bộ; chưa thể kết luận mã sai.' : missingHeader ? 'Không tìm thấy header hoặc thư viện trong bộ biên dịch.' : 'Biên dịch chưa thành công. Xem chi tiết để sửa mã.',
          internal ? 503 : 422, diagnostics);
        error.stage = result.stage; throw error;
      }
      return {board: BOARD, hex: result.hex, sourceHash, diagnostics, ...inspectHex(result.hex), compiler: COMPILER};
    } catch (error) {
      if (signal?.aborted) throw new CompileError('HARDWARE_COMPILE_ABORTED', 'Yêu cầu biên dịch đã hủy.', 499);
      if (deadline.signal.aborted) throw new CompileError('HARDWARE_COMPILE_TIMEOUT', 'Máy chủ chưa biên dịch xong trong thời gian cho phép. Mã vẫn được giữ; đây chưa phải kết luận mã sai.', 422);
      if (error instanceof CompileError) throw error;
      const unavailable = new CompileError('HARDWARE_COMPILER_FAILED', 'Tiến trình biên dịch bị gián đoạn. Chưa thể kết luận mã sai; hãy thử lại sau.', 503,
        [{severity: 'error', message: 'Bộ biên dịch chưa trả về kết quả. Mã vẫn được giữ và chưa được nạp vào bo.'}]);
      unavailable.stage = error?.stage; throw unavailable;
    } finally { clearTimeout(timer); this.active = false; }
  }
}
