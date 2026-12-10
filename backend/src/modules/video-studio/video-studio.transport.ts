import { HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Agent } from 'undici';
import { lookup } from 'node:dns';
import { DomainException } from '../../shared/sdk/errors/domain.exception';
import { ErrorCode } from '../../shared/sdk/errors/error-codes.enum';
import { hardwareCompilerConfig, HardwareCompilerConfig } from '../hardware/hardware-transport';
import { publicProviderAddress } from '../ai-gateway/secure-provider-fetch';

const JSON_BYTES = 65536;
export const VIDEO_STUDIO_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const states = new Set(['queued', 'rendering', 'ready', 'failed', 'cancelled']);
const renderFailures = new Set(['VIDEO_STUDIO_RENDER_FAILED', 'VIDEO_STUDIO_RENDER_TIMEOUT',
  'VIDEO_STUDIO_NARRATION_TOO_LONG', 'VIDEO_STUDIO_MEDIA_INVALID', 'VIDEO_STUDIO_CANCELLED']);
const jobId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{8,96}$/.test(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export type VideoStudioWorkerCode = 'VIDEO_STUDIO_NOT_CONFIGURED' | 'VIDEO_STUDIO_WORKER_UNAVAILABLE'
  | 'VIDEO_STUDIO_WORKER_AUTH' | 'VIDEO_STUDIO_WORKER_BUSY' | 'VIDEO_STUDIO_RESPONSE_INVALID'
  | 'VIDEO_STUDIO_JOB_EXPIRED' | 'VIDEO_STUDIO_REQUEST_CANCELLED' | 'VIDEO_STUDIO_REQUEST_INVALID'
  | 'VIDEO_STUDIO_DOWNLOAD_TIMEOUT';

/** Stable, public failure classification. Upstream messages and URLs never escape. */
export class VideoStudioWorkerError extends DomainException {
  constructor(readonly workerCode: VideoStudioWorkerCode, message: string, status: HttpStatus = HttpStatus.SERVICE_UNAVAILABLE) {
    super(message, status === HttpStatus.GONE ? ErrorCode.NOT_FOUND
      : status === HttpStatus.BAD_REQUEST ? ErrorCode.VALIDATION_ERROR : ErrorCode.SERVICE_UNAVAILABLE,
    status, { workerCode });
  }
}
const unavailable = () => new VideoStudioWorkerError('VIDEO_STUDIO_WORKER_UNAVAILABLE', 'Chưa kết nối được dịch vụ dựng video. Bản kịch bản của bạn vẫn được giữ.');
const invalidResponse = () => new VideoStudioWorkerError('VIDEO_STUDIO_RESPONSE_INVALID', 'Dịch vụ dựng video chưa trả về kết quả hợp lệ. Hãy thử lại sau.', HttpStatus.BAD_GATEWAY);
const cancelled = () => new VideoStudioWorkerError('VIDEO_STUDIO_REQUEST_CANCELLED', 'Đã dừng yêu cầu dựng video.', HttpStatus.REQUEST_TIMEOUT);

function delay(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); signal.removeEventListener('abort', stop); reject(cancelled()); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, 1500);
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
  });
}

@Injectable()
export class VideoStudioTransport implements OnModuleDestroy {
  private readonly agent = new Agent({
    connections: 2, headersTimeout: 90000, bodyTimeout: 30000,
    connect: { lookup(hostname, options, callback) {
      lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
        if (error) return callback(error, [], undefined);
        if (!addresses.length || addresses.some(address => !publicProviderAddress(address.address)))
          return callback(new Error('Video worker address denied'), [], undefined);
        if (options.all) callback(null, addresses, undefined);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    } },
  });

  constructor(private readonly config: ConfigService) {}

