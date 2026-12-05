// Run inside the built image with `node --input-type=module` and this file on
// stdin. No service is left running and no physical device is accessed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile, rm } from 'node:fs/promises';
import { UnoCompiler, inspectHex, COMPILER } from '/app/compile.mjs';
import {compileWasmSketch, runWasmTool} from '/app/wasm-driver.mjs';

const compiler = new UnoCompiler(); await compiler.cleanup();
assert.equal(await compiler.ready(), true);
const blink = 'void setup(){pinMode(13,OUTPUT);}\nvoid loop(){digitalWrite(13,HIGH);delay(500);digitalWrite(13,LOW);delay(500);}\n';
const result = await compiler.compile({ board: 'arduino-uno-r3', source: blink });
assert.equal(result.sourceHash, createHash('sha256').update(blink).digest('hex'));
assert.ok(result.flashBytes > 500 && result.flashBytes < 32256);
assert.equal(inspectHex(result.hex).flashBytes, result.flashBytes);
const forward = 'void setup(){pinMode(8,OUTPUT);}\nvoid loop(){blink();}\nvoid blink(){digitalWrite(8,HIGH);delay(10);digitalWrite(8,LOW);}\n';
assert.ok((await compiler.compile({ board: 'arduino-uno-r3', source: forward })).flashBytes > 500, 'Arduino automatic prototypes must work');
const sensor = `const byte TRIG_PIN=9,ECHO_PIN=10,LED_PIN=8;
void setup(){pinMode(TRIG_PIN,OUTPUT);pinMode(ECHO_PIN,INPUT);pinMode(LED_PIN,OUTPUT);Serial.begin(9600);}
void loop(){digitalWrite(TRIG_PIN,LOW);delayMicroseconds(2);digitalWrite(TRIG_PIN,HIGH);delayMicroseconds(10);digitalWrite(TRIG_PIN,LOW);unsigned long echo=pulseIn(ECHO_PIN,HIGH,30000UL);if(!echo){Serial.println("SENSOR_ERROR");digitalWrite(LED_PIN,HIGH);}else{float cm=echo*0.034f/2;Serial.println(cm);digitalWrite(LED_PIN,cm<20);}delay(100);}
`;
assert.ok((await compiler.compile({ board: 'arduino-uno-r3', source: sensor })).flashBytes > 1000);
const wire = '#include <Wire.h>\nvoid setup(){Wire.begin();}\nvoid loop(){}\n';
assert.ok((await compiler.compile({ board: 'arduino-uno-r3', source: wire })).flashBytes > 500);
const oversizedRam = 'volatile unsigned char oversized[3000];\nvoid setup(){oversized[0]=1;}\nvoid loop(){oversized[millis()%3000]=1;}\n';
await assert.rejects(compiler.compile({board:'arduino-uno-r3',source:oversizedRam}), error =>
  error.code === 'HARDWARE_COMPILE_FAILED' && error.diagnostics.some(item => /region|overflow|fit/i.test(item.message)),
  'Uno firmware must reject a static allocation exceeding its 2 KiB SRAM');
await assert.rejects(compiler.compile({ board: 'arduino-uno-r3', source: 'void setup(){ broken error }\nvoid loop(){}' }), error =>
  error.code === 'HARDWARE_COMPILE_FAILED' && error.diagnostics.some(item => item.line === 1));
for (const source of ['#include "/app/private-fixture.txt"', 'asm(".incbin \\"/proc/self/environ\\"");'])
  await assert.rejects(compiler.compile({ board: 'arduino-uno-r3', source }), error => error.code === 'HARDWARE_LIBRARY_UNSUPPORTED' || error.code === 'HARDWARE_SOURCE_INVALID');
// Bypass source validation deliberately: WebAssembly's filesystem itself must
// deny the actual parent file and process environment, even to valid C++ input.
const privatePath = '/tmp/strobot-parent-private-fixture.txt';
const privateValue = 'PARENT_SECRET_NEVER_IN_COMPILER';
await writeFile(privatePath, privateValue);
process.env.STROBOT_PARENT_PRIVATE_FIXTURE = privateValue;
try {
  for (const target of [privatePath, '/proc/1/environ']) {
    const probe = await compileWasmSketch(`#include "${target}"\nvoid setup(){}\nvoid loop(){}\n`, AbortSignal.timeout(10000));
    assert.notEqual(probe.code, 0);
    assert.equal(probe.logs.includes(privateValue), false);
    assert.match(probe.logs, /No such file|not found/);
  }
} finally { await rm(privatePath, {force: true}); delete process.env.STROBOT_PARENT_PRIVATE_FIXTURE; }
// A file given to one tool worker is not retained for a later tool invocation.
const virtualSource = new TextEncoder().encode('#include "/work/private-previous.h"\nint value=PRIVATE_VALUE;\n');
const previousFiles = [['/work/probe.cpp', virtualSource],
  ['/work/private-previous.h', new TextEncoder().encode('#define PRIVATE_VALUE 17\n// PREVIOUS_JOB_ONLY\n')]];
const probeArgs = ['-quiet', '-mmcu=avr5', '/work/probe.cpp', '-o', '/work/probe.s'];
assert.equal((await runWasmTool('cc1plus', probeArgs, '/work/probe.s', previousFiles, AbortSignal.timeout(10000))).code, 0);
const fresh = await runWasmTool('cc1plus', probeArgs, '/work/probe.s', previousFiles.slice(0, 1), AbortSignal.timeout(10000));
assert.notEqual(fresh.code, 0); assert.equal(fresh.logs.includes('PREVIOUS_JOB_ONLY'), false);
const slow = new UnoCompiler({ timeoutMs: 1 });
await assert.rejects(slow.compile({ board:'arduino-uno-r3',source:blink }), error => error.code === 'HARDWARE_COMPILE_TIMEOUT');
const cancellation = new AbortController();
const cancelled = compiler.compile({board: 'arduino-uno-r3', source: blink}, {signal: cancellation.signal});
const cancelTimer = setTimeout(() => cancellation.abort(), 10);
try { await assert.rejects(cancelled, error => error.code === 'HARDWARE_COMPILE_ABORTED'); }
finally { clearTimeout(cancelTimer); }
const pending = compiler.compile({ board:'arduino-uno-r3',source:blink });
await assert.rejects(compiler.compile({ board:'arduino-uno-r3',source:blink }), error => error.code === 'HARDWARE_COMPILER_BUSY');
await pending;
assert.equal(await compiler.ready(), true);
assert.match(COMPILER, /WebAssembly/);
console.log('PASS real Uno WebAssembly compiler without Linux capabilities: Blink, forward prototypes, HC-SR04/Serial, Wire, syntax lines, parent-filesystem/environment isolation, fresh tool filesystems, timeout, cancellation and concurrency recovery');
