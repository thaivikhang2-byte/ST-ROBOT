import assert from 'node:assert/strict';
import {
    LAB_PRACTICE_LESSONS, LAB_PRACTICE_PLATFORMS,
    normalizeLabPractice, normalizeLabPracticeMap,
} from '../frontend/src/modules/learning/LabPracticeProgress.js';
import { createCourseBackup, parseCourseBackup, assessPracticeRecord } from '../frontend/src/modules/learning/PracticePortfolio.js';

const progress = {
    version: 1, projectId: 'p1', steps: ['s1', 's2'],
    observations: { c1: 'Đổi điện trở thành 1 kΩ: dòng giảm, đèn vẫn sáng.' },
    reflection: 'Đổi từng giá trị và ghi cả đầu vào lẫn kết quả để so sánh.',
    savedAt: '2026-11-29T10:00:00.000Z', completedAt: null,
};
let scopes = 0;
for (const [courseId, lessons] of Object.entries(LAB_PRACTICE_LESSONS)) {
    for (const [index, lessonId] of lessons.entries()) {
        for (const platform of LAB_PRACTICE_PLATFORMS[courseId]) {
            const value = { ...progress, projectId: 'p' + (index + 1) };
            const copy = normalizeLabPractice(value, courseId, lessonId, platform);
            assert.deepEqual(copy, value);
            assert.notEqual(copy.steps, value.steps);
            assert.notEqual(copy.observations, value.observations);
            assert.deepEqual(normalizeLabPracticeMap({ [platform]: value }, courseId, lessonId), { [platform]: value });
            scopes++;
        }
    }
}
assert.equal(scopes, 65);
for (const invalid of [
    null, [], { ...progress, ownerId: 'another-user' }, { ...progress, version: 2 },
    { ...progress, projectId: 'p2' }, { ...progress, steps: ['s1', 's1'] },
    { ...progress, steps: ['s25'] }, { ...progress, steps: Array(25).fill('s1') },
    { ...progress, observations: { c9: 'Wrong case' } },
    { ...progress, observations: { c1: 'a'.repeat(1001) } },
    { ...progress, observations: { c1: '\0' } },
    { ...progress, observations: JSON.parse('{"constructor":"unsafe"}') },
    { ...progress, reflection: 'a'.repeat(2001) }, { ...progress, reflection: '\0' },
    { ...progress, savedAt: '2026-02-31T00:00:00.000Z' },
    { ...progress, savedAt: '2026-11-29' }, { ...progress, savedAt: 'yesterday' },
    { ...progress, completedAt: false }, { ...progress, completedAt: '2026-11-29T25:00:00Z' },
    { ...progress, completedAt: '2026-11-29T00:00:00+99:00' },
    Object.fromEntries(Object.entries(progress).filter(([key]) => key !== 'completedAt')),
]) assert.throws(() => normalizeLabPractice(invalid, 'arduino', 'led', 'wokwi'));

for (const [map, courseId, lessonId] of [
    [{ python: progress }, 'arduino', 'led'], [{ scratch: progress }, 'microbit', 'matrix'],
    [{ arcade: progress }, 'vex-iq', 'drive'], [{ gears: progress }, 'microbit', 'matrix'],
    [{ local: progress }, 'arduino', 'calibration'], [{ local: progress }, 'unknown', 'led'],
    [{ local: progress }, '__proto__', 'led'], [{ local: progress }, 'arduino', 'unknown'],
    [JSON.parse('{"__proto__":{}}'), 'arduino', 'led'],
]) assert.throws(() => normalizeLabPracticeMap(map, courseId, lessonId));

assert.deepEqual(normalizeLabPracticeMap({}, 'arduino', 'calibration'), {});
const full = { ...progress, steps: Array.from({ length: 24 }, (_, i) => 's' + (i + 1)),
    observations: Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['c' + (i + 1), 'ệ'.repeat(1000)])),
    reflection: 'ệ'.repeat(2000), completedAt: '2026-11-29T17:00:00+07:00' };
assert.deepEqual(normalizeLabPractice(full, 'arduino', 'led', 'local'), full);

const lesson = { id: 'led', opts: ['Bật', 'Tắt'], answer: 0 };
const course = { id: 'arduino', lessons: [lesson] };
const oldRecord = { note: 'Nhật ký cũ được giữ', choice: 0, done: false,
    labWork: { wokwi: { version: 1, savedAt: progress.savedAt, code: 'void setup() {}\nvoid loop() {}', notes: 'Bản cũ', projectUrl: '', fileName: 'sketch.ino' } } };
const record = { ...oldRecord, labPractice: { wokwi: { ...progress, completedAt: progress.savedAt } } };
const source = structuredClone(record);
const backup = createCourseBackup(course, { led: record });
const imported = parseCourseBackup(JSON.stringify(backup), course);
assert.deepEqual(imported.records.led.labPractice, record.labPractice);
assert.deepEqual(imported.records.led.labWork, oldRecord.labWork);
assert.equal(imported.records.led.note, oldRecord.note);
assert.equal(imported.records.led.done, false);
assert.equal(imported.records.led.completionSource, undefined);
assert.equal(assessPracticeRecord(imported.records.led, { course, lesson }).verified, false);
assert.deepEqual(record, source);
const legacy = parseCourseBackup(JSON.stringify(createCourseBackup(course, { led: oldRecord })), course).records.led;
assert.equal(legacy.labPractice, undefined);
assert.deepEqual(legacy.labWork, oldRecord.labWork);
assert.throws(() => parseCourseBackup(JSON.stringify({ course: 'arduino', records: { led: { labPractice: { python: progress } } } }), course));
console.log('PASS lab practice progress: 65 course/lesson/platform scopes, bounds, malformed records, copied data, legacy backup preservation and self-report-only completion');
