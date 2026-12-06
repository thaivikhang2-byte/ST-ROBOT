import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createStudioWorker, captionsFor } from '../server.mjs';
import { createCatalogPlan } from '../../frontend/src/modules/video-studio/core/index.mjs';

const secret = 'fixture-video-worker-secret-only-32-characters';
const auth = { Authorization: 'Bearer ' + secret };
const plan = createCatalogPlan({ topicId: 'arduino-distance', durationSeconds: 30, level: 'beginner', style: 'guided' });
const wait = () => new Promise(resolve => setTimeout(resolve, 10));
async function fixture(options = {}) {
  const rootDirectory = await mkdtemp(join(tmpdir(), 'strobot-video-api-test-'));
  const worker = createStudioWorker({ secret, rootDirectory, ...options });
  worker.server.listen(0, '127.0.0.1'); await once(worker.server, 'listening');
  const base = 'http://127.0.0.1:' + worker.server.address().port;
  const request = (path, options = {}) => fetch(base + path, { ...options, headers: { ...auth, ...options.headers } });
  const create = () => request('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan }) });
  return { worker, rootDirectory, base, request, create, async close() { await worker.close(); await rm(rootDirectory, { recursive: true, force: true }); } };
}
async function rendered(input, { directory, onProgress }) {
  const bytes = Buffer.from('fixture-private-video-data');
  const path = join(directory, 'video.mp4'); await writeFile(path, bytes);
  onProgress({ progress: 95, stage: 'checking' });
  return { path, plan: input, durationSeconds: input.durationSeconds, byteLength: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex') };
}

test('health is source-free; every private route requires the worker credential', async () => {
  const f = await fixture({ renderer: rendered });
  try {
    const health = await fetch(f.base + '/health'); assert.equal(health.status, 200);
    const metadata = await health.json();
    assert.equal(metadata.service, 'strobot-video-studio'); assert.equal(metadata.version, 1);
    assert(!JSON.stringify(metadata).includes(secret));
    for (const path of ['/jobs', '/jobs/00000000-0000-4000-8000-000000000000', '/jobs/00000000-0000-4000-8000-000000000000/video']) {
      const response = await fetch(f.base + path); assert.equal(response.status, 401);
      assert.equal((await response.json()).code, 'VIDEO_STUDIO_AUTH');
    }
    const expired = await f.request('/jobs/00000000-0000-4000-8000-000000000000');
    assert.equal(expired.status, 410);
    assert.equal((await expired.json()).code, 'VIDEO_STUDIO_JOB_EXPIRED');
  } finally { await f.close(); }
});

test('creates an asynchronous job, serves only its ready result, timing plan, captions and bounded ranges', async () => {
  const f = await fixture({ renderer: rendered });
  try {
    const response = await f.create(); assert.equal(response.status, 202);
    const created = await response.json(); assert.equal(created.status, 'queued');
    assert(!JSON.stringify(created).includes(plan.scenes[0].narration));
    let status;
    for (let i = 0; i < 100; i++) {
      status = await (await f.request('/jobs/' + created.id)).json();
      if (status.status === 'ready') break;
      await wait();
    }
    assert.equal(status.status, 'ready'); assert.equal(status.progress, 100);
    assert.match(status.sha256, /^[a-f0-9]{64}$/);
    const media = await f.request('/jobs/' + created.id + '/video'); assert.equal(media.headers.get('content-type'), 'video/mp4');
    assert.equal(await media.text(), 'fixture-private-video-data');
    const range = await f.request('/jobs/' + created.id + '/video', { headers: { Range: 'bytes=0-6' } });
    assert.equal(range.status, 206); assert.equal(await range.text(), 'fixture');
    const invalidRange = await f.request('/jobs/' + created.id + '/video', { headers: { Range: 'bytes=999999-' } });
    assert.equal(invalidRange.status, 416);
    assert.deepEqual(await (await f.request('/jobs/' + created.id + '/plan')).json(), plan);
    assert.equal(await (await f.request('/jobs/' + created.id + '/captions')).text(), captionsFor(plan));
    const cancel = await f.request('/jobs/' + created.id, { method: 'DELETE' });
    assert.equal((await cancel.json()).status, 'cancelled');
    assert.equal((await f.request('/jobs/' + created.id + '/video')).status, 409);
    assert.deepEqual(await readdir(f.rootDirectory), []);
  } finally { await f.close(); }
});

test('bounds queue, cancels active work and excludes arbitrary provider messages', async () => {
  const renderer = async (_input, { signal }) => {
    await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Error('private-secret-must-not-leave')), { once: true }));
  };
  const f = await fixture({ renderer });
  try {
    const created = [];
    for (let i = 0; i < 3; i++) created.push(await (await f.create()).json());
    const full = await f.create(); assert.equal(full.status, 429); assert.equal((await full.json()).code, 'VIDEO_STUDIO_QUEUE_FULL');
    const cancel = await f.request('/jobs/' + created[0].id, { method: 'DELETE' });
    const body = await cancel.json(); assert.equal(body.status, 'cancelled');
    assert(!JSON.stringify(body).includes('private-secret'));
    const next = await f.create(); assert.equal(next.status, 202);
  } finally { await f.close(); }
});

test('expired storage is deleted and cannot be presented as a surviving video', async () => {
  let time = Date.now();
  const f = await fixture({ renderer: rendered, now: () => time, ttlMs: 100 });
  try {
    const created = await (await f.create()).json();
    for (let i = 0; i < 100; i++) {
      const body = await (await f.request('/jobs/' + created.id)).json();
      if (body.status === 'ready') break;
      await wait();
    }
    time += 101; await f.worker.cleanup();
    assert.equal((await f.request('/jobs/' + created.id)).status, 410);
    assert.deepEqual(await readdir(f.rootDirectory), []);
  } finally { await f.close(); }
});

test('validates the supported STEM plan and cannot accept arbitrary renderer paths or keys', async () => {
  const f = await fixture({ renderer: rendered });
  try {
    for (const input of [{ plan, output: '/tmp/escape' }, { plan: { ...plan, topicId: 'politics' } }, { plan: null }]) {
      const response = await f.request('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      assert.equal(response.status, 400); assert.equal((await response.json()).code, 'VIDEO_STUDIO_PLAN_INVALID');
    }
  } finally { await f.close(); }
});
