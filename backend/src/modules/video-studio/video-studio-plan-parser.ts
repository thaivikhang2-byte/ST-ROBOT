import type { AiResult } from '../ai-gateway/ai.types';
import type { VideoStudioPlan } from './video-studio.catalog';

export type VideoPlanResponseFailure = 'truncated' | 'invalid' | 'oversized' | 'ambiguous';
export class VideoPlanResponseError extends Error {
  constructor(readonly reason: VideoPlanResponseFailure) {
    super(reason === 'truncated'
      ? 'AI đã dừng khi kịch bản còn dang dở vì chạm giới hạn trả lời. Bản xem trước trước đó vẫn được giữ; hệ thống chưa dựng video và không tự gọi lại AI. Người quản trị có thể tăng giới hạn đầu ra của model rồi thử lại.'
      : reason === 'oversized'
        ? 'Phản hồi AI vượt giới hạn kịch bản. Nội dung trước đó vẫn được giữ; chưa tạo video hoặc gọi AI lại.'
        : 'AI chưa trả về một kịch bản JSON hoàn chỉnh. Nội dung trước đó vẫn được giữ; chưa tạo video hoặc gọi AI lại.');
    this.name = 'VideoPlanResponseError';
  }
}
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const candidate = (value: unknown): value is Record<string, unknown> => record(value) && Array.isArray(value.scenes);

/** A larger lesson needs room for its scene text and JSON framing, not another paid request. */
export function videoPlanOutputBudget(plan: Pick<VideoStudioPlan, 'durationSeconds' | 'scenes' | 'custom'>, modelLimit: number) {
  const base = plan.custom ? 2000 : 1200;
  const cap = plan.custom ? 5200 : 4200;
  const requested = Math.max(1800, Math.min(cap, Math.ceil(base + plan.durationSeconds * 20 + plan.scenes.length * 200)));
  return Math.max(1, Math.min(requested, Number.isFinite(modelLimit) ? Math.floor(modelLimit) : requested));
}

/** Only wrapper text is tolerated. Missing braces, invalid JSON and competing scripts are never repaired. */
export function parseVideoPlanResponse(result: Pick<AiResult, 'text'> & Partial<Pick<AiResult, 'finishReason'>>) {
  const reason = String(result.finishReason || '').trim().toLowerCase();
  if (['length', 'max_tokens', 'max_output_tokens', 'token_limit', 'max_completion_tokens', 'incomplete'].includes(reason))
    throw new VideoPlanResponseError('truncated');
  if (typeof result.text !== 'string' || !result.text.trim()) throw new VideoPlanResponseError('invalid');
  if (result.text.length > 32000 || Buffer.byteLength(result.text) > 80000) throw new VideoPlanResponseError('oversized');
  let text = result.text.replace(/^\uFEFF/, '').trim();
  // Some compatible models include a completed reasoning block in content. Do
  // not extract a draft JSON object from an unfinished thinking block.
  while (/^<think\b[^>]*>/i.test(text)) {
    const end = text.search(/<\/think\s*>/i);
    if (end < 0) throw new VideoPlanResponseError('invalid');
    text = text.slice(end).replace(/^<\/think\s*>/i, '').trim();
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (candidate(parsed)) return parsed;
    throw new VideoPlanResponseError('invalid');
  } catch (error) { if (error instanceof VideoPlanResponseError) throw error; }
  const candidates: Record<string, unknown>[] = [];
  let start = -1, depth = 0, quoted = false, escaped = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (start === -1) {
      if (char === '{') { start = index; depth = 1; quoted = false; escaped = false; }
      continue;
    }
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) {
      try { const parsed: unknown = JSON.parse(text.slice(start, index + 1)); if (candidate(parsed)) candidates.push(parsed); }
      catch { /* A complete but invalid object is not repaired. */ }
      start = -1;
      if (candidates.length > 1) throw new VideoPlanResponseError('ambiguous');
    }
  }
  if (candidates.length !== 1 || start !== -1) throw new VideoPlanResponseError('invalid');
  return candidates[0];
}

/** JSON mode is enabled only for a registry model that declares this capability. */
export function videoPlanOutputSchema(plan: VideoStudioPlan) {
  if (plan.custom) {
    const allowedKinds = ({
      wiring: ['circuit'],
      code: ['code'],
      testing: ['experiment'],
      'wiring-code': ['circuit', 'code'],
      'wiring-testing': ['circuit', 'experiment'],
      'code-testing': ['code', 'experiment'],
    } as Record<string, string[]>)[plan.focus || 'overview'] || ['intro', 'circuit', 'code', 'experiment', 'recap'];
    return { name: 'strobot_custom_video_lesson', schema: { type: 'object', additionalProperties: false,
      required: ['title', 'board', 'scenes'], properties: {
        title: { type: 'string', maxLength: 160 },
        board: { type: 'string', maxLength: 80 },
        codeFile: { type: 'string', maxLength: 60 },
        code: { type: 'string', maxLength: 4500 },
        wiring: { type: 'array', maxItems: 12, items: { type: 'object', additionalProperties: false,
          required: ['from', 'to'], properties: { from: { type: 'string', maxLength: 60 }, to: { type: 'string', maxLength: 60 } } } },
        scenes: { type: 'array', minItems: 3, maxItems: 8,
          items: { type: 'object', additionalProperties: false, required: ['id', 'kind', 'title', 'narration', 'bullets'], properties: {
            id: { type: 'string', maxLength: 40 },
            kind: { type: 'string', enum: allowedKinds },
            title: { type: 'string', maxLength: 140 },
            narration: { type: 'string', maxLength: 600 },
            bullets: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', maxLength: 130 } },
            wiringStep: { type: 'integer', minimum: 0, maximum: 12 },
            codeRange: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer', minimum: 1 } },
          } },
        },
      },
    } };
  }
  return { name: 'strobot_video_lesson', schema: { type: 'object', additionalProperties: false,
    required: ['title', 'scenes'], properties: {
      title: { type: 'string', maxLength: 160 },
      scenes: { type: 'array', minItems: plan.scenes.length, maxItems: plan.scenes.length,
        items: { type: 'object', additionalProperties: false, required: ['id', 'title', 'narration', 'bullets'], properties: {
          id: { type: 'string', enum: plan.scenes.map(scene => scene.id) }, title: { type: 'string', maxLength: 140 },
          narration: { type: 'string', maxLength: 600 },
          bullets: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', maxLength: 130 } },
        } },
      },
    },
  } };
}
