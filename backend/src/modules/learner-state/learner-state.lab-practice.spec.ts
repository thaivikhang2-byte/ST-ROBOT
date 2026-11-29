import { BadRequestException } from '@nestjs/common';
import { summarizeValues, validateValues } from './learner-state.policy';

describe('Scoped lab project progress', () => {
  const progress = {
    version: 1, projectId: 'p1', steps: ['s1', 's2'], observations: { c1: 'Private measured result' },
    reflection: 'Private learner reflection', savedAt: '2026-11-29T10:00:00.000Z', completedAt: null,
  };
  const values = (record: unknown, platform = 'wokwi', course = 'arduino', lesson = 'led') => ({
    'strobot.original.course.v3': JSON.stringify({ [course]: { [lesson]: { labPractice: { [platform]: record } } } }),
  });

  it('accepts every active course/platform/project scope and keeps reports out of summaries', () => {
    const paths: Record<string, { platforms: string[]; lessons: string[] }> = {
      arduino: { platforms: ['circuit', 'avr', 'wokwi', 'phet', 'local'], lessons: ['led', 'timing', 'distance', 'alarm', 'project'] },
      microbit: { platforms: ['python', 'local'], lessons: ['matrix', 'buttons', 'light', 'counter', 'project'] },
      'vex-iq': { platforms: ['gears', 'local'], lessons: ['drive', 'turn', 'detect', 'mission', 'control'] },
      'lego-spike': { platforms: ['gears', 'local'], lessons: ['mechanism', 'colors', 'sort', 'state', 'project'] },
      'vex-vr': { platforms: ['gears', 'local'], lessons: ['sequence', 'loop', 'avoid', 'search', 'experiment'] },
    };
    let scopes = 0;
    for (const [course, path] of Object.entries(paths)) for (const [index, lesson] of path.lessons.entries()) for (const platform of path.platforms) {
      const snapshot = values({ ...progress, projectId: 'p' + (index + 1), completedAt: progress.savedAt }, platform, course, lesson);
      expect(validateValues(snapshot)).toEqual(snapshot);
      const summary = summarizeValues(snapshot);
      expect(JSON.stringify(summary)).not.toMatch(/Private measured|Private learner/);
      expect(summary).toMatchObject({ source: 'learner-self-report', courses: expect.arrayContaining([expect.objectContaining({ courseId: course, completedLessons: 0 })]) });
      scopes++;
    }
    expect(scopes).toBe(65);
  });

  it.each([
    null, [], { ...progress, ownerId: 'spoofed' }, { ...progress, version: 2 }, { ...progress, projectId: 'p2' },
    { ...progress, steps: ['s1', 's1'] }, { ...progress, steps: ['s25'] }, { ...progress, steps: Array(25).fill('s1') },
    { ...progress, observations: { c9: 'not a valid case' } }, { ...progress, observations: { c1: 'a'.repeat(1001) } },
    { ...progress, observations: { c1: '\0' } }, { ...progress, reflection: 'a'.repeat(2001) }, { ...progress, reflection: '\0' },
    { ...progress, savedAt: '2026-11-29' }, { ...progress, savedAt: '2026-02-31T00:00:00.000Z' },
    { ...progress, completedAt: false }, { ...progress, completedAt: '2026-11-29T25:00:00Z' },
    Object.fromEntries(Object.entries(progress).filter(([key]) => key !== 'completedAt')),
  ])('rejects malformed, oversized or misleadingly scoped progress (%#)', record => {
    expect(() => validateValues(values(record))).toThrow(BadRequestException);
  });

  it.each([
    ['python', 'arduino', 'led'], ['scratch', 'microbit', 'matrix'], ['arcade', 'vex-iq', 'drive'],
    ['gears', 'microbit', 'matrix'], ['local', 'arduino', 'calibration'], ['local', 'microbit', 'unknown'],
  ])('rejects incompatible course/lesson/platform maps: %s/%s/%s', (platform, course, lesson) => {
    expect(() => validateValues(values(progress, platform, course, lesson))).toThrow(BadRequestException);
  });

  it('accepts full Vietnamese text, maximum checklists and ISO offsets without promoting completion', () => {
    const full = { ...progress, steps: Array.from({ length: 24 }, (_, i) => 's' + (i + 1)),
      observations: Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['c' + (i + 1), 'ệ'.repeat(1000)])),
      reflection: 'ệ'.repeat(2000), completedAt: '2026-11-29T17:00:00+07:00' };
    expect(validateValues(values(full))).toEqual(values(full));
  });

  it('preserves old lesson/lab data and rejects unsafe nested keys', () => {
    const old = { note: 'Old journal', done: false, choice: null,
      labWork: { wokwi: { version: 1, savedAt: progress.savedAt, code: 'private old source', notes: 'old note', projectUrl: '', fileName: 'sketch.ino' } } };
    for (const record of [old, { ...old, labPractice: { wokwi: progress } }]) {
      const snapshot = { 'strobot.original.course.v3': JSON.stringify({ arduino: { led: record } }) };
      expect(validateValues(snapshot)).toEqual(snapshot);
    }
    expect(() => validateValues({ 'strobot.original.course.v3': '{"arduino":{"led":{"labPractice":{"__proto__":{}}}}}' })).toThrow(BadRequestException);
    const unsafe = { ...progress, observations: JSON.parse('{"constructor":"unsafe"}') };
    expect(() => validateValues(values(unsafe))).toThrow(BadRequestException);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
