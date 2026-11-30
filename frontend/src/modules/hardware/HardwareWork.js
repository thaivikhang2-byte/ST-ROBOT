// Hardware source belongs to the learner's lesson/board, separately from
// CircuitJS netlists, external editor projects and other native lab work.
export const HARDWARE_WORK_BOARDS = Object.freeze({
    arduino: Object.freeze(['arduino-uno-r3']),
    microbit: Object.freeze(['microbit-v1', 'microbit-v2']),
    'vex-iq': Object.freeze([]), 'lego-spike': Object.freeze([]), 'vex-vr': Object.freeze([]),
});
export const HARDWARE_WORK_LIMITS = Object.freeze({'arduino-uno-r3': 32768, 'microbit-v1': 20480, 'microbit-v2': 20480});
const fields = ['version', 'source', 'savedAt'];
const encoder = new TextEncoder();
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fail = message => { throw new Error(message); };
function iso(value) {
    if (typeof value !== 'string' || value.length > 64
        || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)
        || !Number.isFinite(Date.parse(value))) return false;
    const day = new Date(value.slice(0, 10) + 'T00:00:00.000Z');
    return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value.slice(0, 10);
}
export function normalizeHardwareWork(value, board) {
    if (!Object.hasOwn(HARDWARE_WORK_LIMITS, board) || !plain(value)
        || Object.keys(value).length !== fields.length || Object.keys(value).some(key => !fields.includes(key))
        || value.version !== 1 || typeof value.source !== 'string' || !value.source.trim() || value.source.includes('\0')
        || value.source.length > HARDWARE_WORK_LIMITS[board] || encoder.encode(value.source).length > HARDWARE_WORK_LIMITS[board]
        || !iso(value.savedAt)) fail('Bản mã bộ kit không hợp lệ, quá giới hạn hoặc không đúng loại bo.');
    return {version: 1, source: value.source, savedAt: value.savedAt};
}
export function normalizeHardwareWorkMap(value, courseId) {
    if (!Object.hasOwn(HARDWARE_WORK_BOARDS, courseId) || !plain(value)) fail('Danh sách mã bộ kit không thuộc khóa học.');
    return Object.fromEntries(Object.entries(value).map(([board, work]) => {
        if (!HARDWARE_WORK_BOARDS[courseId].includes(board)) fail('Loại bo không được hỗ trợ cho khóa học này.');
        return [board, normalizeHardwareWork(work, board)];
    }));
}
