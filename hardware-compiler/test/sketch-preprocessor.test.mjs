import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSketch, preprocessSketch} from '../sketch-preprocessor.mjs';

const compact = value => value.replace(/\s+/g, '');
const prototypes = source => prepareSketch(source).prototypes.map(compact);

test('adds Arduino.h and a forward declaration while preserving original source and line numbers', () => {
  const source = 'const int LED = 8;\n\nvoid setup() { pinMode(LED, OUTPUT); }\nvoid loop() { blink(); }\nvoid blink() { digitalWrite(LED, HIGH); }\n';
  const prepared = prepareSketch(source);
  assert.ok(prepared.source.startsWith('#include <Arduino.h>\n#line 1 "sketch.ino"\n'));
  assert.ok(prepared.prototypes.map(compact).includes('voidblink();'));
  assert.ok(prepared.source.indexOf('void blink ( ) ;') < prepared.source.indexOf('void setup() {'));
  assert.ok(prepared.source.includes('#line 3 "sketch.ino"\nvoid setup() {'));
  assert.ok(prepared.source.endsWith(source.slice(source.indexOf('void setup()'))));
  assert.equal(prepared.unsupported.length, 0);
});

test('deduplicates exact explicit declarations and retains distinct overloads', () => {
  const source = 'void blink();\nvoid setup(){ blink(); }\nvoid loop(){}\nvoid blink(){}\nint read(int value){return value;}\ndouble read(double value){return value;}';
  const values = prototypes(source);
  assert.equal(values.includes('voidblink();'), false);
  assert.ok(values.includes('intread(intvalue);'));
  assert.ok(values.includes('doubleread(doublevalue);'));
});

test('comments, quotes, raw strings, macro bodies and global lambdas never become function declarations', () => {
  const source = '// void fake() {}\n#define MACRO(x) do { something(x); } while(0)\n' +
    'const char *text = "void fake2() { }";\n' +
    'const char *raw = R"tag(void fake3() { "quoted" })tag";\n' +
    'auto callback = []() { return 1; };\n' +
    'void setup() { helper(); }\nvoid loop() {}\nvoid helper() // declaration comment\n{}\n';
  const prepared = prepareSketch(source), values = prepared.prototypes.map(compact);
  assert.deepEqual(values, ['voidsetup();', 'voidloop();', 'voidhelper();']);
  assert.ok(prepared.source.includes('void helper ( );\n#line'));
  assert.ok(prepared.source.includes('void helper() // declaration comment\n{}'));
  assert.equal(values.some(value => /fake|callback|MACRO/.test(value)), false);
});

test('multiline declarations, pointers, arrays, function-pointer parameters and noexcept retain complete tokens', () => {
  const source = 'static inline\nunsigned long\nreadPulse(const int pins[2], void (*callback)(int)) noexcept(.5 > 1e-3) { return 0; }\nvoid setup(){}\nvoid loop(){}';
  const prepared = prepareSketch(source);
  assert.equal(compact(prepared.prototypes[0]), 'staticinlineunsignedlongreadPulse(constintpins[2],void(*callback)(int))noexcept(.5>1e-3);');
  assert.equal(prepared.unsupported.length, 0);
});

test('class bodies, methods, templates, namespace and extern linkage blocks remain untouched', () => {
  const source = 'struct Device { void member() {} };\n' +
    'void Device::member2() {}\n' +
    'template<class T> T identity(T value) { return value; }\n' +
    'namespace Private { void hidden() {} }\nextern "C" { void linked() {} }\n' +
    'void setup() { helper(); }\nvoid loop(){}\nvoid helper(){}';
  const prepared = prepareSketch(source), values = prepared.prototypes.map(compact);
  assert.deepEqual(values, ['voidsetup();', 'voidloop();', 'voidhelper();']);
  for (const reason of ['member, constructor or operator definition', 'template definition', 'functions inside a namespace or linkage block'])
    assert.ok(prepared.unsupported.some(item => item.reason === reason), reason);
  assert.ok(prepared.source.includes('struct Device { void member() {} };'));
});

