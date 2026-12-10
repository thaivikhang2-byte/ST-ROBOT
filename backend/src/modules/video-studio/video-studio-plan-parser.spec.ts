import { parseVideoPlanResponse, videoPlanOutputBudget, videoPlanOutputSchema, VideoPlanResponseError } from './video-studio-plan-parser';
import type { VideoStudioPlan } from './video-studio.catalog';

const response = { title: 'Đọc mã cảm biến HC-SR04', scenes: [
  { id: 'scene-1', title: 'Đo xung Echo', narration: 'Đọc pulseIn và xử lý trường hợp chưa nhận Echo.', bullets: ['Giữ thời gian chờ hữu hạn.'] },
] };
const json = JSON.stringify(response);
const parse = (text: string, finishReason = 'stop') => parseVideoPlanResponse({ text, finishReason });

describe('Bounded video script response parsing', () => {
  it.each([json, '\ufeff' + json, '```json\n' + json + '\n```', 'Đây là kịch bản:\n```json\n' + json + '\n```\nHoàn tất.',
    '<think>Reasoning with an example {"scenes":[]}.</think>\n' + json])('accepts a single intact script with harmless wrappers', value => {
    expect(parse(value)).toEqual(response);
  });
  it('keeps braces and escaped quotations inside narration strings intact', () => {
    const value = { ...response, scenes: [{ ...response.scenes[0], narration: 'Khối if dùng { } và in "Khoang cach"; dấu \\ giữ nguyên.' }] };
    expect(parse('Kịch bản:\n' + JSON.stringify(value))).toEqual(value);
  });
  it.each(['length', 'max_tokens', 'MAX_TOKENS', 'max_output_tokens', 'max_completion_tokens', 'incomplete'])
  ('reports %s as truncation even if its text looks like a complete object', finishReason => {
    expect(() => parse(json, finishReason)).toThrow(expect.objectContaining({ reason: 'truncated' }));
  });
  it.each(['', 'not JSON', json.slice(0, -1), '```json\n' + json.slice(0, -7), '{"scenes":[{"id":"scene-1"},]}',
    '<think>Unfinished draft ' + json, 'null', '[]', '{"title":"Missing scenes"}', json + '\n' + json,
    json + '\n{"scenes":[' ])('rejects incomplete, invalid or competing objects without inventing missing content', value => {
    expect(() => parse(value)).toThrow(VideoPlanResponseError);
  });
  it('accepts a valid 90-second multi-scene response longer than the old character cap', () => {
    const value = { title: 'Giải thích mã Arduino trong 90 giây', scenes: Array.from({ length: 8 }, (_, i) => ({
      id: `scene-${i}`, title: 'Đọc mã cảm biến', narration: 'Đọc và giải thích mã cảm biến. '.repeat(55), bullets: ['Dùng mã đúng bài.'],
    })) };
    const content = JSON.stringify(value); expect(content.length).toBeGreaterThan(12000);
    expect(parse(content)).toEqual(value); // Semantic scene limits are validated separately by the service.
  });
  it('rejects excessive UTF-8 data before scanning', () => {
    expect(() => parse('x'.repeat(32001))).toThrow(expect.objectContaining({ reason: 'oversized' }));
    expect(() => parse('ế'.repeat(27000))).toThrow(expect.objectContaining({ reason: 'oversized' }));
  });
});

describe('Video output budget and declared JSON schema', () => {
  const plan = (seconds: number, count: number) => ({ durationSeconds: seconds,
    scenes: Array.from({ length: count }, (_, i) => ({ id: `scene-${i}` })) }) as VideoStudioPlan;
  it('reserves more room for a 90-second plan and more scenes, capped at the model limit', () => {
    expect(videoPlanOutputBudget(plan(90, 6), 8000)).toBe(4200);
    expect(videoPlanOutputBudget(plan(90, 3), 8000)).toBeGreaterThan(videoPlanOutputBudget(plan(60, 3), 8000));
    expect(videoPlanOutputBudget(plan(90, 6), 1200)).toBe(1200);
    expect(videoPlanOutputBudget(plan(30, 3), 8000)).toBeGreaterThanOrEqual(1800);
  });
  it('allows only the current scene IDs and textual rewrite fields', () => {
    const value = videoPlanOutputSchema(plan(90, 3));
    expect(value.schema.additionalProperties).toBe(false);
    expect(value.schema.properties.scenes.items.properties.id.enum).toEqual(['scene-0', 'scene-1', 'scene-2']);
    expect(value.schema.properties.scenes.items.additionalProperties).toBe(false);
    expect(value.schema.properties.scenes.items.properties).not.toHaveProperty('code');
  });
});
