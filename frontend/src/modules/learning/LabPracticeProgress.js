// Project checklists are learner reports. They never certify a simulator result
// or change the completion/grade of the parent lesson.
export const LAB_PRACTICE_LESSONS = Object.freeze({
    arduino: Object.freeze(['led', 'timing', 'distance', 'alarm', 'project']),
    microbit: Object.freeze(['matrix', 'buttons', 'light', 'counter', 'project']),
    'vex-iq': Object.freeze(['drive', 'turn', 'detect', 'mission', 'control']),
    'lego-spike': Object.freeze(['mechanism', 'colors', 'sort', 'state', 'project']),
    'vex-vr': Object.freeze(['sequence', 'loop', 'avoid', 'search', 'experiment']),
});
export const LAB_PRACTICE_PLATFORMS = Object.freeze({
    arduino: Object.freeze(['circuit', 'avr', 'wokwi', 'phet', 'local']),
    microbit: Object.freeze(['python', 'local']),
    'vex-iq': Object.freeze(['gears', 'local']),
    'lego-spike': Object.freeze(['gears', 'local']),
    'vex-vr': Object.freeze(['gears', 'local']),
});
export const LAB_PRACTICE_LIMITS = Object.freeze({ steps: 24, checks: 8, observation: 1000, observationBytes: 4000, reflection: 2000, reflectionBytes: 8000 });
const OPTIONAL_LESSONS = Object.freeze({ arduino: 'calibration', microbit: 'radio', 'vex-iq': 'odometry', 'lego-spike': 'ratio', 'vex-vr': 'challenge' });
const FIELDS = ['version', 'projectId', 'steps', 'observations', 'reflection', 'savedAt', 'completedAt'];
const encoder = new TextEncoder();
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fail = message => { throw new Error(message); };
const text = (value, length, bytes) => typeof value === 'string' && value.length <= length && !value.includes('\0') && encoder.encode(value).length <= bytes;
const iso = value => {
    if (typeof value !== 'string' || value.length > 64
        || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)
        || !Number.isFinite(Date.parse(value))) return false;
    const day = new Date(value.slice(0, 10) + 'T00:00:00.000Z');
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value.slice(0, 10);
};
const knownLesson = (courseId, lessonId) => Object.hasOwn(LAB_PRACTICE_LESSONS, courseId)
    && (LAB_PRACTICE_LESSONS[courseId].includes(lessonId) || OPTIONAL_LESSONS[courseId] === lessonId);

/** Validate and copy one project record using the host's explicit scope. */
export function normalizeLabPractice(value, courseId, lessonId, platformKey) {
    if (!Object.hasOwn(LAB_PRACTICE_LESSONS, courseId)
        || !LAB_PRACTICE_PLATFORMS[courseId].includes(platformKey)) fail('Tiến độ thực hành không thuộc nền tảng của khóa học.');
    const index = LAB_PRACTICE_LESSONS[courseId].indexOf(lessonId);
    if (index < 0 || !plain(value) || Object.keys(value).length !== FIELDS.length
        || Object.keys(value).some(key => !FIELDS.includes(key))
        || value.version !== 1 || value.projectId !== 'p' + (index + 1)) fail('Bản tiến độ không thuộc đúng bài thực hành.');
    if (!Array.isArray(value.steps) || value.steps.length > LAB_PRACTICE_LIMITS.steps
        || value.steps.some(step => typeof step !== 'string' || !/^s(?:[1-9]|1\d|2[0-4])$/.test(step))
        || new Set(value.steps).size !== value.steps.length) fail('Danh sách bước thực hành không hợp lệ.');
    if (!plain(value.observations) || Object.keys(value.observations).length > LAB_PRACTICE_LIMITS.checks
        || Object.entries(value.observations).some(([key, observation]) => !/^c[1-8]$/.test(key)
            || !text(observation, LAB_PRACTICE_LIMITS.observation, LAB_PRACTICE_LIMITS.observationBytes))) fail('Kết quả kiểm tra thực hành không hợp lệ hoặc quá dài.');
    if (!text(value.reflection, LAB_PRACTICE_LIMITS.reflection, LAB_PRACTICE_LIMITS.reflectionBytes)) fail('Phần rút kinh nghiệm không hợp lệ hoặc quá dài.');
    if (!iso(value.savedAt) || (value.completedAt !== null && !iso(value.completedAt))) fail('Thời gian lưu tiến độ thực hành không hợp lệ.');
    return { version: 1, projectId: value.projectId, steps: [...value.steps], observations: { ...value.observations },
        reflection: value.reflection, savedAt: value.savedAt, completedAt: value.completedAt };
}

/** Account/lesson ownership comes from the caller; records cannot supply it. */
export function normalizeLabPracticeMap(value, courseId, lessonId) {
    if (!knownLesson(courseId, lessonId) || !plain(value)) fail('Danh sách tiến độ thực hành không hợp lệ.');
    return Object.fromEntries(Object.entries(value).map(([platform, progress]) => [platform, normalizeLabPractice(progress, courseId, lessonId, platform)]));
}
