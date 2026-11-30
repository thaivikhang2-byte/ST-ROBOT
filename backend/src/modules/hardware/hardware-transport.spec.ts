import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HardwareCompilerTransport, hardwareCompilerConfig } from './hardware-transport';

describe('Fixed compiler HTTP transport boundaries', () => {
  let server: Server, base: string;
  let mode = 'ok', redirected = 0;
  const received: {url: string; auth?: string; body: unknown}[] = [];
  const transport = new HardwareCompilerTransport();
  const secret = 'fixture-compiler-key-only-for-loopback';
  beforeAll(async () => {
    server = createServer((request, response) => {
      response.setHeader('Connection', 'close');
      if (request.url === '/redirected') { redirected++; response.end('{}'); return; }
      const chunks: Buffer[] = [];
      request.on('data', value => chunks.push(value));
      request.on('end', () => {
        received.push({url: request.url || '', auth: request.headers.authorization, body: JSON.parse(Buffer.concat(chunks).toString())});
        response.setHeader('Content-Type', mode === 'html' ? 'text/html' : 'application/json');
        if (mode === 'redirect') { response.writeHead(307, {Location: base + '/redirected'}); response.end('{}'); }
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
  beforeEach(() => { mode = 'ok'; received.length = 0; redirected = 0; });

  it('sends only the fixed board/source and worker credential', async () => {
    const result = await transport.compile(hardwareCompilerConfig(base, secret, true)!, 'private student source', AbortSignal.timeout(1000));
    expect(result).toEqual({status: 200, body: {board: 'arduino-uno-r3'}});
    expect(received).toEqual([{url: '/compile', auth: 'Bearer ' + secret, body: {board: 'arduino-uno-r3', source: 'private student source'}}]);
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
