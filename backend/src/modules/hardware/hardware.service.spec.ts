import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PrismaService } from '../../database/prisma.service';
import type { RedisService } from '../../redis/redis.service';
import type { RequestUser } from '../../shared/sdk';
import type { LearningAccessService } from '../progress/learning-access.service';
import { HardwareService } from './hardware.service';
import type { HardwareCompilerTransport } from './hardware-transport';

const actor = {id: 'current-student', sessionId: 'current-family'} as RequestUser;
const source = 'void setup(){}\nvoid loop(){}';
const sourceHash = createHash('sha256').update(source).digest('hex');
const hex = ':040000000C9400005C\n:00000001FF\n';
const secret = 'fixture-compiler-key-never-an-ai-key';
const data = {board: 'arduino-uno-r3' as const, source};

function fixture(settings: Record<string, unknown> = {}) {
  const config = new ConfigService({HARDWARE_COMPILER_URL: 'https://compiler.example.test', HARDWARE_COMPILER_SECRET: secret, ...settings});
  const access = {actor: jest.fn().mockResolvedValue(actor)};
  const prisma = {$transaction: jest.fn(async callback => callback({}))};
  const redisEval = jest.fn().mockResolvedValue(1);
  const redis = {getClient: () => ({eval: redisEval})};
  const transport = {ready: jest.fn().mockResolvedValue(undefined), compile: jest.fn().mockResolvedValue({status: 200, body: {board: data.board, sourceHash, hex, diagnostics: []}})};
  const service = new HardwareService(config, prisma as unknown as PrismaService, access as unknown as LearningAccessService, redis as unknown as RedisService, transport as unknown as HardwareCompilerTransport);
  return {service, config, access, prisma, redisEval, transport};
}

