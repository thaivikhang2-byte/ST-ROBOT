import { BadRequestException } from '@nestjs/common';
import { summarizeValues, validateValues } from './learner-state.policy';

const source = {version: 1, source: 'void setup() {}\nvoid loop() {}', savedAt: '2026-11-30T03:00:00.000Z'};
const snapshot = (work: unknown, board = 'arduino-uno-r3', course = 'arduino', lesson = 'led') => ({
  'strobot.original.course.v3': JSON.stringify({[course]: {[lesson]: {hardwareWork: {[board]: work}}}}),
});

describe('Separate account-bound physical kit source', () => {
  it('accepts only known boards for each course and preserves exact source', () => {
    const cases = [
      ['arduino', 'led', 'arduino-uno-r3'], ['arduino', 'calibration', 'arduino-uno-r3'],
      ['microbit', 'matrix', 'microbit-v1'], ['microbit', 'radio', 'microbit-v2'],
    ];
    for (const [course, lesson, board] of cases) {
      const value = snapshot({...source, source: '  private source\n'}, board, course, lesson);
      expect(validateValues(value)).toEqual(value);
      expect(JSON.stringify(summarizeValues(value))).not.toContain('private source');
    }
  });
  it.each([
    ['microbit-v1', 'arduino', 'led'], ['arduino-uno-r3', 'microbit', 'matrix'],
    ['microbit-v2', 'vex-iq', 'drive'], ['arduino-uno-r3', 'lego-spike', 'project'],
    ['arduino-uno-r4', 'arduino', 'led'], ['arduino-uno-r3', 'arduino', 'unknown'],
  ])('rejects incompatible board/course/lesson %s/%s/%s', (board, course, lesson) => {
    expect(() => validateValues(snapshot(source, board, course, lesson))).toThrow(BadRequestException);
  });
  it.each([
    null, [], {...source, version: 2}, {...source, source: ''}, {...source, source: ' \n '},
    {...source, source: '\0'}, {...source, source: 'a'.repeat(32769)}, {...source, source: 'ệ'.repeat(10923)},
    {...source, savedAt: '2026-11-30'}, {...source, savedAt: '2026-02-31T00:00:00.000Z'},
    {...source, ownerId: 'another-person'}, {...source, hex: ':00000001FF'}, {...source, token: 'secret'},
    {version: 1, source: source.source},
  ])('rejects malformed or unbounded hardware records (%#)', work => {
    expect(() => validateValues(snapshot(work))).toThrow(BadRequestException);
  });
  it('enforces exact UTF-8 board limits and supports full ISO offsets', () => {
    for (const [board, course, lesson, length] of [
      ['arduino-uno-r3', 'arduino', 'led', 32768], ['microbit-v1', 'microbit', 'matrix', 20480], ['microbit-v2', 'microbit', 'matrix', 20480],
    ] as const) {
      const exact = {...source, source: 'a'.repeat(length), savedAt: '2026-11-30T10:00:00+07:00'};
      expect(validateValues(snapshot(exact, board, course, lesson))).toEqual(snapshot(exact, board, course, lesson));
      expect(() => validateValues(snapshot({...exact, source: exact.source + 'a'}, board, course, lesson))).toThrow(BadRequestException);
    }
  });
  it('keeps native lab work unchanged and never promotes hardware source to a grade', () => {
    const old = {note: 'old journal', choice: null, done: false, labWork: {circuit: {version: 1, savedAt: source.savedAt, code: '$ 1 5e-6 10\nr 0 0 64 0 0 330', notes: 'native circuit', projectUrl: '', fileName: 'circuit.txt'}}};
    const withHardware = {...old, hardwareWork: {'arduino-uno-r3': source}};
    for (const record of [old, withHardware]) {
      const value = {'strobot.original.course.v3': JSON.stringify({arduino: {led: record}})};
      expect(validateValues(value)).toEqual(value);
      expect(summarizeValues(value).courses[0].completedLessons).toBe(0);
    }
    const unsafe = {'strobot.original.course.v3': '{"arduino":{"led":{"hardwareWork":{"__proto__":{}}}}}'};
    expect(() => validateValues(unsafe)).toThrow(BadRequestException);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
