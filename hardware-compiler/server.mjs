import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { BOARD, COMPILER, CompileError, SOURCE_LIMIT, UnoCompiler } from './compile.mjs';

function authorized(header, secret) {
  const expected = Buffer.from('Bearer ' + secret), supplied = Buffer.from(typeof header === 'string' ? header : '');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function createCompilerServer({ secret, compiler = new UnoCompiler() } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) throw Error('HARDWARE_COMPILER_SECRET must contain at least 32 characters');
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, value) => { if (!res.destroyed) { res.writeHead(status); res.end(JSON.stringify(value)); } };
    if (req.method === 'GET' && req.url === '/health') {
      const ready = await compiler.ready(); return send(ready ? 200 : 503, { status: ready ? 'ok' : 'unavailable', board: BOARD, compiler: COMPILER, sandbox: 'webassembly-memfs', sourceLimitBytes: SOURCE_LIMIT });
    }
    if (req.method !== 'POST' || req.url !== '/compile') return send(404, { code: 'NOT_FOUND', message: 'Không có đường dẫn này.' });
    if (!authorized(req.headers.authorization, secret)) return send(401, { code: 'HARDWARE_COMPILER_AUTH', message: 'Máy chủ biên dịch yêu cầu xác thực.' });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return send(415, { code: 'HARDWARE_SOURCE_INVALID', message: 'Cần gửi mã bằng JSON.' });
    if (Number(req.headers['content-length'] || 0) > 65536) { req.resume(); return send(413, { code: 'HARDWARE_SOURCE_TOO_LARGE', message: 'Yêu cầu quá lớn.' }); }
    const controller = new AbortController();
    req.once('aborted', () => controller.abort());
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    const chunks = []; let bytes = 0;
    try {
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 65536) throw new CompileError('HARDWARE_SOURCE_TOO_LARGE', 'Yêu cầu quá lớn.', 413);
        chunks.push(chunk);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new CompileError('HARDWARE_SOURCE_INVALID', 'JSON không hợp lệ.', 400); }
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['source', 'board'].includes(key)))
        throw new CompileError('HARDWARE_SOURCE_INVALID', 'Yêu cầu biên dịch không hợp lệ.', 400);
      const result = await compiler.compile(input, { signal: controller.signal }); return send(200, result);
    } catch (error) {
      if (controller.signal.aborted) return;
      const safe = error instanceof CompileError ? error : new CompileError('HARDWARE_COMPILER_FAILED', 'Biên dịch chưa thành công.', 503);
      send(safe.status, { code: safe.code, message: safe.message, diagnostics: safe.diagnostics,
        ...(['cc1plus', 'as', 'ld', 'objcopy'].includes(safe.stage) ? {stage: safe.stage} : {}) });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const compiler = new UnoCompiler(); await compiler.cleanup();
  const server = createCompilerServer({ secret: process.env.HARDWARE_COMPILER_SECRET, compiler });
  if (!await compiler.ready()) throw Error('HARDWARE_COMPILER_UNAVAILABLE: bundled WebAssembly toolchain failed verification');
  // Start HTTP only after an actual isolated compilation succeeds on this host.
  await compiler.compile({board: BOARD, source: 'void setup(){pinMode(13,OUTPUT);}\nvoid loop(){digitalWrite(13,HIGH);}\n'});
  server.requestTimeout = 30000; server.headersTimeout = 10000; server.keepAliveTimeout = 5000;
  server.listen(Number(process.env.PORT || 8080), '0.0.0.0');
}
