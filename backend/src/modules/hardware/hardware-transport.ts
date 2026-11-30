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
    connections: 2, headersTimeout: 25000, bodyTimeout: 25000,
    connect: { lookup(hostname, options, callback) {
      lookup(hostname, {all: true, verbatim: true}, (error, addresses) => {
        if (error) return callback(error, [], undefined);
        if (!addresses.length || addresses.some(row => !publicProviderAddress(row.address))) return callback(new Error('Compiler address denied'), [], undefined);
        if (options.all) callback(null, addresses, undefined);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    }},
  });

  async compile(config: HardwareCompilerConfig, source: string, signal: AbortSignal): Promise<{status: number; body: unknown}> {
    const approved = hardwareCompilerConfig(config.baseUrl, config.secret, config.local);
    if (!approved || approved.local !== config.local) throw new HardwareException('HARDWARE_COMPILER_UNAVAILABLE', 'Địa chỉ bộ biên dịch chưa được cấu hình hợp lệ.', HttpStatus.SERVICE_UNAVAILABLE);
    const response = await fetch(config.baseUrl + '/compile', {
      method: 'POST', redirect: 'manual', signal,
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + config.secret},
      body: JSON.stringify({board: 'arduino-uno-r3', source}),
      ...(!config.local ? {dispatcher: this.agent} : {}),
    } as RequestInit);
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Bộ biên dịch trả về chuyển hướng không được phép.', HttpStatus.BAD_GATEWAY);
    }
    const length = response.headers.get('content-length');
    if (length && (!/^\d+$/.test(length) || Number(length) > HARDWARE_RESPONSE_BYTES)) {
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
        if (bytes > HARDWARE_RESPONSE_BYTES) {
          await reader.cancel();
          throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Phản hồi biên dịch vượt giới hạn cho phép.', HttpStatus.BAD_GATEWAY);
        }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    try { return {status: response.status, body: JSON.parse(Buffer.concat(chunks).toString('utf8'))}; }
    catch { throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Bộ biên dịch chưa trả về kết quả đúng định dạng.', HttpStatus.BAD_GATEWAY); }
  }
  async onModuleDestroy() { await this.agent.close(); }
}
