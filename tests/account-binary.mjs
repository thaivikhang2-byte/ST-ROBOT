import assert from 'node:assert/strict';
import { AccountService } from '../frontend/src/services/AccountService.js';

const baseUrl = 'https://account.fixture.test/api';
const path = '/v1/video-studio/jobs/123e4567-e89b-42d3-a456-426614174000/video';
const owner = { id: 'owner-a', email: 'owner-a@fixture.test' };
const bytes = new Uint8Array(40); bytes.set([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109], 0);
const mp4 = (options = {}) => new Response(bytes, { headers: { 'content-type': 'video/mp4', ...options.headers } });
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
const json = data => new Response(JSON.stringify({ success: true, data }), { headers: { 'content-type': 'application/json' } });
function fixture(fetchImpl) {
    const service = new AccountService({ baseUrl, fetchImpl, warmup: false, storage: undefined, logoutChannelFactory: () => null });
    service._user = { ...owner }; service._accessToken = 'fixture-access-a'; service._refreshToken = 'fixture-refresh-a';
    return service;
}
{
    const calls = [], service = fixture(async (url, options) => { calls.push({ url, options }); return mp4(); });
    const result = await service.requestBlob(path);
    assert(result instanceof Blob);
    assert.equal(result.type, 'video/mp4'); assert.deepEqual(new Uint8Array(await result.arrayBuffer()), bytes);
    assert.equal(calls.length, 1); assert.equal(calls[0].url, baseUrl + path);
    assert.deepEqual(calls[0].options.headers, { Accept: 'video/mp4', Authorization: 'Bearer fixture-access-a' });
    assert.equal(calls[0].options.method, 'GET'); assert.equal(calls[0].options.credentials, 'omit');
    assert.equal(calls[0].options.redirect, 'error'); assert.equal(calls[0].options.cache, 'no-store');
    for (const invalid of ['https://other.test/steal', '/v1/%2e%2e/private', '/v1/x%2fy'])
        await assert.rejects(service.requestBlob(invalid));
    assert.equal(calls.length, 1, 'Invalid paths never receive a bearer token');
}
for (const scenario of ['declared-overflow', 'stream-overflow', 'wrong-type', 'wrong-signature', 'short', 'bad-length']) {
    let cancelled = 0;
    const service = fixture(async () => {
        if (scenario === 'wrong-type') return new Response('private server message', { headers: { 'content-type': 'text/html' } });
        if (scenario === 'wrong-signature') return new Response(new Uint8Array(40), { headers: { 'content-type': 'video/mp4' } });
        const stream = new ReadableStream({ start(controller) {
            if (scenario !== 'declared-overflow') {
                controller.enqueue(bytes);
                if (scenario === 'stream-overflow') controller.enqueue(bytes);
                else controller.close();
            }
        }, cancel() { cancelled++; } });
        return new Response(stream, { headers: { 'content-type': 'video/mp4',
            ...(scenario === 'declared-overflow' ? { 'content-length': '100000' }
                : scenario === 'short' ? { 'content-length': '50' } : scenario === 'bad-length' ? { 'content-length': 'Infinity' } : {}) } });
    });
    await assert.rejects(service.requestBlob(path, { maxBytes: 50 }), error => {
        assert(!error.message.includes('private server message'));
        return ['FILE_TOO_LARGE', 'INVALID_RESPONSE'].includes(error.code);
    });
    if (scenario === 'declared-overflow' || scenario === 'stream-overflow') assert.equal(cancelled, 1);
}
{
    const calls = []; let downloads = 0;
    const service = fixture(async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/refresh')) return json({ user: { ...owner }, tokens: { accessToken: 'fixture-rotated', refreshToken: 'fixture-refresh-b' } });
        downloads++;
        return downloads === 1 ? new Response('private rejection', { status: 401 }) : mp4();
    });
    assert.equal((await service.requestBlob(path)).size, 40);
    assert.equal(calls.length, 3); assert.equal(calls.filter(call => call.url.endsWith('/refresh')).length, 1);
    assert.equal(calls[0].options.headers.Authorization, 'Bearer fixture-access-a');
    assert.equal(calls[2].options.headers.Authorization, 'Bearer fixture-rotated');
}
{
    let downloads = 0, refreshes = 0;
    const service = fixture(async url => {
        if (url.endsWith('/refresh')) { refreshes++; return json({ tokens: { accessToken: 'fixture-fresh', refreshToken: 'fixture-refresh-b' } }); }
        downloads++; return new Response('private rejection', { status: 401 });
    });
    await assert.rejects(service.requestBlob(path), { code: 'UNAUTHORIZED' });
    assert.equal(downloads, 2); assert.equal(refreshes, 1, 'An unauthorized artifact never loops refresh/retry');
}
for (const change of ['owner', 'same-owner-session']) {
    const held = deferred(); let began;
    const started = new Promise(resolve => { began = resolve; });
    const service = fixture(async () => { began(); return held.promise; });
    const download = service.requestBlob(path), rejected = assert.rejects(download, { code: 'SESSION_CHANGED' });
    await started;
    if (change === 'owner') service._user = { id: 'owner-b' }; else service._authIntent++;
    held.resolve(mp4()); await rejected;
}
{
    let streamController, cancelled = 0, reads = 0;
    const service = fixture(async () => new Response(new ReadableStream({
        start(controller) { streamController = controller; },
        pull() { reads++; }, cancel() { cancelled++; },
    }), { headers: { 'content-type': 'video/mp4' } }));
    const pending = service.requestBlob(path), rejected = assert.rejects(pending, { code: 'SESSION_CHANGED' });
    while (!reads) await new Promise(resolve => setTimeout(resolve, 0));
    service._generation++; service._notify();
    await rejected; assert.equal(cancelled, 1);
    assert.throws(() => streamController.enqueue(bytes));
}
for (const stage of ['fetch', 'stream']) {
    let captured, cancelled = 0;
    const service = fixture(async (_url, options) => {
        captured = options.signal;
        if (stage === 'fetch') return new Promise(() => {});
        return new Response(new ReadableStream({ cancel() { cancelled++; } }), { headers: { 'content-type': 'video/mp4' } });
    });
    const start = performance.now();
    await assert.rejects(service.requestBlob(path, { timeoutMs: 30 }), { code: 'VIDEO_STUDIO_DOWNLOAD_TIMEOUT' });
    assert(performance.now() - start < 500, stage + ' ignores AbortSignal but local deadline settles');
    assert.equal(captured.aborted, true);
    if (stage === 'stream') assert.equal(cancelled, 1);
}
{
    const caller = new AbortController(); let began;
    const started = new Promise(resolve => { began = resolve; });
    const service = fixture(async () => { began(); return new Promise(() => {}); });
    const pending = service.requestBlob(path, { signal: caller.signal });
    const rejected = assert.rejects(pending, { code: 'REQUEST_ABORTED' });
    await started; caller.abort(); await rejected;
}
{
    const response = mp4();
    Object.defineProperty(response, 'redirected', { value: true });
    const service = fixture(async () => response);
    await assert.rejects(service.requestBlob(path), { code: 'INVALID_RESPONSE' });
}
{
    const progress = [];
    const service = fixture(async () => new Response(new ReadableStream({ start(controller) {
        controller.enqueue(bytes.slice(0, 10)); controller.enqueue(bytes.slice(10)); controller.close();
    } }), { headers: { 'content-type': 'video/mp4', 'content-length': String(bytes.length) } }));
    assert.equal((await service.requestBlob(path, { onProgress: value => progress.push(value) })).size, bytes.length);
    assert.deepEqual(progress, [
        { receivedBytes: 0, totalBytes: 40, percent: 0 },
        { receivedBytes: 10, totalBytes: 40, percent: 25 },
        { receivedBytes: 40, totalBytes: 40, percent: 100 },
    ]);
    assert.equal((await service.requestBlob(path, { onProgress() { throw Error('display failure'); } })).size, bytes.length);
    await assert.rejects(service.requestBlob(path, { onProgress: true }), { code: 'INVALID_REQUEST' });
}
{
    const progress = [], service = fixture(async () => mp4());
    await service.requestBlob(path, { onProgress: value => progress.push(value) });
    assert.equal(progress.at(-1).receivedBytes, 40);
    assert.equal(progress.at(-1).totalBytes, null); assert.equal(progress.at(-1).percent, null);
}
for (const code of ['VIDEO_STUDIO_JOB_EXPIRED', 'VIDEO_STUDIO_DOWNLOAD_TIMEOUT', 'VIDEO_STUDIO_WORKER_BUSY']) {
    const service = fixture(async () => new Response(JSON.stringify({ success: false, message: 'private upstream text',
        error: { code: 'SERVICE_UNAVAILABLE', details: { workerCode: code } } }),
    { status: code.endsWith('EXPIRED') ? 410 : 503, headers: { 'content-type': 'application/json' } }));
    await assert.rejects(service.requestBlob(path), error => {
        assert.equal(error.code, code); assert(!error.message.includes('private upstream text')); return true;
    });
}
for (const scenario of ['oversized-json', 'unknown-code', 'not-ready']) {
    let cancelled = 0;
    const service = fixture(async () => {
        if (scenario === 'oversized-json') return new Response(new ReadableStream({ start(controller) {
            controller.enqueue(new TextEncoder().encode('x'.repeat(9000)));
        }, cancel() { cancelled++; } }), { status: 503, headers: { 'content-type': 'application/json' } });
        return new Response(JSON.stringify({ success: false, message: 'private internal detail',
            error: { details: { workerCode: '__proto__' } } }), { status: scenario === 'not-ready' ? 409 : 503,
            headers: { 'content-type': 'application/json' } });
    });
    await assert.rejects(service.requestBlob(path), error => {
        assert.equal(error.code, scenario === 'not-ready' ? 'FILE_NOT_READY' : 'HTTP_ERROR');
        assert(!error.message.includes('private internal detail')); return true;
    });
    if (scenario === 'oversized-json') assert.equal(cancelled, 1);
}
console.log('PASS private binary download: bounded MP4/error streams, real byte progress, typed retryable failures, MIME/signature/size checks, one token refresh, exact origin/session guards and abort/deadline');
