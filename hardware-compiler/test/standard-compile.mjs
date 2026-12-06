// Run in the built compiler image through `node --input-type=module` on stdin.
// These are actual Uno compilations, not header/regex-only capability checks.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {writeFile, rm} from 'node:fs/promises';
import {UnoCompiler, inspectHex} from '/app/compile.mjs';

const compiler = new UnoCompiler({timeoutMs: 60000});
assert.equal(await compiler.ready(), true);

const cases = [
  ['token-pasting macros', `
#define LED(number) led##number
const int led1 = 7;
void setup() { pinMode(LED(1), OUTPUT); }
void loop() { digitalWrite(LED(1), HIGH); delay(10); }
`],
  ['ordinary AVR inline assembly', `
void setup() { pinMode(7, OUTPUT); }
void loop() { asm volatile("nop"); digitalWrite(7, HIGH); }
`],
  ['stdio formatting', `
#include <stdio.h>
void setup() { Serial.begin(9600); }
void loop() {
  char message[32];
  snprintf(message, sizeof(message), "value=%d", 123);
  Serial.println(message);
  delay(100);
}
`],
  ['AVR atomic blocks', `
#include <util/atomic.h>
volatile unsigned int ticks;
void setup() {}
void loop() { ATOMIC_BLOCK(ATOMIC_RESTORESTATE) { ticks++; } }
`],
  ['conditional bundled includes', `
#if __has_include(<SPI.h>)
#include <SPI.h>
#else
#error bundled SPI header must be discoverable
#endif
void setup() { SPI.begin(); }
void loop() { SPI.transfer(0xA5); delay(100); }
`],
  ['standard pragma handling', `
#pragma once
void setup() { pinMode(7, OUTPUT); }
void loop() { digitalWrite(7, HIGH); delay(50); }
`],
  ['Wire archive linkage', `
#include <Wire.h>
void setup() { Wire.begin(); }
void loop() {
  Wire.beginTransmission(0x20);
  Wire.write((uint8_t)1);
  Wire.endTransmission();
  delay(100);
}
`],
  ['SPI archive linkage', `
#include <SPI.h>
volatile uint8_t received;
void setup() { SPI.begin(); }
void loop() { received = SPI.transfer(0xA5); delay(100); }
`],
  ['SoftwareSerial archive linkage', `
#include <SoftwareSerial.h>
SoftwareSerial channel(2, 3);
void setup() { channel.begin(9600); }
void loop() { channel.write((uint8_t)'A'); delay(100); }
`],
  ['Servo archive linkage', `
#include <Servo.h>
Servo arm;
void setup() { arm.attach(9); }
void loop() { arm.write(90); delay(100); }
`],
  ['Adafruit NeoPixel archive linkage', `
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);
void setup() { strip.begin(); }
void loop() {
  strip.setPixelColor(0, strip.Color(255, 0, 0));
  strip.show();
  delay(100);
}
`],
  ['HCSR04 archive linkage', `
#include <HCSR04.h>
UltraSonicDistanceSensor distanceSensor(9, 10, 400, 30000);
void setup() { Serial.begin(9600); }
void loop() { Serial.println(distanceSensor.measureDistanceCm()); delay(100); }
`],
  ['runtime floating-point math', `
#include <math.h>
volatile float sample = 3.4f;
void setup() { Serial.begin(9600); }
void loop() { Serial.println(sqrt(sample) + sin(sample)); delay(100); }
`],
  ['Arduino Print subclass', `
class Sink : public Print {
public:
  size_t write(uint8_t) override { return 1; }
};
Sink sink;
void setup() { sink.println(123); sink.println(1.5); }
void loop() {}
`],
  ['Uno data model and struct layout', `
#include <stddef.h>
#include <limits.h>
static_assert(CHAR_BIT == 8, "Uno bytes have eight bits");
static_assert(sizeof(int) == 2, "Uno int must be 16-bit");
static_assert(sizeof(long) == 4, "Uno long must be 32-bit");
static_assert(sizeof(void*) == 2, "Uno data pointer must be 16-bit");
static_assert(sizeof(double) == 4, "Arduino AVR double must be 32-bit");
struct Layout { uint8_t first; uint16_t second; uint32_t wide; };
static_assert(sizeof(Layout) == 7, "Uno struct alignment must match its core");
static_assert(offsetof(Layout, wide) == 3, "Uno member offsets must match its core");
void setup() {}
void loop() {}
`],
  ['raw strings containing code-like text', `
const char *banner = R"tag(text asm(".incbin") ## is only text)tag";
void setup() { Serial.begin(9600); Serial.println(banner); }
void loop() {}
`],
  ['templates with explicit C++ declaration order', `
template <typename T> T twice(T value) { return value + value; }
void setup() { Serial.begin(9600); Serial.println(twice(21)); }
void loop() {}
`],
];

for (const [name, source] of cases) {
  const firmware = await compiler.compile({board: 'arduino-uno-r3', source});
  assert.equal(firmware.sourceHash, createHash('sha256').update(source).digest('hex'), name);
  const inspected = inspectHex(firmware.hex);
  assert.ok(inspected.flashBytes > 0 && inspected.flashBytes <= 32256, name);
  assert.equal(inspected.flashBytes, firmware.flashBytes, name);
  console.log('PASS standard Arduino compilation: ' + name);
}

await assert.rejects(
  compiler.compile({board: 'arduino-uno-r3', source: '#include <STROBOT_LIBRARY_NOT_INSTALLED.h>\nvoid setup(){}\nvoid loop(){}\n'}),
  error => error.code === 'HARDWARE_LIBRARY_UNSUPPORTED'
    && error.diagnostics.some(item => /STROBOT_LIBRARY_NOT_INSTALLED\.h/.test(item.message)
      && /No such file|not found/i.test(item.message)),
  'a missing library must identify its actual header instead of silently failing',
);
console.log('PASS missing libraries produce a specific compiler diagnostic');

const marker = 'STANDARD_PARENT_PRIVATE_' + randomUUID().replaceAll('-', '');
const privatePath = '/tmp/strobot-standard-private-' + randomUUID() + '.h';
await writeFile(privatePath, '#error ' + marker + '\n');
process.env.STROBOT_STANDARD_PARENT_FIXTURE = marker;
try {
  const deniedSources = [
    `#include "${privatePath}"\nvoid setup(){}\nvoid loop(){}\n`,
    '#include "/proc/1/environ"\nvoid setup(){}\nvoid loop(){}\n',
    'asm(' + JSON.stringify('.incbin "' + privatePath + '"') + ');\nvoid setup(){}\nvoid loop(){}\n',
  ];
  for (const source of deniedSources) {
    await assert.rejects(compiler.compile({board: 'arduino-uno-r3', source}), error => {
      assert.ok(['HARDWARE_COMPILE_FAILED', 'HARDWARE_LIBRARY_UNSUPPORTED'].includes(error.code));
      const details = JSON.stringify(error.diagnostics);
      assert.equal(details.includes(marker), false, 'real parent data must never enter virtual compiler output');
      assert.match(details, /No such file|not found|can.t open|cannot open|couldn.t open|failed to open/i);
      return true;
    });
  }
} finally {
  await rm(privatePath, {force: true});
  delete process.env.STROBOT_STANDARD_PARENT_FIXTURE;
}
console.log('PASS relaxed C++ syntax still cannot include or incbin real parent/proc files');
console.log(`PASS ${cases.length} standard Arduino compatibility cases and isolated missing-file diagnostics; no physical hardware tested`);
