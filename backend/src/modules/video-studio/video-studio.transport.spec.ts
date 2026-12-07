import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import { VideoStudioTransport, VIDEO_STUDIO_DOWNLOAD_BYTES } from './video-studio.transport';

describe('Private fixed video render worker transport', () => {
  let server: Server, base: string, mode = 'ok', healthMode = 'ok', healthCount = 0, forwarded = 0;
  const id = '7dc0fd6b-d0a7-4536-a44b-56d2ad5c6416';
  const secret = 'fixture-video-worker-secret-not-a-production-key';
  const privateText = 'private-upstream-detail-must-not-leave';
  const received: Array<{ method: string; path: string; authorization?: string; body?: unknown }> = [];
  const config = new ConfigService({ NODE_ENV: 'test', VIDEO_STUDIO_ALLOW_LOCAL_HTTP: true });
  const transport = new VideoStudioTransport(config);
  const plan = { version: 1, topicId: 'arduino-led', title: 'Private student lesson' };
  const mp4 = Buffer.alloc(32); mp4.write('ftyp', 4); mp4.write('isom', 8);
  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('Connection', 'close');
      if (request.url === '/forwarded') { forwarded++; response.end(privateText); return; }
      const chunks: Buffer[] = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        received.push({ method: request.method || '', path: request.url || '',
          authorization: request.headers.authorization, ...(raw ? { body: JSON.parse(raw) } : {}) });
        response.setHeader('Content-Type', 'application/json');
        if (request.url === '/health') {
          healthCount++;
          if (healthMode === 'hold') return;
          if (healthMode === 'sleep-once' && healthCount === 1) { response.writeHead(503, { 'Content-Type': 'text/html' }); response.end(privateText); return; }
          response.end(JSON.stringify({ status: 'ok', service: healthMode === 'wrong' ? 'different-service' : 'strobot-video-studio', version: 1 })); return;
        }
        if (mode === 'redirect') { response.writeHead(307, { Location: base + '/forwarded' }); response.end(); return; }
        if (mode === 'html') { response.writeHead(503, { 'Content-Type': 'text/html' }); response.end(privateText); return; }
        if (mode === 'auth') { response.writeHead(401); response.end(JSON.stringify({ message: privateText })); return; }
        if (mode === 'expired') { response.writeHead(410); response.end(JSON.stringify({ message: privateText })); return; }
        if (mode === 'length') { response.setHeader('Content-Length', String(VIDEO_STUDIO_DOWNLOAD_BYTES + 1)); response.end(); return; }
        if (request.method === 'DELETE') { response.writeHead(204); response.end(); return; }
        if (request.url?.endsWith('/video')) {
          response.setHeader('Content-Type', mode === 'bad-mime' ? 'text/html' : 'video/mp4');
          response.end(mode === 'bad-media' ? Buffer.alloc(32) : mp4); return;
        }
        if (request.url?.endsWith('/captions')) {
          response.setHeader('Content-Type', mode === 'bad-vtt-mime' ? 'text/html' : 'text/vtt; charset=utf-8');
          response.end(mode === 'bad-vtt' ? privateText : 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nLED\n'); return;
        }
        if (request.url?.endsWith('/plan')) { response.end(JSON.stringify(plan)); return; }
        if (mode === 'oversized') { response.end(JSON.stringify({ text: 'x'.repeat(70000) })); return; }
        if (mode === 'invalid-json') { response.end('{'); return; }
        if (request.method === 'POST') {
          response.writeHead(202); response.end(JSON.stringify({ id: mode === 'bad-id' ? '../private' : id, status: 'queued', secret })); return;
        }
        response.end(JSON.stringify({ id: mode === 'other-id' ? 'different' : id,
          status: mode === 'unknown-state' ? privateText : mode === 'render-failed' || mode === 'unknown-error' ? 'failed' : 'ready',
          progress: mode === 'bad-progress' ? 101 : 100, durationSeconds: 42, byteLength: mp4.length,
          sha256: 'a'.repeat(64), errorCode: mode === 'render-failed' ? 'VIDEO_STUDIO_NARRATION_TOO_LONG' : privateText,
          secret, unsafeUrl: base, source: privateText }));
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    config.set('VIDEO_STUDIO_WORKER_URL', base); config.set('VIDEO_STUDIO_WORKER_SECRET', secret);
  });
  afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await transport.onModuleDestroy(); });
  beforeEach(() => { mode = 'ok'; healthMode = 'ok'; healthCount = 0; forwarded = 0; received.length = 0; });

  it('treats an optional unconfigured worker as unavailable without breaking construction', async () => {
    const absent = new VideoStudioTransport(new ConfigService());
    expect(absent.configured()).toBe(false);
    await expect(absent.submit(plan)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_NOT_CONFIGURED' });
    expect(received).toEqual([]); await absent.onModuleDestroy();
  });
  it('uses source-free health and sends one plan to the authenticated fixed jobs endpoint', async () => {
    expect(transport.configured()).toBe(true);
    await expect(transport.submit(plan)).resolves.toEqual({ id, status: 'queued' });
    expect(received).toEqual([
      { method: 'GET', path: '/health', authorization: undefined },
      { method: 'POST', path: '/jobs', authorization: 'Bearer ' + secret, body: { plan } },
    ]);
  });
  it('wakes a sleeping service only with free metadata GETs before the single job POST', async () => {
    healthMode = 'sleep-once';
    await transport.submit(plan, AbortSignal.timeout(5000));
    expect(received.filter(item => item.method === 'POST')).toHaveLength(1);
    expect(received.filter(item => item.path === '/health')).toHaveLength(2);
    expect(received.filter(item => item.path === '/health').every(item => item.authorization === undefined && item.body === undefined)).toBe(true);
  });
  it('never sends a private lesson to the wrong service or after readiness cancellation', async () => {
    healthMode = 'wrong';
    await expect(transport.submit(plan)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_RESPONSE_INVALID' });
    healthMode = 'hold';
    await expect(transport.submit(plan, AbortSignal.timeout(60))).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_REQUEST_CANCELLED' });
    expect(received.every(item => item.method === 'GET' && item.path === '/health')).toBe(true);
  });
  it.each(['redirect', 'html', 'auth', 'invalid-json', 'oversized', 'bad-id'])('rejects %s submit responses without replaying the job or exposing upstream content', async value => {
    mode = value;
    try { await transport.submit(plan); throw Error('expected failure'); }
    catch (error) {
      expect(String(error)).not.toContain(privateText); expect(String(error)).not.toContain(secret); expect(String(error)).not.toContain(base);
      expect(error).toHaveProperty('workerCode');
    }
    expect(received.filter(item => item.method === 'POST')).toHaveLength(1); expect(forwarded).toBe(0);
  });
  it('only returns stable bounded status fields, including known render failures', async () => {
    const result = await transport.status(id);
    expect(result).toEqual({ id, status: 'ready', progress: 100, durationSeconds: 42, byteLength: mp4.length, sha256: 'a'.repeat(64) });
    expect(received[0].authorization).toBe('Bearer ' + secret);
    mode = 'render-failed';
    await expect(transport.status(id)).resolves.toMatchObject({ status: 'failed', errorCode: 'VIDEO_STUDIO_NARRATION_TOO_LONG' });
    mode = 'unknown-error';
    await expect(transport.status(id)).resolves.toMatchObject({ status: 'failed', errorCode: 'VIDEO_STUDIO_RENDER_FAILED' });
  });
  it.each(['other-id', 'unknown-state', 'bad-progress', 'oversized'])('rejects %s status metadata', async value => {
    mode = value; await expect(transport.status(id)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_RESPONSE_INVALID' });
  });
  it('returns only validated MP4 bytes and supports actual captions and render-adjusted plan', async () => {
    await expect(transport.video(id)).resolves.toEqual(mp4);
    await expect(transport.captions(id)).resolves.toEqual(Buffer.from('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nLED\n'));
    await expect(transport.plan(id)).resolves.toEqual(plan);
  });
  it.each(['length', 'bad-mime', 'bad-media'])('rejects %s video downloads', async value => {
    mode = value; await expect(transport.video(id)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_RESPONSE_INVALID' });
  });
  it('rejects a truncated MP4 even when its header looks valid', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(mp4, {
      headers: { 'content-type': 'video/mp4', 'content-length': String(mp4.length + 10) },
    }));
    try { await expect(transport.video(id)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_RESPONSE_INVALID' }); }
    finally { fetch.mockRestore(); }
  });
  it.each(['caller', 'deadline'])('settles a stalled partial MP4 on %s cancellation and cancels its reader', async reason => {
    let cancelled = 0;
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(new ReadableStream({
      start(controller) { controller.enqueue(mp4.subarray(0, 16)); }, cancel() { cancelled++; },
    }), { headers: { 'content-type': 'video/mp4', 'content-length': String(mp4.length) } }));
    const deadline = reason === 'deadline'
      ? jest.spyOn(transport as unknown as { signal: () => AbortSignal }, 'signal').mockReturnValue(AbortSignal.timeout(40)) : null;
    try {
      await expect(transport.video(id, reason === 'caller' ? AbortSignal.timeout(40) : undefined)).rejects.toMatchObject({
        workerCode: reason === 'caller' ? 'VIDEO_STUDIO_REQUEST_CANCELLED' : 'VIDEO_STUDIO_DOWNLOAD_TIMEOUT',
      });
      expect(cancelled).toBe(1);
    } finally { deadline?.mockRestore(); fetch.mockRestore(); }
  });
  it.each(['bad-vtt', 'bad-vtt-mime'])('rejects %s captions', async value => {
    mode = value; await expect(transport.captions(id)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_RESPONSE_INVALID' });
  });
  it('classifies expired artifacts and cancels exactly the selected job', async () => {
    mode = 'expired';
    await expect(transport.status(id)).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_JOB_EXPIRED' });
    mode = 'ok'; await transport.cancel(id);
    expect(received.at(-1)).toEqual({ method: 'DELETE', path: '/jobs/' + id, authorization: 'Bearer ' + secret });
  });
  it('rejects oversized input and path traversal before any network request', async () => {
    await expect(transport.submit({ text: 'x'.repeat(70000) })).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_REQUEST_INVALID' });
    await expect(transport.status('../secret')).rejects.toMatchObject({ workerCode: 'VIDEO_STUDIO_REQUEST_INVALID' });
    expect(received).toEqual([]);
  });
  it.each([
    { app: { nodeEnv: 'production' }, VIDEO_STUDIO_ALLOW_LOCAL_HTTP: true, VIDEO_STUDIO_WORKER_URL: 'http://127.0.0.1:9999' },
    { VIDEO_STUDIO_ALLOW_LOCAL_HTTP: false, VIDEO_STUDIO_WORKER_URL: 'http://127.0.0.1:9999' },
    { VIDEO_STUDIO_WORKER_URL: 'https://169.254.169.254' },
    { VIDEO_STUDIO_WORKER_URL: 'https://user:pass@example.test' },
    { VIDEO_STUDIO_WORKER_URL: 'https://example.test/../private?token=private' },
  ])('does not configure private, insecure or credential-bearing worker URLs: %j', async value => {
    const denied = new VideoStudioTransport(new ConfigService({ VIDEO_STUDIO_WORKER_SECRET: secret, ...value }));
    expect(denied.configured()).toBe(false); await denied.onModuleDestroy();
  });
});
