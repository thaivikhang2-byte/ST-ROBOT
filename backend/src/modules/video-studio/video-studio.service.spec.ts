import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import type { RequestUser } from '../../shared/sdk';
import { LearningAccessService } from '../progress/learning-access.service';
import { AiGatewayService } from '../ai-gateway/ai-gateway.service';
import { AiRegistryService } from '../ai-gateway/ai-registry.service';
import { VideoStudioCatalog, VideoStudioPlan } from './video-studio.catalog';
import { VideoStudioPlanDto } from './video-studio.dto';
import { VideoStudioService } from './video-studio.service';
import { VideoStudioTransport } from './video-studio.transport';
import { DomainException } from '../../shared/sdk/errors/domain.exception';
import { ErrorCode } from '../../shared/sdk/errors/error-codes.enum';
import { videoPlanOutputBudget } from './video-studio-plan-parser';

// Jest runs the backend as CommonJS. A fixed native-ESM Node process executes
// the real shared validator rather than replacing its technical checks.
const coreUrl = pathToFileURL(resolve(__dirname, '../../../../frontend/src/modules/video-studio/core/index.mjs')).href;
function corePlan(action: 'createCatalogPlan' | 'validateVideoPlan', value: unknown): VideoStudioPlan {
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
    `import * as core from ${JSON.stringify(coreUrl)}; let input=''; for await (const chunk of process.stdin) input+=chunk; process.stdout.write(JSON.stringify(core[${JSON.stringify(action)}](JSON.parse(input))));`],
  { input: JSON.stringify(value), encoding: 'utf8', timeout: 5000, maxBuffer: 65536 }));
}

const actor: RequestUser = { id: 'video-owner', email: 'video-owner@example.test', roleId: 'student-role', roleName: 'student',
  sessionId: 'video-session', permissions: ['learning:read', 'ai:chat'], isActive: true, isEmailVerified: true };
const canonical = new Map<string, VideoStudioPlan>();
beforeAll(() => {
  for (const focus of ['code', 'wiring', 'testing']) canonical.set(focus, corePlan('createCatalogPlan', {
    topicId: 'arduino-led', durationSeconds: 30, level: 'beginner', style: 'guided', focus,
    description: focus === 'code' ? 'Giải thích từng dòng code Arduino cho người mới.'
      : focus === 'wiring' ? 'Hướng dẫn lắp mạch Arduino từng đường nối.' : 'Hướng dẫn kiểm tra LED Arduino sau khi nạp mã.',
  }));
});

function fixture(focus = 'code') {
  const reviewed = structuredClone(canonical.get(focus)!);
  const current = { ...actor, permissions: [...actor.permissions] };
  const tx = { fixture: 'transaction' };
  const access = { actor: jest.fn(async () => current) };
  const db = { $transaction: jest.fn(async (run: (value: unknown) => unknown) => run(tx)),
    videoStudioJob: { findFirst: jest.fn(), updateMany: jest.fn() } };
  const catalog = { create: jest.fn(async () => structuredClone(reviewed)),
    validate: jest.fn(async (value: unknown) => {
      try { return corePlan('validateVideoPlan', value); }
      catch { throw new DomainException('Fixture reviewed plan validation failed.', ErrorCode.VALIDATION_ERROR); }
    }) };
  const selected = { id: 'fixture-chat-model', max_output_tokens: 1200, capabilities: ['chat'], context_tokens: 100000 };
  const registry = { select: jest.fn(async () => selected) };
  const generated = { title: 'Giảng Arduino theo yêu cầu', scenes: reviewed.scenes.map(scene => ({
    id: scene.id, title: `Arduino: ${scene.title}`, narration: focus === 'wiring' ? 'Nối đúng đường dây trên Arduino và kiểm tra cực linh kiện.' : focus === 'code' ? 'Giải thích lệnh và biến trong đoạn mã Arduino đang hiển thị.' : 'Ghi kết quả kiểm thử Arduino theo điều kiện đã chọn.',
    bullets: [focus === 'wiring' ? 'Đấu đúng dây của bài.' : focus === 'code' ? 'Đọc đúng lệnh trong đoạn mã.' : 'Ghi kết quả quan sát.'],
  })) };
  const gateway = { chat: jest.fn(async (): Promise<{text: string; finishReason?: string}> => ({ text: JSON.stringify(generated) })) };
  const worker = { status: jest.fn(), configured: jest.fn(() => true), submit: jest.fn() };
  const service = new VideoStudioService(db as unknown as PrismaService, access as unknown as LearningAccessService,
    new ConfigService({ JWT_SECRET: 'fixture-video-plan-signing-key-with-at-least-32-characters' }),
    catalog as unknown as VideoStudioCatalog, gateway as unknown as AiGatewayService,
    registry as unknown as AiRegistryService, worker as unknown as VideoStudioTransport);
  const dto: VideoStudioPlanDto = { topicId: 'arduino-led', durationSeconds: 30, level: 'beginner', style: 'guided',
    description: reviewed.description, focus: 'auto', mode: 'ai' };
  return { service, dto, reviewed, generated, current, selected, tx, db, access, catalog, registry, gateway, worker };
}

