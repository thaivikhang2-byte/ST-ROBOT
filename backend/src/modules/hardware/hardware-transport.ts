import { HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Agent } from 'undici';
import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { publicProviderAddress } from '../ai-gateway/secure-provider-fetch';
import { HARDWARE_RESPONSE_BYTES } from './hardware.policy';
import { HardwareException } from './hardware.errors';

export interface HardwareCompilerConfig { baseUrl: string; secret: string; local: boolean }
const loopbacks = new Set(['localhost', '127.0.0.1', '::1']);

export function hardwareCompilerConfig(raw: unknown, secret: unknown, localAllowed = false): HardwareCompilerConfig | null {
  if (typeof raw !== 'string' || !raw || raw.length > 2048 || typeof secret !== 'string' || secret.length < 32 || secret.length > 256 || /[\r\n]/.test(secret)) return null;
  try {
    const url = new URL(raw), hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const local = localAllowed && url.protocol === 'http:' && loopbacks.has(hostname);
    if (url.username || url.password || url.search || url.hash || /\.{2}|%2e|%2f|%5c/i.test(url.pathname)
      || (!local && (url.protocol !== 'https:' || !!isIP(hostname) || loopbacks.has(hostname) || !!url.port && url.port !== '443'))) return null;
    return {baseUrl: url.href.replace(/\/$/, ''), secret, local};
  } catch { return null; }
}

@Injectable()
export class HardwareCompilerTransport implements OnModuleDestroy {
  private readonly agent = new Agent({
    connections: 2, headersTimeout: 90000, bodyTimeout: 25000,
    connect: { lookup(hostname, options, callback) {
      lookup(hostname, {all: true, verbatim: true}, (error, addresses) => {
        if (error) return callback(error, [], undefined);
        if (!addresses.length || addresses.some(row => !publicProviderAddress(row.address))) return callback(new Error('Compiler address denied'), [], undefined);
        if (options.all) callback(null, addresses, undefined);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    }},
  });

  private async request(config: HardwareCompilerConfig, route: '/health' | '/compile', signal: AbortSignal, source?: string): Promise<{status: number; body: unknown}> {
    const approved = hardwareCompilerConfig(config.baseUrl, config.secret, config.local);
    if (!approved || approved.local !== config.local) throw new HardwareException('HARDWARE_COMPILER_UNAVAILABLE', 'Địa chỉ bộ biên dịch chưa được cấu hình hợp lệ.', HttpStatus.SERVICE_UNAVAILABLE);
    const response = await fetch(config.baseUrl + route, {
      method: route === '/health' ? 'GET' : 'POST', redirect: 'manual', signal,
      ...(route === '/health' ? {headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'}} : {}),
      ...(route === '/compile' ? {
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + config.secret},
        body: JSON.stringify({board: 'arduino-uno-r3', source}),
      } : {}),
      ...(!config.local ? {dispatcher: this.agent} : {}),
    } as RequestInit);
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Bộ biên dịch trả về chuyển hướng không được phép.', HttpStatus.BAD_GATEWAY);
    }
    // Render may return an HTML starting/busy page. Preserve its status without
    // parsing or forwarding that page, and never retry a compilation POST.
    if ([401, 403].includes(response.status) || [429, 502, 503, 504].includes(response.status)
      && !/application\/json/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      return {status: response.status, body: {}};
    }
    const maximum = route === '/health' ? 4096 : HARDWARE_RESPONSE_BYTES;
    const length = response.headers.get('content-length');
    if (length && (!/^\d+$/.test(length) || Number(length) > maximum)) {
      await response.body?.cancel();
      throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Phản hồi biên dịch vượt giới hạn cho phép.', HttpStatus.BAD_GATEWAY);
    }
    if (!response.body || !/application\/json/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Bộ biên dịch chưa trả về kết quả đúng định dạng.', HttpStatus.BAD_GATEWAY);
    }
    const reader = response.body.getReader();
    let bytes = 0; const chunks: Uint8Array[] = [];
    try {
      while (true) {
        const part = await reader.read(); if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > maximum) {
          await reader.cancel();
          throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Phản hồi biên dịch vượt giới hạn cho phép.', HttpStatus.BAD_GATEWAY);
        }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    try { return {status: response.status, body: JSON.parse(Buffer.concat(chunks).toString('utf8'))}; }
    catch { throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Bộ biên dịch chưa trả về kết quả đúng định dạng.', HttpStatus.BAD_GATEWAY); }
  }
  async ready(config: HardwareCompilerConfig, signal: AbortSignal): Promise<void> {
    // A user-requested preparation may wake a sleeping Free worker. Readiness
    // probes contain neither source nor credentials. There are no idle pings.
    const warming = AbortSignal.any([signal, AbortSignal.timeout(85000)]);
    try {
      while (true) {
        warming.throwIfAborted();
        const response = await this.request(config, '/health', warming);
        const body = response.body as {status?: unknown; board?: unknown} | null;
        if (response.status === 200 && body?.status === 'ok' && body.board === 'arduino-uno-r3') break;
        if (response.status === 401 || response.status === 403)
          throw new HardwareException('HARDWARE_COMPILER_AUTH_FAILED', 'Dịch vụ biên dịch chưa cho phép kết nối. Quản trị viên cần kiểm tra cấu hình máy chủ.', HttpStatus.SERVICE_UNAVAILABLE);
        if (![429, 502, 503, 504].includes(response.status))
          throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Địa chỉ đã cấu hình chưa trả về dịch vụ biên dịch Arduino Uno. Quản trị viên cần kiểm tra lại máy chủ.', HttpStatus.BAD_GATEWAY);
        await new Promise<void>((resolve, reject) => {
          const stop = () => { clearTimeout(timer); warming.removeEventListener('abort', stop); reject(warming.reason); };
          const timer = setTimeout(() => { warming.removeEventListener('abort', stop); resolve(); }, 1500);
          warming.addEventListener('abort', stop, {once: true});
          if (warming.aborted) stop();
        });
      }
    } catch (error) {
      if (warming.aborted && !signal.aborted)
        throw new HardwareException('HARDWARE_COMPILER_TIMEOUT', 'Máy chủ biên dịch chưa khởi động xong trong thời gian chờ. Mã vẫn được giữ; hãy thử lại sau.', HttpStatus.GATEWAY_TIMEOUT);
      throw error;
    }
    signal.throwIfAborted();
  }
  async compile(config: HardwareCompilerConfig, source: string, signal: AbortSignal): Promise<{status: number; body: unknown}> {
    await this.ready(config, signal);
    return this.request(config, '/compile', signal, source);
  }
  async onModuleDestroy() { await this.agent.close(); }
}
