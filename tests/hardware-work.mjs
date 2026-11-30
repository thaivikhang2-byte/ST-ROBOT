import assert from 'node:assert/strict';
import {normalizeHardwareWork, normalizeHardwareWorkMap, HARDWARE_WORK_BOARDS, HARDWARE_WORK_LIMITS} from '../frontend/src/modules/hardware/HardwareWork.js';
import {createCourseBackup, parseCourseBackup} from '../frontend/src/modules/learning/PracticePortfolio.js';

const source = {version: 1, source: '  void setup() {}\nvoid loop() {}\n', savedAt: '2026-11-30T03:00:00.000Z'};
for (const [course, boards] of Object.entries(HARDWARE_WORK_BOARDS)) {
  assert.deepEqual(normalizeHardwareWorkMap({}, course), {});
  for (const board of boards) {
    const normalized = normalizeHardwareWork(source, board);
    assert.deepEqual(normalized, source); assert.notEqual(normalized, source);
    assert.deepEqual(normalizeHardwareWorkMap({[board]: source}, course), {[board]: source});
    const exact = {...source, source: 'a'.repeat(HARDWARE_WORK_LIMITS[board]), savedAt: '2026-11-30T10:00:00+07:00'};
    assert.deepEqual(normalizeHardwareWork(exact, board), exact);
    assert.throws(() => normalizeHardwareWork({...exact, source: exact.source + 'a'}, board));
  }
}
for (const value of [null, [], {...source, version: 2}, {...source, source: ''}, {...source, source: ' \n '}, {...source, source: '\0'},
  {...source, source: 'a'.repeat(32769)}, {...source, source: 'ệ'.repeat(10923)}, {...source, savedAt: '2026-02-31T00:00:00Z'},
  {...source, savedAt: '2026-11-30'}, {...source, ownerId: 'spoofed'}, {...source, hex: ':00000001FF'}, {...source, token: 'secret'},
  {version: 1, source: source.source}]) assert.throws(() => normalizeHardwareWork(value, 'arduino-uno-r3'));
for (const [map, course] of [[{'microbit-v1': source}, 'arduino'], [{'arduino-uno-r3': source}, 'microbit'],
  [{'arduino-uno-r3': source}, 'vex-iq'], [{'arduino-uno-r4': source}, 'arduino'], [{}, 'unknown'],
  [JSON.parse('{"__proto__":{}}'), 'arduino']]) assert.throws(() => normalizeHardwareWorkMap(map, course));

const course = {id:'arduino',lessons:[{id:'led',opts:['a','b'],answer:0}]};
const native = {version:1,savedAt:source.savedAt,code:'$ 1 5e-6 10\nr 0 0 64 0 0 330',notes:'native netlist',projectUrl:'',fileName:'circuit.txt'};
const old = {note:'Old note',choice:0,done:false,labWork:{circuit:native}};
for (const record of [old, {...old,hardwareWork:{'arduino-uno-r3':source}}]) {
  const input = structuredClone(record), backup = createCourseBackup(course, {led:record});
  const restored = parseCourseBackup(JSON.stringify(backup),course).records.led;
  assert.deepEqual(restored.labWork,record.labWork);
  assert.deepEqual(restored.hardwareWork,record.hardwareWork);
  assert.equal(restored.done,false); assert.deepEqual(record,input);
}
console.log('PASS hardware source: board/course bounds, UTF-8/ISO validation, separate native projects and legacy/modern backup preservation');
