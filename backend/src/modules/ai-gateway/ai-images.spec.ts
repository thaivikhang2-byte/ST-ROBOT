import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { AI_INLINE_IMAGE_LIMITS, supportsInlineImages, validateInlineImages } from './ai-images';
import { CompatibleAdapter } from './compatible.adapter';
import { OpenRouterAdapter } from './openrouter.adapter';
import { OpenAiAdapter } from './openai.adapter';
import { AnthropicAdapter } from './anthropic.adapter';
import { GeminiAdapter } from './gemini.adapter';
import { AiGatewayService } from './ai-gateway.service';
import type { AiChatDto, AiInlineImageDto } from './ai.dto';
import type { ProviderClients } from './provider-clients';
import { ErrorCode, RequestUser } from '../../shared/sdk';

const image: AiInlineImageDto = { mimeType: 'image/png',
  dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' };
const dto: AiChatDto = { messages: [{ role: 'user', content: 'Đọc thông báo trong ảnh', images: [image] }], maxOutputTokens: 100 };
const signal = new AbortController().signal;
const user = { id: 'owner', permissions: ['ai:chat'] } as RequestUser;

describe('Bounded authenticated inline images', () => {
  it('accepts canonical raster data and validates count, encoding, signature and dimensions without URLs', () => {
    expect(validateInlineImages(undefined)).toBe(0);
    expect(validateInlineImages([image, image])).toBe(Buffer.from(image.dataBase64, 'base64').length * 2);
    const hugeDimensions = Buffer.from(image.dataBase64, 'base64'); hugeDimensions.writeUInt32BE(1601, 16);
    for (const images of [
      [image, image, image],
      [{ ...image, dataBase64: image.dataBase64 + '\n' }],
      [{ ...image, mimeType: 'image/jpeg' }],
      [{ ...image, dataBase64: 'https://private.example/image.png' }],
      [{ ...image, dataBase64: hugeDimensions.toString('base64') }],
      [{ ...image, dataBase64: Buffer.alloc(AI_INLINE_IMAGE_LIMITS.imageBytes + 1).toString('base64') }],
    ]) expect(() => validateInlineImages(images as AiInlineImageDto[])).toThrow(BadRequestException);
  });

  it.each(['openai', 'openai-compatible', 'openrouter', 'anthropic', 'gemini'])('advertises only implemented image transports: %s', provider => {
    expect(supportsInlineImages(provider)).toBe(true);
  });
  it('does not advertise unimplemented provider image transports', () => {
    expect(supportsInlineImages('workers-ai')).toBe(false);
    expect(supportsInlineImages('unknown')).toBe(false);
  });

  it.each([CompatibleAdapter, OpenRouterAdapter])('preserves exact inline data in Chat Completions content for %p', async Adapter => {
    const create = jest.fn().mockResolvedValue({ id: 'answer', choices: [{ finish_reason: 'stop', message: { content: 'Read' } }] });
    const client = { chat: { completions: { create } } };
    const clients = { openai: async () => client, openrouter: async () => client } as unknown as ProviderClients;
    await new Adapter(clients).chat('configured-vision-model', dto, signal);
    expect(create.mock.calls[0][0].messages).toEqual([{ role: 'user', content: [
      { type: 'text', text: dto.messages[0].content },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${image.dataBase64}`, detail: 'low' } },
    ] }]);
    expect(create.mock.calls[0][1].signal).toBe(signal);
  });

  it('preserves inline data in OpenAI Responses with storage disabled and bounded detail', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'answer', status: 'completed', output: [] });
    const clients = { openai: async () => ({ responses: { create } }) } as unknown as ProviderClients;
    await new OpenAiAdapter(clients).chat('configured-vision-model', dto, signal);
    expect(create.mock.calls[0][0]).toMatchObject({ store: false, input: [{ role: 'user', content: [
      { type: 'input_text', text: dto.messages[0].content },
      { type: 'input_image', image_url: `data:image/png;base64,${image.dataBase64}`, detail: 'low' },
    ] }] });
  });

  it('preserves image content for Anthropic and Gemini instead of sending text alone', async () => {
    const anthropicCreate = jest.fn().mockResolvedValue({ id: 'answer', stop_reason: 'end_turn', content: [], usage: { input_tokens: 10, output_tokens: 1 } });
    const geminiCreate = jest.fn().mockResolvedValue({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Read' }] } }] });
    const clients = { anthropic: async () => ({ messages: { create: anthropicCreate } }),
      gemini: async () => ({ models: { generateContent: geminiCreate } }) } as unknown as ProviderClients;
    await new AnthropicAdapter(clients).chat('configured-vision-model', dto, signal);
    await new GeminiAdapter(clients).chat('configured-vision-model', dto, signal);
    expect(anthropicCreate.mock.calls[0][0].messages[0].content[1]).toEqual({ type: 'image', source: {
      type: 'base64', media_type: 'image/png', data: image.dataBase64,
    } });
    expect(geminiCreate.mock.calls[0][0].contents[0].parts[1]).toEqual({ inlineData: { mimeType: 'image/png', data: image.dataBase64 } });
  });

  const model = { id: 'vision-model', provider_id: 'woku', providerType: 'openai-compatible',
    capabilities: ['chat', 'vision'], allowed_tools: [], max_input_tokens: 32768, max_output_tokens: 1024, context_tokens: 65536 };
  function gateway(registry = {}): AiGatewayService {
    return new AiGatewayService({ featureFlag: { findUnique: async () => ({ is_enabled: true }) } } as never,
      new ConfigService({ AI_GATEWAY_ENABLED: true }), registry as never, {} as never,
      {} as never, {} as never, {} as never, {} as never, {} as never);
  }
  function validate(service: AiGatewayService, selected: typeof model, value: AiChatDto) {
    return (service as unknown as { validateChat(model: unknown, dto: AiChatDto, user: RequestUser, streaming: boolean): number })
      .validateChat(selected, value, user, false);
  }

  it('reserves image tokens separately from base64 bytes, retains text limits and rejects incompatible targets', () => {
    const service = gateway();
    const textOnly = { ...dto, messages: dto.messages.map(({ images: _images, ...message }) => message) };
    expect(validate(service, model, dto) - validate(service, model, textOnly)).toBe(AI_INLINE_IMAGE_LIMITS.reservedTokensPerImage);
    expect(() => validate(service, { ...model, capabilities: ['chat'] }, dto)).toThrow(expect.objectContaining({ code: ErrorCode.AI_CAPABILITY_UNSUPPORTED }));
    expect(() => validate(service, { ...model, providerType: 'workers-ai' }, dto)).toThrow(expect.objectContaining({ code: ErrorCode.AI_CAPABILITY_UNSUPPORTED }));
    expect(() => validate(service, model, { ...dto, messages: [{ ...dto.messages[0], role: 'assistant' }] })).toThrow(BadRequestException);
    expect(() => validate(service, model, { ...dto, messages: [{ ...dto.messages[0], content: 'x'.repeat(64001) }] })).toThrow(BadRequestException);
    expect(() => validate(service, { ...model, max_input_tokens: 4000 }, dto)).toThrow(expect.objectContaining({ code: ErrorCode.AI_REQUEST_LIMIT_EXCEEDED }));
  });

  it('allows a real image above the old 64KB byte limit without relaxing the text request bound', () => {
    const bytes = Buffer.concat([Buffer.from(image.dataBase64, 'base64'), Buffer.alloc(80 * 1024)]);
    const large = { ...dto, messages: [{ ...dto.messages[0], images: [{ ...image, dataBase64: bytes.toString('base64') }] }] };
    expect(validate(gateway(), model, large)).toBeGreaterThan(4096);
  });

  it('reports configured vision models locally and filters disabled, unconfigured and text-only candidates', async () => {
    const registry = { models: jest.fn().mockResolvedValue([
      model, { ...model, id: 'text', capabilities: ['chat'] }, { ...model, id: 'unconfigured', provider_id: 'missing' },
      { ...model, id: 'workers', provider_id: 'workers' },
    ]), providers: jest.fn().mockResolvedValue([
      { id: 'woku', type: 'openai-compatible', enabled: true, configured: true },
      { id: 'missing', type: 'openai-compatible', enabled: true, configured: false },
      { id: 'workers', type: 'workers-ai', enabled: true, configured: true },
    ]) };
    const service = gateway(registry);
    await expect(service.inlineImageModels(user)).resolves.toEqual([model]);
    await expect(service.configurationStatus(user)).resolves.toMatchObject({ available: true, supportsImages: true, imageReason: 'configured' });
    registry.models.mockResolvedValue([{ ...model, capabilities: ['chat'] }]);
    await expect(service.configurationStatus(user)).resolves.toMatchObject({ supportsImages: false, imageReason: 'vision_model_not_configured' });
  });
});
