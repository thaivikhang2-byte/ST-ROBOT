// Execute newly compiled firmware on a real AVR instruction/peripheral model.
// Echo inputs below are synthetic CPU events, not observations of physical kits.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {UnoCompiler} from '../hardware-compiler/compile.mjs';
import {parseUnoHex} from '../frontend/src/modules/hardware/UnoUploader.js';

const require = createRequire(new URL('./vendor/avr8js/package.json', import.meta.url));
const {CPU} = require('./cpu/cpu.js');
const {avrInstruction} = require('./cpu/instruction.js');
const {AVRIOPort, portBConfig, portCConfig, portDConfig} = require('./peripherals/gpio.js');
const {AVRTimer, timer0Config, timer1Config, timer2Config} = require('./peripherals/timer.js');
const {AVRUSART, usart0Config} = require('./peripherals/usart.js');
const frequency = 16_000_000;

function machine(hex, echoWidthCycles = 0) {
  const image = parseUnoHex(hex);
  const program = new Uint16Array(32768 / 2).fill(0xffff);
  for (let index = 0; index < image.bytes.length; index += 2)
    program[index / 2] = image.bytes[index] | (image.bytes[index + 1] << 8);
  const cpu = new CPU(program, 2048);
  const portB = new AVRIOPort(cpu, portBConfig);
  new AVRIOPort(cpu, portCConfig); new AVRIOPort(cpu, portDConfig);
  new AVRTimer(cpu, timer0Config); new AVRTimer(cpu, timer1Config); new AVRTimer(cpu, timer2Config);
  const uart = new AVRUSART(cpu, usart0Config, frequency);
  const lines = [], led = [];
  uart.onLineTransmit = value => lines.push({value: value.trim(), cycles: cpu.cycles});
  portB.setPin(2, false); // Arduino D10/Echo, initially LOW.
  portB.addListener((value, previous) => {
    if ((value ^ previous) & 0x20) led.push({high: !!(value & 0x20), cycles: cpu.cycles});
    if (echoWidthCycles && previous & 0x02 && !(value & 0x02)) {
      // Idealized echo begins 100us after the D9/Trig falling edge.
      cpu.addClockEvent(() => {
        portB.setPin(2, true);
        cpu.addClockEvent(() => portB.setPin(2, false), echoWidthCycles);
      }, 1600);
    }
  });
  return {cpu, uart, lines, led};
}

function run(state, maximumCycles, done) {
  const started = performance.now();
  let instructions = 0;
  while (state.cpu.cycles < maximumCycles && !done()) {
    avrInstruction(state.cpu); state.cpu.tick();
    if ((++instructions & 0xffff) === 0)
      assert.ok(performance.now() - started < 15000, 'AVR simulation must remain bounded');
  }
}

const compiler = new UnoCompiler();
const source = await readFile(new URL('./fixtures/uno-distance.ino', import.meta.url), 'utf8');
const firmware = await compiler.compile({board: 'arduino-uno-r3', source});
assert.equal(firmware.sourceHash, createHash('sha256').update(source).digest('hex'));
const silentEcho = machine(firmware.hex);
run(silentEcho, frequency * 3, () => silentEcho.lines.length >= 2);
assert.ok(silentEcho.lines.length >= 2, 'sensor firmware must print repeatedly even when no echo arrives');
assert.deepEqual(silentEcho.lines.slice(0, 2).map(line => line.value), ['Khoang cach: 0 cm', 'Khoang cach: 0 cm']);
assert.ok(Math.abs(silentEcho.uart.baudRate - 9600) < 30, 'firmware must configure its UART for 9600 baud');
// The core's optimized pulse polling loop is not an exact wall-clock timer.
// Both waits must exceed the sketch's300ms delay, proving timeout execution.
assert.ok(silentEcho.lines[0].cycles > frequency / 2, 'first no-echo output must wait for the sensor timeout');
assert.ok(silentEcho.lines[1].cycles - silentEcho.lines[0].cycles > frequency / 2, 'no-echo timeout must actually wait instead of inventing sensor data');

const echo = machine(firmware.hex, 16000); // 1000us synthetic echo: about17cm.
run(echo, frequency, () => echo.lines.length >= 2);
assert.ok(echo.lines.length >= 2, 'firmware must measure the simulated Echo pulse');
for (const line of echo.lines.slice(0, 2)) {
  const match = /^Khoang cach: (\d+) cm$/.exec(line.value);
  assert.ok(match, 'firmware must print the expected Serial format');
  assert.ok(Number(match[1]) >= 16 && Number(match[1]) <= 17, '1000us echo must produce a plausible integer distance');
}

const blinkSource = 'void setup(){pinMode(13,OUTPUT);}\nvoid loop(){digitalWrite(13,HIGH);delay(500);digitalWrite(13,LOW);delay(500);}\n';
const blink = machine((await compiler.compile({board: 'arduino-uno-r3', source: blinkSource})).hex);
run(blink, frequency * 1.6, () => blink.led.length >= 3);
assert.deepEqual(blink.led.slice(0, 3).map(event => event.high), [true, false, true]);
for (let index = 1; index < 3; index++)
  assert.ok(Math.abs(blink.led[index].cycles - blink.led[index - 1].cycles - frequency / 2) < 100000,
    'compiled delay(500) must drive the LED at approximately500ms');

console.log('PASS actual AVR firmware simulation: supplied HC-SR04 code repeatedly prints at9600 with no echo, measures a synthetic1000us echo, and compiled Blink toggles PB5 at500ms; no physical hardware tested');
