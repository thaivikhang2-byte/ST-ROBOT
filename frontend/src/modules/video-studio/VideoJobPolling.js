const aborted = () => new DOMException('Đã dừng theo dõi video.', 'AbortError');
const terminal = new Set(['ready', 'failed', 'cancelled']);

export function isRetryableVideoStatusError(error) {
    if (error?.name === 'AbortError') return false;
    if (error?.status) return error.status === 408 || error.status === 429 || error.status >= 500;
    if (['STUDIO_LOGIN_REQUIRED', 'STUDIO_REQUEST_INVALID', 'STUDIO_RESPONSE_INVALID'].includes(error?.code)) return false;
    return error instanceof TypeError || ['REQUEST_ABORTED', 'REQUEST_TIMEOUT', 'NETWORK_ERROR', 'FETCH_ERROR', 'API_UNAVAILABLE', 'BACKEND_UNAVAILABLE'].includes(error?.code);
}

export const pauseVideoPoll = (ms, signal) => new Promise((resolve, reject) => {
    const finish = (callback, value) => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); callback(value); };
    const cancel = () => finish(reject, aborted());
    const timer = setTimeout(() => finish(resolve), ms);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
});

/** Retry only this read operation. Creating a plan or rendering a video is never replayed. */
export async function followVideoJob(client, id, {
    signal, isCurrent = () => true, isHidden = () => false, onJob = () => {}, onRetry = () => {},
    now = Date.now, pause = pauseVideoPoll, random = Math.random, maxMs = 30 * 60 * 1000,
} = {}) {
    const began = now(); let failures = 0;
    const current = () => { if (signal?.aborted || !isCurrent()) throw aborted(); };
    while (now() - began < maxMs) {
        current();
        if (isHidden()) { await pause(2500, signal); continue; }
        let waitMs = 2500;
        try {
            const job = await client.job(id, signal);
            current(); failures = 0;
            onJob(job, { elapsedSeconds: Math.max(0, (now() - began) / 1000) });
            if (terminal.has(job.status)) return job;
            if (job.status === 'queued' || job.status === 'submitting') waitMs = 5000;
        } catch (error) {
            current();
            if (!isRetryableVideoStatusError(error) || ++failures > 6) throw error;
            const delayMs = Math.min(20000, 2000 * 2 ** (failures - 1)) * (.85 + Math.max(0, Math.min(1, random())) * .3);
            onRetry({ failures, delayMs, elapsedSeconds: Math.max(0, (now() - began) / 1000) });
            await pause(Math.min(delayMs, Math.max(1, maxMs - (now() - began))), signal);
            continue;
        }
        await pause(Math.min(waitMs, Math.max(1, maxMs - (now() - began))), signal);
    }
    throw Object.assign(new Error('Video vẫn đang được xử lý.'), { code: 'STUDIO_POLL_TIMEOUT' });
}