test('default arguments and conditional definitions are reported and never duplicated or lifted', () => {
  const source = '#if ENABLE_SENSOR\nCustom sample() { return {}; }\n#endif\n' +
    'void defaulted(int value = 2) {}\nvoid setup() {}\nvoid loop() {}\n';
  const prepared = prepareSketch(source);
  assert.deepEqual(prepared.prototypes.map(compact), ['voidsetup();', 'voidloop();']);
  assert.ok(prepared.unsupported.some(item => item.reason === 'conditional function definition'));
  assert.ok(prepared.unsupported.some(item => item.reason === 'default function arguments'));
  assert.ok(prepared.source.indexOf('void setup ( );') > prepared.source.indexOf('#endif'));
});

test('generated declarations do not jump ahead of custom type declarations between functions', () => {
  const source = 'void setup() {}\nstruct Point { int x; };\nPoint makePoint(Point point) { return point; }\n' +
    'using Distance = int;\nDistance measure(){ return 1; }\n' +
    'template<class T> struct Box { T value; };\nBox<int> makeBox(){ return {}; }\nvoid loop() {}';
  const prepared = prepareSketch(source), values = prepared.prototypes.map(compact);
  assert.deepEqual(values, ['voidsetup();', 'voidloop();']);
  for (const name of ['Point', 'Distance', 'Box'])
    assert.ok(prepared.unsupported.some(item => item.reason === `type ${name} is declared after the insertion point`), name);
});

test('types before the first function are available in generated prototypes', () => {
  const source = 'struct Point { int x; };\ntypedef unsigned long Count;\nusing Distance = float;\n' +
    'void setup(){}\nPoint f(Count n, Distance distance){ return {}; }\nvoid loop(){}';
  const prepared = prepareSketch(source);
  assert.ok(prepared.prototypes.map(compact).includes('Pointf(Countn,Distancedistance);'));
  assert.equal(prepared.unsupported.length, 0);
});

test('late macro changes and constants cannot make an earlier prototype refer to an unavailable binding', () => {
  const source = 'void setup() {}\n#define VALUE_TYPE int\nVALUE_TYPE readValue(){ return 1; }\n' +
    'const int SIZE = 2;\nvoid readPins(int values[SIZE]) {}\n' +
    '#define maybeInline inline\nmaybeInline void other() {}\nvoid loop() {}';
  const prepared = prepareSketch(source), values = prepared.prototypes.map(compact);
  assert.deepEqual(values, ['voidsetup();', 'voidloop();']);
  assert.ok(prepared.unsupported.some(item => item.reason === 'macro VALUE_TYPE changes after the insertion point'));
  assert.ok(prepared.unsupported.some(item => item.reason === 'macro maybeInline changes after the insertion point'));
  assert.ok(prepared.unsupported.some(item => item.reason === 'later declaration may change the binding of SIZE'));
});

test('a late include or namespace import suppresses declaration movement across changed lookup rules', () => {
  for (const directive of ['#include <Wire.h>', 'using namespace Extra;']) {
    const prepared = prepareSketch(`void setup() {}\n${directive}\nvoid helper() {}\nvoid loop() {}`);
    assert.deepEqual(prepared.prototypes.map(compact), ['voidsetup();']);
    assert.ok(prepared.unsupported.some(item => item.reason === 'include or namespace import after the insertion point'));
  }
});

test('explicit line directives retain their mapping and suppress additional automatic declarations', () => {
  const source = '#line 70 "original.ino"\nvoid setup(){}\nvoid loop(){}';
  const prepared = prepareSketch(source);
  assert.equal(prepared.prototypes.length, 0);
  assert.ok(prepared.source.endsWith(source));
  assert.ok(prepared.unsupported.some(item => item.reason === 'explicit line directives'));
});

test('one-line sketches retain original first-function column padding and offer a string helper', () => {
  const source = 'int pin = 8; void setup() {} void loop() {}';
  const prepared = prepareSketch(source);
  assert.ok(prepared.source.includes('#line 1 "sketch.ino"\n' + ' '.repeat(source.indexOf('void setup')) + 'void setup()'));
  assert.equal(preprocessSketch(source), prepared.source);
  assert.ok(prepareSketch('\ufeffvoid setup(){}').source.includes('#line 1 "sketch.ino"\n'));
  assert.ok(prepareSketch('void setup(){}', {includeArduino: false, filename: 'project.ino'}).source.startsWith('#line 1 "project.ino"\n'));
  assert.throws(() => prepareSketch(null), TypeError);
  assert.throws(() => prepareSketch('', {filename: 'bad"\n#include <x>'}), TypeError);
});