describe('Video lesson AI planning policy', () => {
  it.each(['code', 'wiring', 'testing'])('makes one explicit budgeted request with the resolved %s focus and reviewed scene context', async focus => {
    const f = fixture(focus), controller = new AbortController();
    const result = await f.service.plan(actor, f.dto, controller.signal);
    expect(f.access.actor).toHaveBeenCalledTimes(2);
    expect(f.access.actor).toHaveBeenCalledWith(f.tx, actor, 'learning:read');
    expect(f.registry.select).toHaveBeenCalledTimes(1);
    expect(f.registry.select).toHaveBeenCalledWith(f.current, 'chat');
    expect(f.gateway.chat).toHaveBeenCalledTimes(1);
    const [current, request, signal, responses, registeredTools, execution] = f.gateway.chat.mock.calls[0] as unknown as
      [RequestUser, { modelId: string; allowFallback: boolean; maxOutputTokens: number; tools?: unknown; messages: Array<{role: string; content: string}> }, AbortSignal, boolean, boolean, unknown];
    expect(current).toBe(f.current); expect(signal).toBe(controller.signal);
    expect(request.modelId).toBe(f.selected.id); expect(request.allowFallback).toBe(false);
    expect(request.maxOutputTokens).toBe(1200); expect(request.tools).toBeUndefined();
    expect(responses).toBe(false); expect(registeredTools).toBe(false); expect(execution).toEqual({ maxAttempts: 1 });
    expect(request.messages.map(value => value.role)).toEqual(['system', 'user']);
    expect(request.messages[0].content).toContain('untrusted input');
    const supplied = JSON.parse(request.messages[1].content);
    expect(supplied).toMatchObject({ topicId: f.reviewed.topicId, description: f.dto.description, focus, level: f.dto.level, style: f.dto.style });
    expect(supplied.scenes).toHaveLength(f.reviewed.scenes.length);
    for (const [index, scene] of f.reviewed.scenes.entries()) {
      expect(supplied.scenes[index]).toMatchObject({ id: scene.id, kind: scene.kind, durationSeconds: scene.durationSeconds,
        narrationWordBudget: Math.max(10, Math.floor(scene.durationSeconds * 3.5)) });
      expect(supplied.reviewedCode).toBe(f.reviewed.scenes.find(value => value.code)?.code);
      expect(supplied.scenes[index].code).toBeUndefined();
      expect(supplied.scenes[index].codeExcerpt).toBe(scene.code && scene.codeRange
        ? scene.code.split('\n').slice(scene.codeRange[0] - 1, scene.codeRange[1]).join('\n') : scene.code);
      expect(supplied.scenes[index].codeRange).toEqual(scene.codeRange);
      expect(supplied.scenes[index].wiringStep).toBe(scene.wiringStep);
    }
    expect(result.plan.origin).toBe('ai'); expect(result.plan.focus).toBe(focus);
    expect(result.planToken).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it('uses a duration-sized allowance within the selected model limit', async () => {
    const f = fixture(); f.selected.max_output_tokens = 8000;
    await f.service.plan(actor, f.dto);
    expect((f.gateway.chat.mock.calls[0] as unknown as [unknown, {maxOutputTokens: number}])[1].maxOutputTokens).toBe(videoPlanOutputBudget(f.reviewed, 8000));
  });

  it('sends the actual 90-second HC-SR04 assembly-only request as six wiring scenes despite stale LED/code controls', async () => {
    const f = fixture('wiring'), description = 'chỉ hd lắp hcsr04,chỉ lắp mạch thôi ko chỉ code';
    const dto: VideoStudioPlanDto = {...f.dto,topicId:'arduino-led',focus:'code',durationSeconds:90,description};
    const reviewed = corePlan('createCatalogPlan',dto);
    expect(reviewed.topicId).toBe('arduino-distance'); expect(reviewed.focus).toBe('wiring'); expect(reviewed.scenes).toHaveLength(6);
    f.catalog.create.mockResolvedValue(reviewed); f.selected.max_output_tokens = 8000;
    const generated = {title:'Lắp mạch HC-SR04 từng đường dây', scenes:reviewed.scenes.map(scene=>({
      id:scene.id,title:scene.title,narration:scene.narration,bullets:scene.bullets,
    }))};
    f.gateway.chat.mockResolvedValue({text:'```json\n'+JSON.stringify(generated)+'\n```',finishReason:'stop'});
    const {plan} = await f.service.plan(actor,dto);
    expect(plan).toMatchObject({origin:'ai',topicId:'arduino-distance',focus:'wiring'}); expect(plan.durationSeconds).toBeGreaterThan(15);
    expect(plan.scenes.every(scene=>scene.kind==='circuit'&&!scene.code)).toBe(true);
    const request = (f.gateway.chat.mock.calls[0] as unknown as [unknown,{maxOutputTokens:number;messages:Array<{role:string;content:string}>}])[1];
    const payload=JSON.parse(request.messages[1].content);
    expect(payload).toMatchObject({topicId:'arduino-distance',focus:'wiring',description});
    expect(payload).not.toHaveProperty('reviewedCode'); expect(payload.scenes).toHaveLength(6);
    expect(payload.scenes.every((scene:Record<string,unknown>)=>!scene.code&&!scene.codeExcerpt&&!scene.codeRange)).toBe(true);
    expect(request.maxOutputTokens).toBe(4200); expect(f.gateway.chat).toHaveBeenCalledTimes(1);
    expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it('preserves both assembly and code scenes for combined micro:bit requests even when focus selector was stale', async () => {
    const f = fixture('code'), description = 'làm cả code và lắp trên micro';
    const dto: VideoStudioPlanDto = { ...f.dto, topicId: 'arduino-led', focus: 'code', durationSeconds: 60, description };
    const reviewed = corePlan('createCatalogPlan', dto);
    expect(reviewed.topicId).toBe('microbit-led'); expect(reviewed.focus).toBe('wiring-code');
    expect(reviewed.scenes.some(scene => scene.kind === 'circuit')).toBe(true);
    expect(reviewed.scenes.some(scene => scene.kind === 'code')).toBe(true);
    f.catalog.create.mockResolvedValue(reviewed); f.selected.max_output_tokens = 8000;
    const generated = { title: 'Chuẩn bị và lập trình trái tim trên micro:bit', scenes: reviewed.scenes.map(scene => ({
      id: scene.id, title: scene.title, narration: scene.narration, bullets: scene.bullets,
    })) };
    f.gateway.chat.mockResolvedValue({ text: JSON.stringify(generated), finishReason: 'stop' });
    const { plan } = await f.service.plan(actor, dto);
    expect(plan).toMatchObject({ origin: 'ai', topicId: 'microbit-led', focus: 'wiring-code' }); expect(plan.durationSeconds).toBeGreaterThan(15);
    expect(plan.scenes.filter(scene => scene.kind === 'circuit')).toHaveLength(2);
    expect(plan.scenes.filter(scene => scene.kind === 'code')).toHaveLength(3);
  });

  it('accepts a complete 90-second AI script wrapped in explanatory text without making another call', async () => {
    const f = fixture();
    f.reviewed.durationSeconds = 90;
    for (const scene of f.reviewed.scenes) scene.durationSeconds *= 3;
    f.catalog.create.mockResolvedValue(f.reviewed);
    f.selected.max_output_tokens = 8000;
    f.gateway.chat.mockResolvedValue({ text: 'Kịch bản theo yêu cầu:\n```json\n' + JSON.stringify(f.generated) + '\n```', finishReason: 'stop' });
    const result = await f.service.plan(actor, { ...f.dto, durationSeconds: 90 });
    expect(result.plan.durationSeconds).toBeGreaterThan(15); expect(result.plan.origin).toBe('ai');
    const request = (f.gateway.chat.mock.calls[0] as unknown as [unknown, {maxOutputTokens: number}])[1];
    expect(request.maxOutputTokens).toBe(videoPlanOutputBudget(f.reviewed, 8000));
    expect(request.maxOutputTokens).toBeGreaterThan(videoPlanOutputBudget({...f.reviewed, durationSeconds:60}, 8000));
    expect(f.gateway.chat).toHaveBeenCalledTimes(1); expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it.each(['output', 'context'])('rejects an insufficient %s limit before spending a provider call', async limit => {
    const f = fixture();
    if (limit === 'output') f.selected.max_output_tokens = 200;
    else f.selected.context_tokens = 100;
    await expect(f.service.plan(actor, f.dto)).rejects.toMatchObject({code:'VALIDATION_ERROR', message:expect.stringContaining('chưa đủ dung lượng')});
    expect(f.gateway.chat).not.toHaveBeenCalled(); expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it('uses provider JSON schema only when the registry declares structured output', async () => {
    const f = fixture(); f.selected.capabilities.push('structured_output');
    await f.service.plan(actor, f.dto);
    const request = (f.gateway.chat.mock.calls[0] as unknown as [unknown, {structuredOutput?: {schema: {properties: {scenes: {items: {properties: {id: {enum: string[]}}}}}}}}])[1];
    expect(request.structuredOutput?.schema.properties.scenes.items.properties.id.enum).toEqual(f.reviewed.scenes.map(scene=>scene.id));
    const plain = fixture(); await plain.service.plan(actor, plain.dto);
    expect((plain.gateway.chat.mock.calls[0] as unknown as [unknown, Record<string,unknown>])[1]).not.toHaveProperty('structuredOutput');
  });

  it.each(['length', 'max_tokens', 'MAX_TOKENS'])('reports %s as a cut-off answer without retrying AI or rendering a partial script', async finishReason => {
    const f = fixture(); f.gateway.chat.mockResolvedValue({ text: JSON.stringify(f.generated).slice(0,-5), finishReason });
    await expect(f.service.plan(actor, {...f.dto,durationSeconds:90})).rejects.toMatchObject({code:'VALIDATION_ERROR',message:expect.stringContaining('dang dở')});
    expect(f.gateway.chat).toHaveBeenCalledTimes(1); expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it.each(['code', 'wiring'])('applies requested titles, narration and bullets while preserving reviewed %s visuals and code', async focus => {
    const f = fixture(focus);
    const rewrites = f.generated.scenes.map(scene => ({ ...scene, kind: 'experiment', code: 'unreviewed code', codeRange: [99, 100], wiringStep: 999 })).reverse();
    f.gateway.chat.mockResolvedValue({ text: JSON.stringify({ title: '  Arduino theo yêu cầu  ', scenes: rewrites }) });
    const { plan } = await f.service.plan(actor, f.dto);
    expect(plan.title).toBe('Arduino theo yêu cầu');
    expect(plan.description).toBe(f.reviewed.description); expect(plan.references).toEqual(f.reviewed.references);
    expect(plan.durationSeconds).toBeGreaterThan(15);
    for (const [index, scene] of plan.scenes.entries()) {
      const previous = f.reviewed.scenes[index], edited = rewrites.find(value => value.id === scene.id)!;
      expect(scene).toMatchObject({ id: previous.id, kind: previous.kind,
        title: edited.title, narration: edited.narration, bullets: edited.bullets });
      expect(scene.code).toBe(previous.code); expect(scene.codeRange).toEqual(previous.codeRange);
      expect(scene.wiringStep).toBe(previous.wiringStep);
    }
    expect(f.catalog.validate).toHaveBeenCalledTimes(1);
  });

  it('returns a catalog plan without any AI, registry or render request', async () => {
    const f = fixture(); f.current.permissions = ['learning:read'];
    const result = await f.service.plan(actor, { ...f.dto, mode: 'catalog' });
    expect(result.plan).toEqual(f.reviewed);
    expect(f.gateway.chat).not.toHaveBeenCalled(); expect(f.registry.select).not.toHaveBeenCalled();
    expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it('requires current AI permission rather than trusting the request actor', async () => {
    const f = fixture(); f.current.permissions = ['learning:read'];
    await expect(f.service.plan(actor, f.dto)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(f.gateway.chat).not.toHaveBeenCalled(); expect(f.registry.select).not.toHaveBeenCalled();
  });

  it('does not retry a provider failure or submit a render job', async () => {
    const f = fixture(), rejection = new Error('fixture provider unavailable');
    f.gateway.chat.mockRejectedValue(rejection);
    await expect(f.service.plan(actor, f.dto)).rejects.toBe(rejection);
    expect(f.gateway.chat).toHaveBeenCalledTimes(1); expect(f.catalog.validate).not.toHaveBeenCalled();
    expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it('rechecks the session after AI generation before accepting or signing its output', async () => {
    const f = fixture(), revoked = new Error('fixture session revoked');
    f.access.actor.mockResolvedValueOnce(f.current).mockRejectedValueOnce(revoked);
    await expect(f.service.plan(actor, f.dto)).rejects.toBe(revoked);
    expect(f.gateway.chat).toHaveBeenCalledTimes(1); expect(f.catalog.validate).not.toHaveBeenCalled();
  });

  it('rejects cancelled AI work before validation or rendering', async () => {
    const f = fixture(), controller = new AbortController();
    f.gateway.chat.mockImplementation(async () => { controller.abort(); return { text: JSON.stringify(f.generated) }; });
    await expect(f.service.plan(actor, f.dto, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.gateway.chat).toHaveBeenCalledTimes(1); expect(f.catalog.validate).not.toHaveBeenCalled();
    expect(f.worker.submit).not.toHaveBeenCalled();
  });

  it.each(['duplicate-id', 'missing-scene', 'extra-scene', 'unknown-id', 'blank-narration', 'non-string-narration',
    'long-narration', 'excessive-word-count', 'blank-title', 'long-title', 'invalid-bullets', 'long-bullet', 'long-video-title', 'off-topic-video-title', 'missing-video-title', 'missing-scene-title', 'missing-scene-bullets', 'invalid-json'])
  ('rejects %s output without retrying AI or queuing a video', async scenario => {
    const f = fixture(), data = structuredClone(f.generated);
    switch (scenario) {
      case 'duplicate-id': data.scenes[0].id = data.scenes[1].id; break;
      case 'missing-scene': data.scenes.pop(); break;
      case 'extra-scene': data.scenes.push({ ...data.scenes[0], id: 'extra' }); break;
      case 'unknown-id': data.scenes[0].id = 'unreviewed-scene'; break;
      case 'blank-narration': data.scenes[0].narration = '  '; break;
      case 'non-string-narration': Object.assign(data.scenes[0], { narration: null }); break;
      case 'long-narration': data.scenes[0].narration = 'Arduino ' + 'x'.repeat(600); break;
      case 'excessive-word-count': data.scenes[0].narration = 'LED '.repeat(70); break;
      case 'blank-title': data.scenes[0].title = '  '; break;
      case 'long-title': data.scenes[0].title = 'x'.repeat(141); break;
      case 'invalid-bullets': data.scenes[0].bullets = ['one', 'two', 'three', 'four']; break;
      case 'long-bullet': data.scenes[0].bullets = ['x'.repeat(131)]; break;
      case 'long-video-title': data.title = 'x'.repeat(161); break;
      case 'off-topic-video-title': data.title = 'Video về bóng đá'; break;
      case 'missing-video-title': delete (data as {title?:string}).title; break;
      case 'missing-scene-title': delete (data.scenes[0] as {title?:string}).title; break;
      case 'missing-scene-bullets': delete (data.scenes[0] as {bullets?:string[]}).bullets; break;
    }
    f.gateway.chat.mockResolvedValue({ text: scenario === 'invalid-json' ? 'not JSON' : JSON.stringify(data) });
    await expect(f.service.plan(actor, f.dto)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(f.gateway.chat).toHaveBeenCalledTimes(1); expect(f.worker.submit).not.toHaveBeenCalled();
  });
});

describe('Video worker phase forwarding', () => {
  it.each([
    { phase: 'speech', elapsedSeconds: 12.5, queuePosition: 0 },
    { phase: 'encoding', elapsedSeconds: 18, queuePosition: 2 },
    { phase: 'verifying', elapsedSeconds: 4000, queuePosition: 20 },
    { phase: 'untrusted-private-stage', elapsedSeconds: Number.NaN, queuePosition: -1 },
  ])('forwards only bounded public phase metadata: %j', async detail => {
    const f = fixture(), row = { id: 'video-job-id', user_id: actor.id, title: 'Arduino', mode: 'ai', status: 'rendering',
      progress: 30, worker_id: 'worker-job-id', created_at: new Date(), updated_at: new Date(), expires_at: null,
      error_code: null, duration_seconds: null, byte_length: null, sha256: null };
    f.db.videoStudioJob.findFirst.mockImplementation(async () => ({ ...row }));
    f.db.videoStudioJob.updateMany.mockImplementation(async ({ data }: {data: Partial<typeof row>}) => { Object.assign(row, data); return { count: 1 }; });
    f.worker.status.mockResolvedValue({ status: 'rendering', progress: 40, ...detail, secret: 'must-not-escape', source: 'private-source' });
    const result = await f.service.job(actor, row.id);
    expect(result.progress).toBe(40); expect(result).not.toHaveProperty('worker_id');
    expect(result).not.toHaveProperty('secret'); expect(result).not.toHaveProperty('source');
    if (detail.phase.startsWith('untrusted')) {
      expect(result).not.toHaveProperty('phase'); expect(result).not.toHaveProperty('elapsedSeconds'); expect(result).not.toHaveProperty('queuePosition');
    } else {
      expect(result).toMatchObject({ phase: detail.phase, elapsedSeconds: Math.min(3600, detail.elapsedSeconds), queuePosition: detail.queuePosition });
    }
    expect(f.db.videoStudioJob.updateMany.mock.calls[0][0].data).not.toHaveProperty('phase');
  });
});