  private settings(): HardwareCompilerConfig | null {
    const raw = this.config.get<unknown>('VIDEO_STUDIO_ALLOW_LOCAL_HTTP');
    const local = (raw === true || raw === 'true') && this.config.get('app.nodeEnv') !== 'production'
      && this.config.get('NODE_ENV') !== 'production';
    return hardwareCompilerConfig(this.config.get('VIDEO_STUDIO_WORKER_URL'), this.config.get('VIDEO_STUDIO_WORKER_SECRET'), local);
  }
  configured() { return this.settings() !== null; }
  private requireSettings() {
    const settings = this.settings();
    if (!settings) throw new VideoStudioWorkerError('VIDEO_STUDIO_NOT_CONFIGURED',
      'Chưa kết nối dịch vụ xuất MP4. Bạn vẫn có thể tạo, chỉnh và xem trước kịch bản.');
    return settings;
  }
  private signal(external: AbortSignal | undefined, timeout = 100000) {
    return external ? AbortSignal.any([external, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout);
  }
  private async response(config: HardwareCompilerConfig, path: string, method: 'GET' | 'POST' | 'DELETE', signal: AbortSignal, body?: string) {
    if (signal.aborted) throw cancelled();
    try {
      const health = path === '/health';
      const response = await fetch(config.baseUrl + path, {
        method, signal, redirect: 'manual',
        headers: { Accept: path.endsWith('/video') ? 'video/mp4' : path === '/speech' ? 'audio/wav' : 'application/json',
          ...(health ? { 'Cache-Control': 'no-cache' } : { Authorization: 'Bearer ' + config.secret }),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body }),
        ...(!config.local ? { dispatcher: this.agent } : {}),
      } as RequestInit);
      if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); throw invalidResponse(); }
      return response;
    } catch (error) {
      if (signal.aborted) throw cancelled();
      if (error instanceof VideoStudioWorkerError) throw error;
      throw unavailable();
    }
  }
  private async bytes(response: Response, maximum: number, signal?: AbortSignal): Promise<Buffer> {
    const length = response.headers.get('content-length');
    if (!response.body || length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)) || Number(length) > maximum)) {
      await response.body?.cancel(); throw invalidResponse();
    }
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    let stop: (() => void) | undefined;
    const interrupted = new Promise<never>((_, reject) => {
      stop = () => { void reader.cancel().catch(() => {}); reject(cancelled()); };
      signal?.addEventListener('abort', stop, { once: true });
      if (signal?.aborted) stop();
    });
    interrupted.catch(() => {});
    try {
      while (true) {
        const part = await Promise.race([reader.read(), interrupted]);
        if (signal?.aborted) throw cancelled();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maximum) { await reader.cancel(); throw invalidResponse(); }
        chunks.push(part.value);
      }
      if (length !== null && size !== Number(length)) throw invalidResponse();
    } catch (error) {
      if (error instanceof VideoStudioWorkerError) throw error;
      throw unavailable();
    } finally {
      if (stop) signal?.removeEventListener('abort', stop);
      try { reader.releaseLock(); } catch { /* A cancelled transport may retain a pending read. */ }
    }
    return Buffer.concat(chunks, size);
  }
  private async json(response: Response, maximum = JSON_BYTES): Promise<Record<string, unknown>> {
    if (!/application\/json/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel(); throw invalidResponse();
    }
    const bytes = await this.bytes(response, maximum);
    try { const value: unknown = JSON.parse(bytes.toString('utf8')); if (!object(value)) throw Error(); return value; }
    catch { throw invalidResponse(); }
  }
  private async accepted(response: Response) {
    if (response.ok) return;
    await response.body?.cancel();
    if (response.status === 404 || response.status === 410)
      throw new VideoStudioWorkerError('VIDEO_STUDIO_JOB_EXPIRED', 'Video tạm trên dịch vụ dựng đã hết hạn hoặc không còn tồn tại. Bạn có thể xuất lại từ kịch bản đã lưu.', HttpStatus.GONE);
    if (response.status === 401 || response.status === 403)
      throw new VideoStudioWorkerError('VIDEO_STUDIO_WORKER_AUTH', 'Kết nối dịch vụ dựng video cần được quản trị viên kiểm tra.');
    if ([429, 502, 503, 504].includes(response.status))
      throw new VideoStudioWorkerError('VIDEO_STUDIO_WORKER_BUSY', 'Dịch vụ dựng video đang bận hoặc chưa sẵn sàng. Không có yêu cầu nào được tự gửi lại.');
    throw invalidResponse();
  }
  private async ready(config: HardwareCompilerConfig, signal: AbortSignal) {
    const warming = AbortSignal.any([signal, AbortSignal.timeout(85000)]);
    while (!warming.aborted) {
      let response: Response;
      try { response = await this.response(config, '/health', 'GET', warming); }
      catch (error) {
        if (warming.aborted) break;
        if (!(error instanceof VideoStudioWorkerError) || error.workerCode !== 'VIDEO_STUDIO_WORKER_UNAVAILABLE') throw error;
        await delay(warming).catch(() => { throw signal.aborted ? cancelled() : unavailable(); }); continue;
      }
      if ([429, 502, 503, 504].includes(response.status)) {
        await response.body?.cancel();
        await delay(warming).catch(() => { throw signal.aborted ? cancelled() : unavailable(); }); continue;
      }
      await this.accepted(response);
      const value = await this.json(response, 4096);
      if (value.status !== 'ok' || value.service !== 'strobot-video-studio' || value.version !== 1) throw invalidResponse();
      return;
    }
    throw signal.aborted ? cancelled() : unavailable();
  }
  async submit(plan: unknown, signal?: AbortSignal): Promise<{ id: string; status: string }> {
    const config = this.requireSettings(), deadline = this.signal(signal);
    let body: string;
    try { body = JSON.stringify({ plan }); } catch { body = ''; }
    if (!body || Buffer.byteLength(body) > JSON_BYTES)
      throw new VideoStudioWorkerError('VIDEO_STUDIO_REQUEST_INVALID', 'Kịch bản video vượt giới hạn cho phép.', HttpStatus.BAD_REQUEST);
    await this.ready(config, deadline);
    const response = await this.response(config, '/jobs', 'POST', deadline, body);
    await this.accepted(response);
    const value = await this.json(response);
    if (!jobId(value.id) || typeof value.status !== 'string' || !states.has(value.status)) throw invalidResponse();
    return { id: value.id, status: value.status };
  }
  private requireId(id: string) {
    if (!jobId(id)) throw new VideoStudioWorkerError('VIDEO_STUDIO_REQUEST_INVALID', 'Mã video chưa hợp lệ.', HttpStatus.BAD_REQUEST);
    return encodeURIComponent(id);
  }
  async status(id: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const config = this.requireSettings();
    const response = await this.response(config, '/jobs/' + this.requireId(id), 'GET', this.signal(signal, 30000));
    await this.accepted(response);
    const value = await this.json(response, 8192);
    if (value.id !== id || typeof value.status !== 'string' || !states.has(value.status)
      || typeof value.progress !== 'number' || !Number.isFinite(value.progress) || value.progress < 0 || value.progress > 100) throw invalidResponse();
    if (value.status === 'ready' && (typeof value.durationSeconds !== 'number' || !Number.isFinite(value.durationSeconds)
      || value.durationSeconds <= 0 || value.durationSeconds > 600 || !Number.isSafeInteger(value.byteLength)
      || Number(value.byteLength) < 24 || Number(value.byteLength) > VIDEO_STUDIO_DOWNLOAD_BYTES
      || typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sha256))) throw invalidResponse();
    // Only public status metadata survives; arbitrary provider keys are dropped.
    const safe: Record<string, unknown> = { id, status: value.status, progress: value.progress };
    for (const field of ['durationSeconds', 'byteLength']) {
      const amount = value[field];
      if (typeof amount === 'number' && Number.isFinite(amount) && amount >= 0
        && amount <= (field === 'byteLength' ? VIDEO_STUDIO_DOWNLOAD_BYTES : 600)) safe[field] = amount;
    }
    if (typeof value.sha256 === 'string' && /^[a-f0-9]{64}$/.test(value.sha256)) safe.sha256 = value.sha256;
    if (typeof value.createdAt === 'string' && value.createdAt.length <= 40 && Number.isFinite(Date.parse(value.createdAt))) safe.createdAt = value.createdAt;
    if (typeof value.expiresAt === 'string' && value.expiresAt.length <= 40 && Number.isFinite(Date.parse(value.expiresAt))) safe.expiresAt = value.expiresAt;
    if (value.status === 'failed') safe.errorCode = typeof value.errorCode === 'string' && renderFailures.has(value.errorCode)
      ? value.errorCode : 'VIDEO_STUDIO_RENDER_FAILED';
    return safe;
  }
  async plan(id: string, signal?: AbortSignal): Promise<unknown> {
    const config = this.requireSettings();
    const response = await this.response(config, '/jobs/' + this.requireId(id) + '/plan', 'GET', this.signal(signal, 30000));
    await this.accepted(response);
    return this.json(response);
  }
  async captions(id: string, signal?: AbortSignal): Promise<Buffer> {
    const config = this.requireSettings();
    const response = await this.response(config, '/jobs/' + this.requireId(id) + '/captions', 'GET', this.signal(signal, 30000));
    await this.accepted(response);
    if (!/^text\/vtt(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) { await response.body?.cancel(); throw invalidResponse(); }
    const bytes = await this.bytes(response, JSON_BYTES);
    if (!/^WEBVTT(?:\r?\n|$)/.test(bytes.toString('utf8'))) throw invalidResponse();
    return bytes;
  }
  async video(id: string, signal?: AbortSignal): Promise<Buffer> {
    const config = this.requireSettings();
    // This includes the complete body, not only receipt of HTTP headers. The
    // browser allows 180s for status + transfer, so a slow valid file can finish.
    const deadline = this.signal(signal, 120000);
    try {
      const response = await this.response(config, '/jobs/' + this.requireId(id) + '/video', 'GET', deadline);
      await this.accepted(response);
      if (!/^video\/mp4(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) { await response.body?.cancel(); throw invalidResponse(); }
      const bytes = await this.bytes(response, VIDEO_STUDIO_DOWNLOAD_BYTES, deadline);
      if (bytes.length < 24 || bytes.subarray(4, 8).toString('ascii') !== 'ftyp'
        || !['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V '].includes(bytes.subarray(8, 12).toString('ascii'))) throw invalidResponse();
      return bytes;
    } catch (error) {
      if (deadline.aborted && !signal?.aborted) throw new VideoStudioWorkerError('VIDEO_STUDIO_DOWNLOAD_TIMEOUT',
        'Tải video quá thời gian cho phép. Bấm Tải MP4 lại; không cần tạo video mới.', HttpStatus.REQUEST_TIMEOUT);
      throw error;
    }
  }
  async speech(text: string, signal?: AbortSignal): Promise<Buffer> {
    const config = this.requireSettings();
    const body = JSON.stringify({ text: text.slice(0, 2800) });
    const deadline = this.signal(signal, 25000);
    const response = await this.response(config, '/speech', 'POST', deadline, body);
    await this.accepted(response);
    if (!/^audio\/wav(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel(); throw invalidResponse();
    }
    const bytes = await this.bytes(response, 4 * 1024 * 1024, deadline);
    if (bytes.length < 44 || bytes.subarray(0, 4).toString('ascii') !== 'RIFF') throw invalidResponse();
    return bytes;
  }
  async cancel(id: string, signal?: AbortSignal): Promise<void> {
    const config = this.requireSettings();
    const response = await this.response(config, '/jobs/' + this.requireId(id), 'DELETE', this.signal(signal, 30000));
    await this.accepted(response);
    await response.body?.cancel();
  }
  async onModuleDestroy() { await this.agent.close(); }
}