describe('Account-bound physical kit compiler gateway', () => {
  it('status is metadata only, rechecks identity and exposes no secret or endpoint', async () => {
    const f = fixture();
    const value = await f.service.status(actor);
    expect(value.compiler).toEqual({configured: true, status: 'configured', verification: 'not-probed'});
    expect(f.access.actor).toHaveBeenCalledWith({}, actor, 'learning:read');
    expect(f.transport.compile).not.toHaveBeenCalled(); expect(f.transport.ready).not.toHaveBeenCalled(); expect(f.redisEval).not.toHaveBeenCalled();
    expect(JSON.stringify(value)).not.toMatch(/fixture-compiler|compiler\.example/);
  });

  it('explicit preparation warms only the configured compiler and rechecks the current owner', async () => {
    const f = fixture();
    const value = await f.service.prepare(actor);
    expect(value).toEqual({ready: true});
    expect(f.access.actor).toHaveBeenCalledTimes(2);
    expect(f.transport.ready).toHaveBeenCalledWith({baseUrl: 'https://compiler.example.test', secret, local: false}, expect.any(AbortSignal));
    expect(f.transport.compile).not.toHaveBeenCalled(); expect(f.redisEval).not.toHaveBeenCalled();
    expect(JSON.stringify(value)).not.toMatch(/fixture-compiler|compiler\.example/);
    const unconfigured = fixture({HARDWARE_COMPILER_URL: ''});
    await expect(unconfigured.service.prepare(actor)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_UNAVAILABLE', details: {setupRequired: true}});
    expect(unconfigured.transport.ready).not.toHaveBeenCalled();
    const revoked = fixture(); revoked.access.actor.mockResolvedValueOnce(actor).mockRejectedValueOnce(new UnauthorizedException());
    await expect(revoked.service.prepare(actor)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(revoked.transport.ready).toHaveBeenCalledTimes(1);
  });

  it('preparation honors cancellation, its own deadline and safe worker errors without compiling', async () => {
    const cancelled = fixture(), controller = new AbortController();
    cancelled.transport.ready.mockImplementation((_config, signal: AbortSignal) => new Promise((_resolve, reject) =>
      signal.addEventListener('abort', () => reject(new Error('private worker detail')), {once: true})));
    const request = cancelled.service.prepare(actor, controller.signal);
    await new Promise(resolve => setImmediate(resolve)); controller.abort();
    await expect(request).rejects.toMatchObject({code: 'HARDWARE_REQUEST_CANCELLED'});
    expect(cancelled.transport.compile).not.toHaveBeenCalled();
    const denied = fixture(); denied.access.actor.mockRejectedValue(new UnauthorizedException());
    await expect(denied.service.prepare(actor)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(denied.transport.ready).not.toHaveBeenCalled();
    const failure = fixture(); failure.transport.ready.mockRejectedValue(new Error(secret));
    try { await failure.service.prepare(actor); throw Error('Expected preparation failure'); }
    catch (error) {
      expect(error).toMatchObject({code: 'HARDWARE_COMPILER_UNAVAILABLE'});
      expect(JSON.stringify((error as {getResponse(): unknown}).getResponse())).not.toContain(secret);
    }
    const timed = fixture(), deadline = new AbortController();
    const spy = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    try {
      timed.transport.ready.mockImplementation(async () => { deadline.abort(); throw new Error('late'); });
      await expect(timed.service.prepare(actor)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_TIMEOUT'});
      expect(spy).toHaveBeenCalledWith(90000);
      expect(timed.transport.compile).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });

  it('missing or production-local config disables compilation without blocking status', async () => {
    for (const config of [
      {HARDWARE_COMPILER_URL: ''}, {HARDWARE_COMPILER_SECRET: ''},
      {HARDWARE_COMPILER_URL: 'http://127.0.0.1:5189', HARDWARE_COMPILER_ALLOW_LOCAL_HTTP: 'true', app: {nodeEnv: 'production'}},
    ]) {
      const f = fixture(config);
      expect((await f.service.status(actor)).compiler.configured).toBe(false);
      await expect(f.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_UNAVAILABLE'});
      expect(f.transport.compile).not.toHaveBeenCalled();
      try { await f.service.compile(actor, data); }
      catch (error) { expect((error as {getResponse(): unknown}).getResponse()).toMatchObject({error: {details: {setupRequired: true}}}); }
    }
  });

  it('returns only firmware matched to the exact source and checked Uno address range', async () => {
    const f = fixture();
    await expect(f.service.compile(actor, data)).resolves.toEqual({board: data.board, hex, diagnostics: [], sourceHash, byteLength: 4, compiled: true});
    expect(f.access.actor).toHaveBeenCalledTimes(2);
    expect(f.transport.compile.mock.calls[0].slice(0, 2)).toEqual([{baseUrl: 'https://compiler.example.test', secret, local: false}, source]);
    expect(f.redisEval).toHaveBeenLastCalledWith(expect.stringContaining("GET"), 1, 'hardware:compile:flight:current-student', expect.any(String));
    expect(f.redisEval.mock.calls[0][0]).toContain("'PX', 100000");
  });

  it('rejects inactive/revoked identities before dispatch and again before returning a completed firmware', async () => {
    const first = fixture(); first.access.actor.mockRejectedValue(new UnauthorizedException());
    await expect(first.service.compile(actor, data)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(first.transport.compile).not.toHaveBeenCalled();
    const revoked = fixture(); revoked.access.actor.mockResolvedValueOnce(actor).mockRejectedValueOnce(new UnauthorizedException());
    await expect(revoked.service.compile(actor, data)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(revoked.transport.compile).toHaveBeenCalledTimes(1);
    expect(revoked.redisEval).toHaveBeenCalledTimes(2);
  });

  it('fails closed on rate-limit storage errors, per-owner limit and in-flight work', async () => {
    const unavailable = fixture(); unavailable.redisEval.mockRejectedValue(new Error('redis credentials must not be forwarded'));
    await expect(unavailable.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_RATE_LIMIT_UNAVAILABLE'});
    for (const [result, code] of [[-1, 'HARDWARE_COMPILE_RATE_LIMIT'], [-2, 'HARDWARE_COMPILER_BUSY']] as const) {
      const f = fixture(); f.redisEval.mockResolvedValueOnce(result);
      await expect(f.service.compile(actor, data)).rejects.toMatchObject({code});
      expect(f.transport.compile).not.toHaveBeenCalled();
    }
    const invalid = fixture(); invalid.redisEval.mockResolvedValueOnce('unexpected');
    await expect(invalid.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILE_RATE_LIMIT'});
    expect(invalid.transport.compile).not.toHaveBeenCalled();
  });

  it('never returns a wrong-target, wrong-source, malformed or overflowing firmware', async () => {
    for (const body of [{board: 'arduino-uno-r4', sourceHash, hex}, {board: data.board, sourceHash: '0'.repeat(64), hex}, {board: data.board, sourceHash, hex: ':00000001FF'}, {board: data.board, sourceHash, hex: ':0100000001FF\n:00000001FF'}]) {
      const f = fixture(); f.transport.compile.mockResolvedValue({status: 200, body} as never);
      await expect(f.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_RESPONSE_INVALID'});
      expect(f.redisEval).toHaveBeenCalledTimes(2);
    }
  });

  it('keeps compile errors in a bounded hardware-specific error envelope without upstream messages/secrets', async () => {
    const f = fixture(); f.transport.compile.mockResolvedValue({status: 422, body: {message: secret, diagnostics: [{line: 4, column: 3, message: 'expected semicolon', severity: 'error'}]}} as never);
    try { await f.service.compile(actor, data); throw Error('Expected compiler failure'); }
    catch (error) {
      const value = error as {code: string; getResponse(): unknown};
      expect(value.code).toBe('HARDWARE_COMPILE_FAILED');
      expect(value.getResponse()).toMatchObject({error: {code: 'HARDWARE_COMPILE_FAILED', details: {diagnostics: [{line: 4, column: 3, message: 'expected semicolon', severity: 'error'}]}}});
      expect(JSON.stringify(value.getResponse())).not.toContain(secret);
    }
    const auth = fixture(); auth.transport.compile.mockResolvedValue({status: 401, body: {message: secret}} as never);
    await expect(auth.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_AUTH_FAILED'});
  });

  it('returns useful safe diagnostics for unsupported libraries and refuses empty upstream diagnoses', async () => {
    const unsupported = fixture();
    unsupported.transport.compile.mockResolvedValue({status: 400, body: {code: 'HARDWARE_LIBRARY_UNSUPPORTED', message: secret}} as never);
    try { await unsupported.service.compile(actor, data); throw Error('Expected unsupported library'); }
    catch (error) {
      const value = error as {code: string; getResponse(): unknown};
      expect(value.code).toBe('HARDWARE_COMPILE_FAILED');
      expect(value.getResponse()).toMatchObject({error: {details: {category: 'unsupported-library', diagnostics: [{severity: 'error', message: expect.any(String)}]}}});
      expect(JSON.stringify(value.getResponse())).not.toContain(secret);
    }
    const empty = fixture();
    empty.transport.compile.mockResolvedValue({status: 422, body: {code: 'HARDWARE_COMPILE_FAILED', message: secret, diagnostics: []}} as never);
    await expect(empty.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_RESPONSE_INVALID'});
    const redacted = fixture();
    redacted.transport.compile.mockResolvedValue({status: 422, body: {code: 'HARDWARE_COMPILE_FAILED', diagnostics: [{severity: 'error', message: `worker credential ${secret}`} ]}} as never);
    try { await redacted.service.compile(actor, data); throw Error('Expected compile error'); }
    catch (error) {
      const body = (error as {getResponse(): unknown}).getResponse();
      expect(JSON.stringify(body)).not.toContain(secret);
      expect(body).toMatchObject({error: {details: {diagnostics: [{severity: 'error', message: 'worker credential [redacted]'}]}}});
    }
  });

  it('keeps known internal worker failures separate from busy or HTML startup responses', async () => {
    const internal = fixture();
    internal.transport.compile.mockResolvedValue({status: 503, body: {code: 'HARDWARE_COMPILER_FAILED', stage: 'ld', message: secret, diagnostics: []}} as never);
    try { await internal.service.compile(actor, data); throw Error('Expected internal worker failure'); }
    catch (error) {
      const value = error as {code: string; getStatus(): number; getResponse(): unknown};
      expect(value.code).toBe('HARDWARE_COMPILER_RESPONSE_INVALID'); expect(value.getStatus()).toBe(502);
      expect(value.getResponse()).toMatchObject({error: {details: {category: 'internal-compiler', stage: 'ld', diagnostics: [{severity: 'error', message: expect.any(String)}]}}});
      expect(JSON.stringify(value.getResponse())).not.toContain(secret);
    }
    for (const body of ['<html>starting</html>', {code: 'HARDWARE_COMPILER_BUSY', message: secret}, {}]) {
      const busy = fixture(); busy.transport.compile.mockResolvedValue({status: 503, body} as never);
      await expect(busy.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_BUSY'});
    }
  });

  it('cancels a request without leaving its owner lease and distinguishes timeouts', async () => {
    const cancelled = fixture(), controller = new AbortController();
    cancelled.transport.compile.mockImplementation((_config, _source, signal: AbortSignal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true})));
    const request = cancelled.service.compile(actor, data, controller.signal);
    await new Promise(resolve => setImmediate(resolve)); controller.abort();
    await expect(request).rejects.toMatchObject({code: 'HARDWARE_REQUEST_CANCELLED'});
    expect(cancelled.redisEval).toHaveBeenCalledTimes(2);
    const timed = fixture(), deadline = new AbortController();
    const spy = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
    try {
      timed.transport.compile.mockImplementation(async () => { deadline.abort(); throw new Error('late'); });
      await expect(timed.service.compile(actor, data)).rejects.toMatchObject({code: 'HARDWARE_COMPILER_TIMEOUT'});
    } finally { spy.mockRestore(); }
  });
});
