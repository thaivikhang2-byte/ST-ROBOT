import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createCompilerReadiness } from '../frontend/src/modules/hardware/CompilerReadiness.js';
import { createHardwareController } from '../frontend/src/modules/hardware/HardwareController.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(await readFile(new URL('../frontend/src/vendor/hardware/uno/manifest.json', import.meta.url), 'utf8'));
const first = Object.values(manifest.entries)[0];
const hex = await readFile(new URL('../frontend/src/vendor/hardware/uno/' + first.hexFile, import.meta.url), 'utf8');
const emptyManifest = async () => new Response(JSON.stringify({ version: 1, board: 'arduino-uno-r3', entries: {} }));
const source = suffix => 'void setup() {}\nvoid loop() {}\n// private fixture ' + suffix;
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
    const calls = []; let time = 0;
    const account = { user: { id: 'owner-a' }, sessionVersion: 1, async request(path, options) {
        calls.push({ path, options });
        return path.endsWith('/prepare') ? { ready: true } : {
            board: 'arduino-uno-r3', sourceHash: hash(options.body.source), hex,
            diagnostics: [{ severity: 'warning', message: 'fixture warning' }],
        };
    } };
    const controller = createHardwareController({ account, fetchImpl: emptyManifest, now: () => time });
    const compile = text => controller.compile({ board: 'arduino-uno-r3', source: text });
    return { calls, account, controller, compile, advance: amount => { time += amount; } };
}
{
    const f = fixture(), original = await f.compile(source('a')), expectedHex = original.hex;
    assert.equal(f.calls.length, 2);
    original.hex = 'corrupted by caller'; original.diagnostics[0].message = 'changed by caller';
    const phases = [];
    const reused = await f.controller.compile({ board: 'arduino-uno-r3', source: source('a') }, { onProgress: value => phases.push(value) });
    assert.equal(reused.hex, expectedHex);
    assert.equal(reused.diagnostics[0].message, 'fixture warning');
    assert.equal(f.calls.length, 2, 'exact unchanged code never sends a second compile or readiness request');
    assert.equal(phases[0].reused, true);
    await f.compile(source('b'));
    assert.equal(f.calls.length, 3, 'changed source compiles again, reusing recent readiness');
    await f.compile(source('a'));
    assert.equal(f.calls.length, 3);
    await f.compile(source('c')); await f.compile(source('d'));
    const beforeEvicted = f.calls.length;
    await f.compile(source('b'));
    assert.equal(f.calls.length, beforeEvicted + 1, 'bounded cache evicts the least recently used of three programs');
    f.advance(600001);
    const beforeExpiry = f.calls.length;
    await f.compile(source('b'));
    assert.equal(f.calls.length, beforeExpiry + 2, 'expired firmware and readiness require fresh preparation');
    f.account.sessionVersion++;
    const beforeSession = f.calls.length;
    await f.compile(source('b'));
    assert.equal(f.calls.length, beforeSession + 2, 'same owner with a new session cannot reuse private firmware');
    f.account.user = { id: 'owner-b' };
    const beforeOwner = f.calls.length;
    await f.compile(source('b'));
    assert.equal(f.calls.length, beforeOwner + 2, 'a different account cannot reuse previous firmware');
    f.controller.clearPrivateData();
    const beforeClear = f.calls.length;
    await f.compile(source('b'));
    assert.equal(f.calls.length, beforeClear + 2);
}
for (const mode of ['error', 'bad-hash', 'bad-hex', 'abort', 'clear']) {
    const f = fixture(); let failOnce = true, release, started;
    const began = new Promise(resolve => { started = resolve; });
    const request = f.account.request.bind(f.account);
    f.account.request = async (path, options) => {
        const result = await request(path, options);
        if (!path.endsWith('/compile') || !failOnce) return result;
        failOnce = false;
        if (mode === 'error') throw Error('fixture compile failed');
        if (mode === 'bad-hash') return { ...result, sourceHash: hash('different source') };
        if (mode === 'bad-hex') return { ...result, hex: 'not HEX' };
        started(); await new Promise(resolve => { release = resolve; }); return result;
    };
    const abort = new AbortController();
    const pending = f.controller.compile({ board: 'arduino-uno-r3', source: source(mode) }, { signal: abort.signal });
    const rejected = assert.rejects(pending);
    if (mode === 'abort' || mode === 'clear') {
        await began;
        if (mode === 'abort') abort.abort(); else f.controller.clearPrivateData();
        release();
    }
    await rejected;
    await f.compile(source(mode));
    assert.equal(f.calls.filter(call => call.path.endsWith('/compile')).length, 2, mode + ' must not populate the firmware cache');
}
{
    const calls = []; let release;
    const account = { user: { id: 'owner-a' }, sessionVersion: 1, request: async (path, options) => {
        calls.push({ path, options }); return new Promise(resolve => { release = resolve; });
    } };
    const ready = createCompilerReadiness(account);
    assert.equal(calls.length, 0, 'construction never starts a server or downloads code');
    const background = new AbortController(), foreground = new AbortController();
    const warm = ready.prepare({ signal: background.signal });
    const warmRejected = assert.rejects(warm, { code: 'REQUEST_ABORTED' });
    const prepare = ready.prepare({ signal: foreground.signal });
    await tick();
    assert.equal(calls.length, 1);
    assert(!Object.hasOwn(calls[0].options, 'body'), 'preparation sends no private source');
    background.abort(); await warmRejected;
    assert.equal(calls[0].options.signal.aborted, false, 'closing the panel does not cancel a foreground Prepare sharing the request');
    release({ ready: true });
    assert.deepEqual(await prepare, { ready: true });
    await ready.prepare(); assert.equal(calls.length, 1, 'short-lived readiness avoids another probe');
}
{
    let requestSignal;
    const ready = createCompilerReadiness({ user: { id: 'owner' }, sessionVersion: 1, request: async (_path, options) => {
        requestSignal = options.signal; return new Promise(() => {});
    } });
    const first = ready.prepare(), second = ready.prepare();
    const rejected = Promise.all([assert.rejects(first, { code: 'REQUEST_ABORTED' }), assert.rejects(second, { code: 'REQUEST_ABORTED' })]);
    await tick(); ready.clear(); await rejected;
    assert.equal(requestSignal.aborted, true, 'clearing private state cancels all waiters even if a transport ignores abort');
}
console.log('PASS hardware performance: exact verified firmware reuse, bounded expiry/LRU, owner/session isolation, failed and cancelled builds excluded, shared source-free warmup and independent cancellation');
