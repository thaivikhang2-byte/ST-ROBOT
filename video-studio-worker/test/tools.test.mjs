import test from 'node:test';
import assert from 'node:assert/strict';
import { runTool } from '../render.mjs';

test('a hung rendering tool is terminated and reports a timeout instead of leaving a job working forever', async () => {
  const started = Date.now();
  await assert.rejects(runTool(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { timeoutMs: 50 }),
    { code: 'VIDEO_STUDIO_TOOL_TIMEOUT' });
  assert(Date.now() - started < 3000);
});

test('cancelling an active tool stops it with a typed cancellation', async () => {
  await assert.rejects(runTool(process.execPath, ['-e', 'setInterval(()=>{},1000)'],
    { signal: AbortSignal.timeout(50), timeoutMs: 3000 }), { code: 'VIDEO_STUDIO_CANCELLED' });
});

test('tool children receive only the fixed execution environment', async () => {
  const { stdout } = await runTool(process.execPath, ['-e', 'console.log(JSON.stringify(Object.keys(process.env).sort()))']);
  assert.deepEqual(JSON.parse(stdout), ['HOME', 'LANG', 'PATH']);
});
