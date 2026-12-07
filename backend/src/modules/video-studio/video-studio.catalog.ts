import { Injectable } from '@nestjs/common';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DomainException } from '../../shared/sdk/errors/domain.exception';
import { ErrorCode } from '../../shared/sdk/errors/error-codes.enum';

export interface VideoStudioWire {
  from: string;
  to: string;
}
export interface VideoStudioVisualItem {
  heading: string;
  detail: string;
}
export interface VideoStudioScene {
  id: string; kind: string; title: string; narration: string;
  bullets: string[]; code?: string; codeFile?: string; codeRange?: number[];
  wiring?: VideoStudioWire[]; wiringStep?: number; visualItems?: VideoStudioVisualItem[]; durationSeconds: number; narrationSeconds?: number;
}
export interface VideoStudioPlan {
  version: number; topicId: string; title: string; board?: string; custom?: boolean; language: string; durationSeconds: number;
  level: string; style: string; focus?: string; focusPolicy?: string; description?: string; origin: 'catalog' | 'ai'; scenes: VideoStudioScene[];
  references: Array<{ title: string; url: string }>;
}
type Core = {
  TOPICS: unknown[];
  createCatalogPlan(input: unknown): VideoStudioPlan;
  validateVideoPlan(plan: unknown): VideoStudioPlan;
  assertStemNarration(value: string, options: { topicId: string; custom?: boolean }): unknown;
};
// Keep native ESM import: TypeScript's CommonJS transform cannot require shared .mjs.
const importNative = new Function('url', 'return import(url)') as (url: string) => Promise<Core>;

@Injectable()
export class VideoStudioCatalog {
  private core?: Promise<Core>;
  private load() {
    return this.core ??= importNative(pathToFileURL(resolve(__dirname, '../../../video-studio-core/index.mjs')).href);
  }
  private invalid(error: unknown, fallback: string) {
    const value = error as { code?: unknown; message?: unknown } | undefined;
    const message = typeof value?.code === 'string' && /^VIDEO_[A-Z_]+$/.test(value.code)
      && typeof value.message === 'string' && value.message.length <= 500 ? value.message : fallback;
    return new DomainException(message, ErrorCode.VALIDATION_ERROR);
  }
  async topics() { return (await this.load()).TOPICS; }
  async create(input: unknown) {
    try { return (await this.load()).createCatalogPlan(input && typeof input === 'object' ? { ...input } : input); }
    catch (error) { throw this.invalid(error, 'Chọn chủ đề STEM Robotics được hỗ trợ và mô tả trong phạm vi bài học.'); }
  }
  async validate(value: unknown): Promise<VideoStudioPlan> {
    if (!value || typeof value !== 'object' || Buffer.byteLength(JSON.stringify(value)) > 60000)
      throw new DomainException('Kịch bản video vượt giới hạn cho phép.', ErrorCode.VALIDATION_ERROR);
    try {
      const core = await this.load();
      const plan = core.validateVideoPlan(value);
      for (const scene of plan.scenes) core.assertStemNarration([scene.title, scene.narration, ...scene.bullets].join('\n'), { topicId: plan.topicId, custom: Boolean(plan.custom) });
      return plan;
    } catch (error) { throw this.invalid(error, 'Kịch bản cần thuộc STEM Robotics, giữ cấu trúc hợp lệ và đúng giới hạn của video.'); }
  }
}
