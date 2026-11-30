import { hardwareCompilerConfig } from './hardware-transport';
import { compilerDiagnostics, UNO_PROGRAM_BYTES, unoFirmwareBytes, validateHardwareSource } from './hardware.policy';

function record(type: number, address: number, values: number[] = []) {
  const bytes = [values.length, address >> 8, address & 255, type, ...values];
  bytes.push((-bytes.reduce((sum, byte) => sum + byte, 0)) & 255);
  return ':' + Buffer.from(bytes).toString('hex').toUpperCase();
}
const eof = record(1, 0);
const secret = 'fixture-compiler-key-not-an-ai-secret';

describe('Physical kit source and firmware boundaries', () => {
  it('accepts only nonempty bounded UTF-8 Uno source', () => {
    expect(validateHardwareSource('arduino-uno-r3', 'void setup(){}')).toBe('void setup(){}');
    expect(validateHardwareSource('arduino-uno-r3', 'a'.repeat(32768))).toHaveLength(32768);
    for (const source of ['', ' \n ', 'a\0b', 'a'.repeat(32769), 'đ'.repeat(16385), 1]) expect(() => validateHardwareSource('arduino-uno-r3', source)).toThrow();
    for (const board of ['arduino-uno-r4', 'microbit-v2', '__proto__', undefined]) expect(() => validateHardwareSource(board, 'code')).toThrow();
  });

  it('checks checksums, the reset vector, EOF, overlap and the bootloader boundary', () => {
    const image = [record(0, 0, [12, 148, 0, 0]), record(0, 128, [1, 2]), eof].join('\n');
    expect(unoFirmwareBytes(image)).toBe(130);
    expect(unoFirmwareBytes([record(4, 0, [0, 0]), record(0, 0, [1]), record(0, UNO_PROGRAM_BYTES - 1, [2]), eof].join('\n'))).toBe(UNO_PROGRAM_BYTES);
    const invalid = [
      image.slice(0, -1) + '0', record(0, 0, [1]), eof,
      [record(0, 1, [1]), eof].join('\n'),
      [record(0, 0, [1]), eof, record(0, 10, [2])].join('\n'),
      [record(0, 0, [1, 2]), record(0, 1, [2]), eof].join('\n'),
      [record(0, 0, [1]), record(0, UNO_PROGRAM_BYTES, [0]), eof].join('\n'),
      [record(4, 0, [0, 1]), record(0, 0, [1]), eof].join('\n'),
      [record(5, 0, [0, 0, 0, 0]), record(0, 0, [1]), eof].join('\n'),
      'x'.repeat(262145), ':zz', null,
    ];
    for (const value of invalid) expect(() => unoFirmwareBytes(value)).toThrow();
  });

  it('only publishes small structured compiler diagnostics', () => {
    const result = compilerDiagnostics(Array.from({length: 30}, () => ({message: 'x'.repeat(700) + '\0', line: 5, column: -1, severity: 'error', userId: 'other', stack: 'never'})));
    expect(result).toHaveLength(12);
    expect(result[0]).toEqual({message: 'x'.repeat(500), severity: 'error', line: 5});
    expect(compilerDiagnostics([{message: 'x', severity: 'invalid'}, null])).toEqual([]);
  });

  it('accepts a fixed HTTPS host and only explicit loopback development endpoints', () => {
    expect(hardwareCompilerConfig('https://compiler.example.test', secret)).toEqual({baseUrl: 'https://compiler.example.test', secret, local: false});
    expect(hardwareCompilerConfig('http://127.0.0.1:5189', secret, true)?.local).toBe(true);
    for (const url of ['http://compiler.example.test', 'http://127.0.0.1:5189', 'https://127.0.0.1', 'https://user:password@compiler.example.test', 'https://compiler.example.test/?secret=x', 'https://compiler.example.test/#x', 'https://compiler.example.test:8443', 'https://localhost']) {
      expect(hardwareCompilerConfig(url, secret)).toBeNull();
    }
    expect(hardwareCompilerConfig('http://169.254.169.254', secret, true)).toBeNull();
    expect(hardwareCompilerConfig('http://10.0.0.1', secret, true)).toBeNull();
    expect(hardwareCompilerConfig('https://compiler.example.test', '')).toBeNull();
  });
});
