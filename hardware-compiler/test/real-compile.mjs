// Run inside the built image with `node --input-type=module` and this file on
// stdin. No service is left running and no physical device is accessed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { UnoCompiler, inspectHex } from '/app/compile.mjs';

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
await assert.rejects(compiler.compile({ board: 'arduino-uno-r3', source: 'void setup(){ broken error }\nvoid loop(){}' }), error =>
  error.code === 'HARDWARE_COMPILE_FAILED' && error.diagnostics.some(item => item.line === 1));
for (const source of ['#include "/app/private-fixture.txt"', 'asm(".incbin \\"/proc/self/environ\\"");'])
  await assert.rejects(compiler.compile({ board: 'arduino-uno-r3', source }), error => error.code === 'HARDWARE_LIBRARY_UNSUPPORTED' || error.code === 'HARDWARE_SOURCE_INVALID');
await writeFile('/app/private-fixture.txt', 'PARENT_SECRET_NEVER_IN_COMPILER');
// Exercise the OS boundary itself, bypassing source validation deliberately:
// the same unprivileged chroot cannot see parent application files or /proc.
import { spawnSync } from 'node:child_process';
for (const target of ['/app/private-fixture.txt','/proc/1/environ']) {
  const probe = spawnSync('/usr/sbin/chroot', ['--userspec=65534:65534','/sandbox','/bin/cat',target], {encoding:'utf8'});
  assert.notEqual(probe.status,0); assert.equal(probe.stdout.includes('PARENT_SECRET_NEVER_IN_COMPILER'),false);
}
const slow = new UnoCompiler({ timeoutMs: 1 });
await assert.rejects(slow.compile({ board:'arduino-uno-r3',source:blink }), error => error.code === 'HARDWARE_COMPILE_TIMEOUT');
const pending = compiler.compile({ board:'arduino-uno-r3',source:blink });
await assert.rejects(compiler.compile({ board:'arduino-uno-r3',source:blink }), error => error.code === 'HARDWARE_COMPILER_BUSY');
await pending;
assert.deepEqual((await readdir('/sandbox/tmp')).filter(name=>name.startsWith('job-')),[]);
const packages=await readFile('/app-compiler-packages.txt','utf8');
assert.match(packages,/arduino-core-avr 1\.8\.7/);
console.log('PASS real Uno compiler: Blink, forward prototypes, HC-SR04/Serial, Wire, syntax errors, chroot isolation, timeout, concurrency and job cleanup');
