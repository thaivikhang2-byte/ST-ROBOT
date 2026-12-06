const cancelled = () => Object.assign(new Error('Thao tác đã được hủy.'), { code: 'REQUEST_ABORTED' });
const scopeOf = account => JSON.stringify([account.user?.id ?? null, account.sessionVersion ?? null]);

/** One source-free, bounded preparation shared by explicit hardware actions. */
export function createCompilerReadiness(account, { now = Date.now } = {}) {
    let scope, epoch = 0, readyUntil = 0, pending = null;
    function clear() {
        epoch++; readyUntil = 0;
        const previous = pending; pending = null;
        previous?.controller.abort();
    }
    async function prepare({ signal } = {}) {
        if (signal?.aborted) throw cancelled();
        const requestedScope = scopeOf(account);
        if (scope !== requestedScope) { clear(); scope = requestedScope; }
        if (now() < readyUntil) return { ready: true };
        let flight = pending;
        if (!flight) {
            const ticket = epoch;
            flight = { controller: new AbortController(), users: 0 };
            pending = flight;
            flight.promise = Promise.resolve().then(async () => {
                if (flight.controller.signal.aborted) throw cancelled();
                const result = await account.request('/v1/hardware/prepare', {
                    method: 'POST', signal: flight.controller.signal, timeoutMs: 100000,
                });
                if (flight.controller.signal.aborted || ticket !== epoch || scopeOf(account) !== requestedScope) throw cancelled();
                if (result?.ready !== true) throw Object.assign(new Error(
                    'Máy chủ chưa xác nhận bộ biên dịch sẵn sàng. Mã của bạn chưa được gửi để biên dịch; hãy thử lại sau.'), {
                    code: 'HARDWARE_COMPILER_UNAVAILABLE',
                });
                readyUntil = now() + 45000;
                return { ready: true };
            }).catch(error => {
                if (flight.controller.signal.aborted || ticket !== epoch || scopeOf(account) !== requestedScope) throw cancelled();
                if (error?.status === 404) throw Object.assign(new Error(
                    'Backend chưa có bước chuẩn bị bộ biên dịch mới. Quản trị viên cần cập nhật strobot-backend trên Render rồi thử lại; mã của bạn vẫn được giữ.'), {
                    code: 'HARDWARE_COMPILER_UPDATE_REQUIRED',
                });
                throw error;
            }).finally(() => { if (pending === flight) pending = null; });
        }
        flight.users++;
        return new Promise((resolve, reject) => {
            let finished = false;
            const finish = (callback, result) => {
                if (finished) return;
                finished = true; signal?.removeEventListener('abort', abort);
                flight.controller.signal.removeEventListener('abort', abort);
                flight.users--;
                if (!flight.users && pending === flight) { pending = null; flight.controller.abort(); }
                callback(result);
            };
            const abort = () => finish(reject, cancelled());
            signal?.addEventListener('abort', abort, { once: true });
            flight.controller.signal.addEventListener('abort', abort, { once: true });
            flight.promise.then(result => finish(resolve, result), error => finish(reject, error));
            if (signal?.aborted || flight.controller.signal.aborted) abort();
        });
    }
    return { prepare, clear };
}
