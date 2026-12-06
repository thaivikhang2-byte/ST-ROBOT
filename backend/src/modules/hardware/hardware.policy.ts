import { HttpStatus } from '@nestjs/common';
import { HardwareException } from './hardware.errors';

export const UNO_BOARD = 'arduino-uno-r3';
export const HARDWARE_SOURCE_BYTES = 32768;
export const HARDWARE_RESPONSE_BYTES = 256 * 1024;
export const UNO_PROGRAM_BYTES = 32256;
export interface CompilerDiagnostic { line?: number; column?: number; message: string; severity: 'error' | 'warning' | 'note' }
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateHardwareSource(board: unknown, source: unknown): string {
  if (board !== UNO_BOARD) throw new HardwareException('HARDWARE_BOARD_UNSUPPORTED', 'Bộ biên dịch này hỗ trợ Arduino Uno dùng ATmega328P, 16 MHz.', HttpStatus.BAD_REQUEST);
  if (typeof source !== 'string' || !source.trim() || source.includes('\0') || Buffer.byteLength(source, 'utf8') > HARDWARE_SOURCE_BYTES) {
    throw new HardwareException('HARDWARE_SOURCE_INVALID', 'Nhập mã Arduino không quá 32 KiB, không chứa ký tự rỗng.', HttpStatus.BAD_REQUEST);
  }
  return source;
}

export function compilerDiagnostics(value: unknown, secrets: readonly string[] = []): CompilerDiagnostic[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap(item => {
    if (!object(item) || typeof item.message !== 'string' || !['error', 'warning', 'note'].includes(String(item.severity))) return [];
    let message = item.message;
    for (const secret of secrets) if (secret) message = message.split(secret).join('[redacted]');
    message = message.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, 500);
    return [{message, severity: item.severity as CompilerDiagnostic['severity'],
      ...(Number.isInteger(item.line) && Number(item.line) > 0 && Number(item.line) <= 32768 ? {line: Number(item.line)} : {}),
      ...(Number.isInteger(item.column) && Number(item.column) > 0 && Number(item.column) <= 32768 ? {column: Number(item.column)} : {})}];
  });
}

/** Interpret only stable worker codes, never its arbitrary top-level message. */
export function compilerFailure(code: unknown, diagnostics: CompilerDiagnostic[], stage?: unknown): HardwareException {
  const withHint = (hint: string) => diagnostics.length ? diagnostics : [{severity: 'error' as const, message: hint}];
  if (code === 'HARDWARE_COMPILER_FAILED') {
    const stages: Record<string, string> = {cc1plus: 'biên dịch C++', as: 'hợp dịch', ld: 'liên kết chương trình', objcopy: 'tạo tệp HEX'};
    const knownStage = typeof stage === 'string' && Object.hasOwn(stages, stage) ? stage : undefined;
    return new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Máy chủ biên dịch gặp lỗi nội bộ. Mã vẫn được giữ và chưa được nạp vào bo.', HttpStatus.BAD_GATEWAY,
      {category: 'internal-compiler', ...(knownStage ? {stage: knownStage} : {}), diagnostics: withHint(knownStage
        ? `Dịch vụ biên dịch gặp lỗi ở bước ${stages[knownStage]}. Quản trị viên cần kiểm tra dịch vụ.`
        : 'Dịch vụ biên dịch gặp lỗi nội bộ. Quản trị viên cần kiểm tra dịch vụ.')});
  }
  if (code === 'HARDWARE_LIBRARY_UNSUPPORTED')
    return new HardwareException('HARDWARE_COMPILE_FAILED', 'Bộ biên dịch chưa hỗ trợ thư viện hoặc header được yêu cầu.', HttpStatus.UNPROCESSABLE_ENTITY,
      {category: 'unsupported-library', diagnostics: withHint('Kiểm tra các dòng #include và thư viện được cài trên máy chủ biên dịch.')});
  if (code === 'HARDWARE_SOURCE_INVALID')
    return new HardwareException('HARDWARE_SOURCE_INVALID', 'Nhập mã Arduino dạng văn bản UTF-8, tối đa 32 KiB và không chứa ký tự rỗng.', HttpStatus.BAD_REQUEST,
      {category: 'unsupported-source', diagnostics: withHint('Kiểm tra tệp hoặc đoạn mã đang dán trước khi chuẩn bị lại chương trình.')});
  if (code === 'HARDWARE_COMPILE_TIMEOUT')
    return new HardwareException('HARDWARE_COMPILER_TIMEOUT', 'Biên dịch đã vượt thời gian cho phép. Mã vẫn được giữ và chưa được nạp vào bo.', HttpStatus.GATEWAY_TIMEOUT,
      {category: 'timeout', diagnostics: withHint('Bộ biên dịch đã dừng do quá thời gian; có thể thử lại sau hoặc giảm khối lượng cần biên dịch.')});
  if (!diagnostics.length)
    return new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Máy chủ biên dịch chưa trả về chi tiết lỗi. Mã vẫn được giữ và chưa được nạp vào bo.', HttpStatus.BAD_GATEWAY,
      {category: 'diagnostic-unavailable', diagnostics: withHint('Bộ biên dịch chưa cung cấp chẩn đoán. Quản trị viên cần kiểm tra dịch vụ biên dịch.')});
  return new HardwareException('HARDWARE_COMPILE_FAILED', 'Mã chưa biên dịch được. Xem các dòng báo lỗi để sửa rồi thử lại.', HttpStatus.UNPROCESSABLE_ENTITY,
    {category: 'compile', diagnostics});
}

/** Validate transport output before a browser can offer it for flashing. */
export function unoFirmwareBytes(text: unknown): number {
  const invalid = () => { throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Bộ biên dịch chưa trả về firmware Uno hợp lệ. Chưa nạp vào thiết bị.', HttpStatus.BAD_GATEWAY); };
  if (typeof text !== 'string' || !text || Buffer.byteLength(text) > HARDWARE_RESPONSE_BYTES) return invalid();
  let upper = 0, eof = false;
  const addresses = new Set<number>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    if (eof || !/^:[0-9a-fA-F]+$/.test(line) || line.length < 11 || line.length > 521 || line.length % 2 !== 1) return invalid();
    const record = Buffer.from(line.slice(1), 'hex');
    if (record.length !== record[0] + 5 || record.reduce((sum, byte) => sum + byte, 0) % 256 !== 0) return invalid();
    const length = record[0], address = record.readUInt16BE(1), type = record[3];
    if (type === 0) {
      if (upper + address + length > UNO_PROGRAM_BYTES) return invalid();
      for (let offset = 0; offset < length; offset++) {
        const key = upper + address + offset;
        if (addresses.has(key)) return invalid();
        addresses.add(key);
      }
    } else if (type === 1) {
      if (length !== 0 || address !== 0) return invalid();
      eof = true;
    } else if (type === 2 || type === 4) {
      if (length !== 2 || address !== 0) return invalid();
      upper = record.readUInt16BE(4) * (type === 2 ? 16 : 65536);
    } else return invalid();
  }
  if (!eof || !addresses.has(0) || addresses.size === 0) return invalid();
  return Math.max(...addresses) + 1;
}
