import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rm, writeFile, chown, stat, lstat } from 'node:fs/promises';
import path from 'node:path';

export const SOURCE_LIMIT = 32768;
export const BOARD = 'arduino-uno-r3';
export const COMPILER = 'avr-gcc-5.4.0 / ArduinoCore-avr-1.8.7 / arduino-builder-1.3.25';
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

function run(command, args, { signal, timeoutMs, env }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CompileError('HARDWARE_COMPILE_ABORTED', 'Yêu cầu biên dịch đã hủy.', 499));
    const child = spawn(command, args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', timedOut = false, done = false;
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
    const abort = () => kill();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
    const append = chunk => { if (output.length < 65536) output += chunk.toString().slice(0, 65536 - output.length); };
    child.stdout.on('data', append); child.stderr.on('data', append);
    const settle = (error, result) => {
      if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(result);
    };
    child.once('error', () => settle(new CompileError('HARDWARE_COMPILER_UNAVAILABLE', 'Máy chủ biên dịch chưa sẵn sàng.', 503)));
    child.once('close', code => {
      if (signal?.aborted) return settle(new CompileError('HARDWARE_COMPILE_ABORTED', 'Yêu cầu biên dịch đã hủy.', 499));
      if (timedOut) return settle(new CompileError('HARDWARE_COMPILE_TIMEOUT', 'Biên dịch quá thời gian cho phép; hãy rút gọn mã và thử lại.', 422));
      settle(null, { code, output });
    });
  });
}

export class UnoCompiler {
  constructor({ sandboxRoot = '/sandbox', timeoutMs = 20000, runner = run } = {}) {
    Object.assign(this, { sandboxRoot, timeoutMs, runner }); this.active = false;
  }
  async ready() {
    try {
      const [builder, device] = await Promise.all([
        stat(path.join(this.sandboxRoot, 'usr/bin/arduino-builder')),
        lstat(path.join(this.sandboxRoot, 'dev/null')),
      ]);
      // Linux device major=1, minor=3. Reject missing, linked or fake null files.
      return builder.isFile() && device.isCharacterDevice() && device.rdev === 0x103;
    } catch { return false; }
  }
  async cleanup() {
    const directory = path.join(this.sandboxRoot, 'tmp'); await mkdir(directory, { recursive: true, mode: 0o755 });
    for (const name of await readdir(directory)) if (/^job-[a-f0-9-]+$/.test(name)) await rm(path.join(directory, name), { recursive: true, force: true });
  }
  async compile({ source, board }, { signal } = {}) {
    const sourceHash = validateSource(source, board);
    if (this.active) throw new CompileError('HARDWARE_COMPILER_BUSY', 'Máy chủ đang biên dịch bài khác. Hãy thử lại sau ít giây.', 503);
    this.active = true;
    const job = 'job-' + randomUUID(), directory = path.join(this.sandboxRoot, 'tmp', job);
    try {
      for (const part of ['', '/sketch', '/build']) { await mkdir(directory + part, { mode: 0o700 }); await chown(directory + part, 65534, 65534); }
      const file = path.join(directory, 'sketch/sketch.ino'); await writeFile(file, source, { mode: 0o600 }); await chown(file, 65534, 65534);
      const inside = '/tmp/' + job;
      const env = { PATH: '/usr/sbin:/usr/bin:/bin', LANG: 'C.UTF-8', GOMAXPROCS: '2', GOMEMLIMIT: '96MiB' };
      const args = ['--as=2147483648', '--cpu=16', '--fsize=16777216', '--nproc=32', '--', '/usr/sbin/chroot', '--userspec=65534:65534', this.sandboxRoot,
        '/usr/bin/env', '-i', 'PATH=/usr/bin:/bin', 'LANG=C.UTF-8', 'HOME=' + inside, 'TMPDIR=' + inside, 'GOMAXPROCS=2', 'GOMEMLIMIT=96MiB',
        '/usr/bin/arduino-builder', '-compile', '-logger=human', '-warnings=default', '-hardware', '/usr/share/arduino/hardware', '-tools', '/usr/share/arduino-builder',
        '-fqbn', 'arduino:avr:uno', '-build-path', inside + '/build', '-prefs=compiler.path=/opt/limits/',
        '-prefs=runtime.tools.avr-gcc.path=/usr', '-prefs=runtime.tools.ctags.path=/usr',
        '-prefs=tools.ctags.path=/usr/bin', '-prefs=tools.ctags.cmd.path=/usr/bin/arduino-ctags',
        '-prefs=tools.ctags.pattern="{cmd.path}" -u --language-force=c++ -f - --c++-kinds=svpf --fields=KSTtzns --line-directives "{source_file}"',
        '-prefs=compiler.c.extra_flags=-DDECIMAL_DIG=9', '-prefs=compiler.cpp.extra_flags=-DDECIMAL_DIG=9',
        inside + '/sketch/sketch.ino'];
      const result = await this.runner('/usr/bin/prlimit', args, { signal, timeoutMs: this.timeoutMs, env });
      const diagnostics = diagnosticsFrom(result.output);
      if (result.code !== 0) throw new CompileError('HARDWARE_COMPILE_FAILED', 'Biên dịch chưa thành công. Kiểm tra các dòng lỗi trong mã.', 422, diagnostics);
      const hex = await readFile(path.join(directory, 'build/sketch.ino.hex'), 'utf8');
      const inspected = inspectHex(hex);
      return { board: BOARD, hex, sourceHash, diagnostics, ...inspected, compiler: COMPILER };
    } catch (error) {
      if (error instanceof CompileError) throw error;
      throw new CompileError('HARDWARE_COMPILER_FAILED', 'Chưa tạo được firmware hợp lệ. Hãy thử lại hoặc kiểm tra cấu hình máy chủ.', 503);
    } finally { await rm(directory, { recursive: true, force: true }); this.active = false; }
  }
}
