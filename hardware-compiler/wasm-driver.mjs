import {fork} from 'node:child_process';
import {verifyWasmAssets} from './wasm-assets.mjs';
import {prepareSketch} from './sketch-preprocessor.mjs';

export async function runWasmTool(tool, args, output, extraFiles, signal) {
  signal?.throwIfAborted();
  await verifyWasmAssets();
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    // A short-lived JS runtime releases all wasm/JIT/file memory after each
    // stage. The compiler itself stays inside bounded WebAssembly + MEMFS.
    const worker = fork(new URL('./wasm-stage.mjs', import.meta.url), [], {
      env: {}, execArgv: ['--max-old-space-size=96', '--max-semi-space-size=16', '--stack-size=4096'],
      serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    worker.stderr.resume();
    let result, failure;
    const stop = () => { worker.kill('SIGKILL'); };
    signal?.addEventListener('abort', stop, {once: true});
    if (signal?.aborted) stop();
    worker.once('message', message => { result = message; stop(); });
    worker.once('error', error => { failure = error; stop(); });
    worker.once('close', () => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) reject(signal.reason);
      else if (failure || !result) {
        const error = Error('WebAssembly compiler stage unavailable'); error.stage = tool; reject(error);
      }
      else resolve(result);
    });
    worker.send({tool, args, output, extraFiles}, error => { if (error) { failure = error; stop(); } });
  });
}

export async function compileWasmSketch(source, signal) {
  const sketch = prepareSketch(source).source;
  const files = [['/work/sketch.cpp', new TextEncoder().encode(sketch)]];
  const assets = await verifyWasmAssets();
  const includeFlags = ['-I/arduino/core', '-I/arduino/variant',
    ...Object.keys(assets.manifest.libraries).map(name => '-I/arduino/libraries/' + name)];
  const stages = [
    ['cc1plus', ['-quiet', '-Os', '-std=gnu++11', '-fpermissive', '-fno-exceptions', '-fno-rtti', '-fno-enforce-eh-specs',
      '-ffunction-sections', '-fdata-sections', '-fno-threadsafe-statics', '-imultilib', 'avr5', '-mmcu=avr5',
      '-mn-flash=1', '-mno-skip-bug', '-D__AVR_ATmega328P__', '-D__AVR_DEVICE_NAME__=atmega328p',
      '-DF_CPU=16000000L', '-DARDUINO=10819', '-DARDUINO_AVR_UNO', '-DARDUINO_ARCH_AVR', ...includeFlags,
      '-isystem', '/sysroot/lib/gcc/avr/7.3.0/include', '-isystem', '/sysroot/lib/gcc/avr/7.3.0/include-fixed',
      '-isystem', '/sysroot/avr/include', '/work/sketch.cpp', '-o', '/work/sketch.s'], '/work/sketch.s'],
    ['as', ['-mmcu=atmega328p', '-o', '/work/sketch.o', '/work/sketch.s'], '/work/sketch.o'],
    ['ld', ['-mavr5', '--gc-sections', '--defsym=__TEXT_REGION_ORIGIN__=0', '--defsym=__TEXT_REGION_LENGTH__=32256',
      '--defsym=__DATA_REGION_ORIGIN__=0x800100', '--defsym=__DATA_REGION_LENGTH__=2048', '--defsym=__EEPROM_REGION_LENGTH__=1024',
      '-T', '/sysroot/avr/lib/ldscripts/avr5.xn', '-o', '/work/sketch.elf',
      '/sysroot/avr/lib/avr5/crtatmega328p.o', '/work/sketch.o', '--start-group',
      ...Object.entries(assets.manifest.libraries).filter(([, library]) => library.archive).map(([name]) => '/arduino/libraries/' + name + '.a'),
      '/arduino/core.a', '/sysroot/lib/gcc/avr/7.3.0/avr5/libgcc.a', '/sysroot/avr/lib/avr5/libc.a',
      '/sysroot/avr/lib/avr5/libm.a', '/sysroot/avr/lib/avr5/libatmega328p.a', '--end-group'], '/work/sketch.elf'],
    ['objcopy', ['-O', 'ihex', '-R', '.eeprom', '/work/sketch.elf', '/work/sketch.hex'], '/work/sketch.hex'],
  ];
  let logs = '';
  for (const [tool, args, output] of stages) {
    const result = await runWasmTool(tool, args, output, files, signal);
    logs = (logs + result.logs).slice(0, 65536);
    if (result.code || result.failure) return {code: 1, logs, stage: tool, ...(result.failure ? {failure: result.failure} : {})};
    if (!(result.bytes instanceof Uint8Array)) throw Error('Invalid compiler output');
    files.splice(0, files.length, [output, result.bytes]);
  }
  return {code: 0, logs, hex: new TextDecoder().decode(files.at(-1)[1])};
}
