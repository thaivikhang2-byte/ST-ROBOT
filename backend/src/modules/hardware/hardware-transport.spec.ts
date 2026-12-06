import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HardwareCompilerTransport, hardwareCompilerConfig } from './hardware-transport';

describe('Fixed compiler HTTP transport boundaries', () => {
  let server: Server, base: string;
  let mode = 'ok', healthMode = 'ok', redirected = 0, healthRequests = 0;
  const received: {url: string; auth?: string; body: unknown}[] = [];
  const transport = new HardwareCompilerTransport();
  const secret = 'fixture-compiler-key-only-for-loopback';
  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('Connection', 'close');
      if (request.url === '/redirected') { redirected++; response.end('{}'); return; }
      if (request.url === '/health') {
        healthRequests++;
        received.push({url: '/health', auth: request.headers.authorization, body: undefined});
        if (healthMode === 'hold') return;
        if (healthMode === 'sleep-once' && healthRequests === 1) {
          response.writeHead(503, {'Content-Type': 'text/html'}); response.end('<html>starting</html>'); return;
        }
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({status: 'ok', board: healthMode === 'wrong-board' ? 'not-a-compiler' : 'arduino-uno-r3'})); return;
      }
      const chunks: Buffer[] = [];
      request.on('data', value => chunks.push(value));
      request.on('end', () => {
        received.push({url: request.url || '', auth: request.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString())});
        response.setHeader('Content-Type', mode === 'html' ? 'text/html' : 'application/json');
        if (mode === 'internal-json') { response.writeHead(503); response.end(JSON.stringify({code: 'HARDWARE_COMPILER_FAILED', diagnostics: [{severity: 'error', message: 'stage interrupted'}]})); }
        else if (mode === 'internal-oversized') { response.writeHead(503); response.end(JSON.stringify({code: 'HARDWARE_COMPILER_FAILED', message: 'x'.repeat(262144)})); }
        else if (mode === 'auth-html') { response.writeHead(401, {'Content-Type': 'text/html'}); response.end('PRIVATE UPSTREAM PAGE'); }
        else if (mode === 'busy-html') { response.writeHead(503, {'Content-Type': 'text/html'}); response.end('PRIVATE UPSTREAM PAGE'); }
        else if (mode === 'redirect') { response.writeHead(307, {Location: base + '/redirected'}); response.end('{}'); }
        else if (mode === 'oversized-length') { response.setHeader('Content-Length', '262145'); response.end('{}'); }
        else if (mode === 'oversized-stream') response.end(JSON.stringify({value: 'x'.repeat(262144)}));
        else if (mode === 'invalid-json') response.end('{');
        else response.end(JSON.stringify({board: 'arduino-uno-r3'}));
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  });
  afterAll(async () => { server?.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await transport.onModuleDestroy(); });
  beforeEach(() => { mode = 'ok'; healthMode = 'ok'; received.length = 0; redirected = 0; healthRequests = 0; });

  it('sends only the fixed board/source and worker credential', async () => {
    const result = await transport.compile(hardwareCompilerConfig(base, secret, true)!, 'private student source', AbortSignal.timeout(1000));
    expect(result).toEqual({status: 200, body: {board: 'arduino-uno-r3'}});
    expect(received).toEqual([{url: '/health', auth: undefined, body: undefined},
      {url: '/compile', auth: 'Bearer ' + secret, body: {board: 'arduino-uno-r3', source: 'private student source'}}]);
  });
  it('separately prepares a sleeping service without sending learner source or the worker credential', async () => {
    await transport.ready(hardwareCompilerConfig(base, secret, true)!, AbortSignal.timeout(1000));
    expect(received).toEqual([{url: '/health', auth: undefined, body: undefined}]);
  });
  it('preserves bounded JSON worker failures for truthful gateway diagnosis', async () => {
    mode = 'internal-json';
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'source', AbortSignal.timeout(1000)))
      .resolves.toEqual({status: 503, body: {code: 'HARDWARE_COMPILER_FAILED', diagnostics: [{severity: 'error', message: 'stage interrupted'}]}});
    mode = 'internal-oversized';
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'source', AbortSignal.timeout(1000)))
      .rejects.toMatchObject({code: 'HARDWARE_COMPILER_RESPONSE_INVALID'});
  });
  it('waits for a sleeping worker using source-free health requests and sends the compile POST once', async () => {
    healthMode = 'sleep-once';
    await transport.compile(hardwareCompilerConfig(base, secret, true)!, 'private source', AbortSignal.timeout(5000));
    expect(healthRequests).toBe(2);
    expect(received.filter(item => item.url === '/compile')).toHaveLength(1);
    expect(received.filter(item => item.url === '/health').every(item => item.auth === undefined && item.body === undefined)).toBe(true);
  });
  it('never sends source to a service with an incompatible health response', async () => {
    healthMode = 'wrong-board';
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'private source', AbortSignal.timeout(1000)))
      .rejects.toMatchObject({code: 'HARDWARE_COMPILER_RESPONSE_INVALID'});
    expect(received.every(item => item.url === '/health')).toBe(true);
  });
  it('cancels readiness without sending a compilation request', async () => {
    healthMode = 'hold';
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'private source', AbortSignal.timeout(100)))
      .rejects.toBeDefined();
    expect(received.every(item => item.url === '/health')).toBe(true);
  });
  it.each([['auth-html', 401], ['busy-html', 503]])('keeps %s status without parsing or returning the upstream HTML', async (value, status) => {
    mode = String(value);
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'source', AbortSignal.timeout(1000)))
      .resolves.toEqual({status, body: {}});
    expect(received.filter(item => item.url === '/compile')).toHaveLength(1);
  });
  it('forbids redirects and never follows them with a worker credential', async () => {
    mode = 'redirect';
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'source', AbortSignal.timeout(1000))).rejects.toMatchObject({code: 'HARDWARE_COMPILER_RESPONSE_INVALID'});
    expect(redirected).toBe(0);
  });
  it.each(['html', 'oversized-length', 'oversized-stream', 'invalid-json'])('rejects %s responses without forwarding their body', async value => {
    mode = value;
    await expect(transport.compile(hardwareCompilerConfig(base, secret, true)!, 'source', AbortSignal.timeout(1000))).rejects.toMatchObject({code: 'HARDWARE_COMPILER_RESPONSE_INVALID'});
  });
  it('rejects an unapproved config before any dispatch', async () => {
    await expect(transport.compile({baseUrl: 'http://169.254.169.254', secret, local: true}, 'source', AbortSignal.timeout(1000))).rejects.toMatchObject({code: 'HARDWARE_COMPILER_UNAVAILABLE'});
    expect(received).toHaveLength(0);
  });
});
