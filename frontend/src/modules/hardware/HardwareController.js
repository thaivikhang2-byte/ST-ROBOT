import { accountService } from '../../services/AccountService.js';
import { createCompilerReadiness } from './CompilerReadiness.js?v=hardware-speed-v1';

export const HARDWARE_BOARDS = Object.freeze(['arduino-uno-r3', 'microbit-v1', 'microbit-v2']);
const encoder = new TextEncoder();
const UNO_ASSETS = new URL('../../vendor/hardware/uno/', import.meta.url);
const failure = (code, message) => Object.assign(new Error(message), { code });
const aborted = signal => { if (signal?.aborted) throw failure('REQUEST_ABORTED', 'Thao tác đã được hủy.'); };
const boardCheck = board => { if (!HARDWARE_BOARDS.includes(board)) throw failure('HARDWARE_BOARD_UNSUPPORTED', 'Chọn Arduino Uno dùng ATmega328P hoặc micro:bit V1/V2.'); };
const sourceCheck = (source, maximum) => {
    if (typeof source !== 'string' || !source.trim() || source.includes('\0') || encoder.encode(source).length > maximum)
        throw failure('HARDWARE_SOURCE_INVALID', `Nhập chương trình không quá ${maximum / 1024} KiB, không chứa ký tự rỗng.`);
};
async function digest(source) {
    if (!globalThis.crypto?.subtle) throw failure('HARDWARE_HTTPS_REQUIRED', 'Mở website bằng HTTPS để chuẩn bị chương trình.');
    const result = await crypto.subtle.digest('SHA-256', encoder.encode(source));
    return [...new Uint8Array(result)].map(value => value.toString(16).padStart(2, '0')).join('');
}
const serialMessage = (error, { selecting = false } = {}) => {
    if (typeof error?.code === 'string') return error;
    if (error?.name === 'NotFoundError' && selecting) return failure('HARDWARE_DEVICE_NOT_SELECTED', 'Chưa chọn thiết bị USB. Bấm kết nối để chọn lại.');
    if (error?.name === 'InvalidStateError') return failure('HARDWARE_DEVICE_BUSY', 'Cổng đang được dùng. Đóng Serial Monitor ở Arduino IDE hoặc tab khác rồi thử đọc lại.');
    if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') return failure('HARDWARE_PERMISSION_DENIED', 'Trình duyệt chưa cho phép truy cập thiết bị. Kiểm tra quyền kết nối USB của trang.');
    return failure('HARDWARE_DEVICE_DISCONNECTED', 'Không truy cập được thiết bị. Kiểm tra cáp truyền dữ liệu và đóng chương trình khác đang dùng cổng.');
};
function boundedDevice(action, milliseconds, { signal, onLateSuccess } = {}) {
    aborted(signal);
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (callback, value) => {
            if (settled) return;
            settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); callback(value);
        };
        const abort = () => finish(reject, failure('REQUEST_ABORTED', 'Thao tác đã được hủy.'));
        const timer = milliseconds === null ? null : setTimeout(() => finish(reject, failure('HARDWARE_DEVICE_TIMEOUT', 'Thiết bị phản hồi quá lâu. Kiểm tra cáp và thử kết nối lại.')), milliseconds);
        signal?.addEventListener('abort', abort, { once: true });
        Promise.resolve().then(() => { aborted(signal); return action(); }).then(value => {
            if (settled) { void Promise.resolve().then(() => onLateSuccess?.()).catch(() => {}); return; }
            finish(resolve, value);
        }, error => finish(reject, error));
    });
}

/** No device selection, compile request or runtime download occurs on construction. */
export function createHardwareController({ account = accountService, navigatorObject = globalThis.navigator,
    secureContext = globalThis.isSecureContext,
    fetchImpl = globalThis.fetch?.bind(globalThis),
    loadUno = () => import('./UnoUploader.js?v=uno-family-v2'),
    loadMicrobit = () => import('./MicrobitUploader.js?v=hardware-v1'), now = Date.now } = {}) {
    const sessions = new Map(), connectionWatchers = new Set();
    const compilerReadiness = createCompilerReadiness(account, { now }), firmwareCache = new Map();
    let privateScope, privateEpoch = 0;
    function clearFirmware() { privateEpoch++; firmwareCache.clear(); compilerReadiness.clear(); }
    function ensureScope() {
        const scope = JSON.stringify([account.user?.id ?? null, account.sessionVersion ?? null]);
        if (scope !== privateScope) { clearFirmware(); privateScope = scope; }
    }
    const copyFirmware = value => ({ ...value, ...(Array.isArray(value.diagnostics)
        ? { diagnostics: value.diagnostics.map(item => ({ ...item })) } : {}) });
    function rememberFirmware(value) {
        firmwareCache.delete(value.sourceHash);
        firmwareCache.set(value.sourceHash, { value: copyFirmware(value), expiresAt: now() + 600000 });
        while (firmwareCache.size > 3) firmwareCache.delete(firmwareCache.keys().next().value);
        return value;
    }
    let microbitModule, sampleManifest;
    const microbitLoader = async () => { microbitModule = await loadMicrobit(); return microbitModule; };
    async function preparedSample(sourceHash, signal) {
        if (!sampleManifest) {
            try {
                const response = await fetchImpl(new URL('manifest.json', UNO_ASSETS), { signal, credentials: 'omit', cache: 'force-cache' });
                if (!response.ok) return null;
                const raw = await response.text();
                if (raw.length > 65536) return null;
                const manifest = JSON.parse(raw);
                if (manifest.version !== 1 || manifest.board !== 'arduino-uno-r3' || !manifest.entries || typeof manifest.entries !== 'object') return null;
                sampleManifest = manifest;
            } catch (error) { aborted(signal); return null; }
        }
        aborted(signal);
        const sample = Object.hasOwn(sampleManifest.entries, sourceHash) ? sampleManifest.entries[sourceHash] : null;
        if (!sample) return null;
        if (sample.board !== 'arduino-uno-r3' || !/^[a-f0-9]{64}\.hex$/.test(sample.hexFile) || !/^[a-f0-9]{64}$/.test(sample.hexSha256))
            throw failure('HARDWARE_SAMPLE_INVALID', 'Thông tin chương trình mẫu không hợp lệ. Hãy tải lại trang.');
        const response = await fetchImpl(new URL(sample.hexFile, UNO_ASSETS), { signal, credentials: 'omit', cache: 'force-cache' });
        if (!response.ok) throw failure('HARDWARE_SAMPLE_UNAVAILABLE', 'Chưa tải được firmware mẫu. Kiểm tra mạng rồi thử lại.');
        const hex = await response.text(); aborted(signal);
        if (hex.length > 262144 || await digest(hex) !== sample.hexSha256) throw failure('HARDWARE_SAMPLE_INTEGRITY', 'Firmware mẫu không đúng bản đã kiểm tra. Hãy tải lại trang.');
        aborted(signal);
        const uno = await loadUno(); const image = uno.parseUnoHex(hex); aborted(signal);
        return { board: 'arduino-uno-r3', hex: image.hex, sourceHash, compiler: sample.compiler || sampleManifest.compiler,
            byteLength: image.byteLength, fileName: 'arduino-uno.hex', origin: 'sample' };
    }
    const capabilities = () => ({ secureContext: secureContext === true,
        serial: typeof navigatorObject?.serial?.requestPort === 'function', usb: typeof navigatorObject?.usb?.requestDevice === 'function' });
    function requireConnection(board) {
        boardCheck(board);
        const support = capabilities();
        if (!support.secureContext) throw failure('HARDWARE_HTTPS_REQUIRED', 'Kết nối USB cần website HTTPS hoặc localhost trên máy tính.');
        if (board === 'arduino-uno-r3' ? !support.serial : !support.usb)
            throw failure('HARDWARE_BROWSER_UNSUPPORTED', 'Trình duyệt này chưa hỗ trợ kết nối bo đã chọn. Dùng Chrome/Edge trên máy tính hoặc tải tệp HEX.');
    }
    async function operation(connection, signal, run) {
        boardCheck(connection?.board);
        if (sessions.has(connection)) throw failure('HARDWARE_DEVICE_BUSY', 'Dừng thao tác đang chạy trước khi dùng lại thiết bị.');
        const control = new AbortController();
        const abort = () => control.abort();
        if (signal?.aborted) control.abort(); else signal?.addEventListener('abort', abort, { once: true });
        let finish;
        const finished = new Promise(resolve => { finish = resolve; });
        sessions.set(connection, { control, finished });
        try { aborted(control.signal); return await run(control.signal); }
        finally { signal?.removeEventListener('abort', abort); sessions.delete(connection); finish(); }
    }
    return {
        capabilities,
        async warmup({ signal } = {}) {
            ensureScope();
            return compilerReadiness.prepare({ signal });
        },
        async status({ signal } = {}) {
            const result = await account.request('/v1/hardware/status', { signal, timeoutMs: 8000 });
            return { unoCompilerAvailable: result?.compiler?.configured === true, verification: result?.compiler?.verification || 'not-probed' };
        },
        async compile({ board, source }, { signal, onProgress } = {}) {
            ensureScope();
            const ownerId = account.user?.id, sessionVersion = account.sessionVersion;
            const epoch = privateEpoch;
            const current = () => {
                aborted(signal);
                if (epoch !== privateEpoch || account.user?.id !== ownerId || account.sessionVersion !== sessionVersion)
                    throw failure('REQUEST_ABORTED', 'Phiên đăng nhập đã thay đổi. Hãy chuẩn bị lại chương trình trong tài khoản hiện tại.');
            };
            boardCheck(board); sourceCheck(source, board === 'arduino-uno-r3' ? 32768 : 20480); aborted(signal);
            const sourceHash = await digest(source); current();
            if (board !== 'arduino-uno-r3') {
                const module = await microbitLoader(); current();
                const prepared = await module.buildMicrobitHex(source, { boardId: board, signal, onProgress });
                current();
                if (prepared?.boardId !== board || typeof prepared.hex !== 'string') throw failure('HARDWARE_FIRMWARE_INVALID', 'Chương trình micro:bit trả về không đúng loại bo.');
                return { ...prepared, board, sourceHash, origin: 'source' };
            }
            const cached = firmwareCache.get(sourceHash);
            if (cached && now() < cached.expiresAt) {
                firmwareCache.delete(sourceHash); firmwareCache.set(sourceHash, cached);
                onProgress?.({ phase: 'prepared', loaded: 1, total: 1, reused: true });
                current();
                return copyFirmware(cached.value);
            }
            firmwareCache.delete(sourceHash);
            const sample = await preparedSample(sourceHash, signal);
            current();
            if (sample) { onProgress?.({ phase: 'prepared', loaded: 1, total: 1 }); current(); return rememberFirmware(sample); }
            onProgress?.({ phase: 'warming', message: 'Đang khởi động bộ biên dịch. Nếu máy chủ đang ngủ, bước này có thể mất hơn một phút. Mã của bạn chưa được gửi để biên dịch.' });
            current();
            const readiness = await compilerReadiness.prepare({ signal });
            current();
            if (readiness?.ready !== true)
                throw failure('HARDWARE_COMPILER_UNAVAILABLE', 'Máy chủ chưa xác nhận bộ biên dịch sẵn sàng. Mã của bạn chưa được gửi để biên dịch; hãy thử lại sau.');
            onProgress?.({ phase: 'compiling', message: 'Bộ biên dịch đã sẵn sàng. Đang biên dịch mã của bạn thành chương trình Arduino Uno; giữ trang này cho đến khi hoàn tất.' });
            current();
            let result;
            try {
                result = await account.request('/v1/hardware/compile', { method: 'POST', body: { board, source }, signal, timeoutMs: 105000 });
            } catch (error) {
                if (error?.status >= 500 || ['NETWORK_ERROR', 'REQUEST_ABORTED', 'HARDWARE_COMPILER_TIMEOUT',
                    'HARDWARE_COMPILER_UNAVAILABLE', 'HARDWARE_COMPILER_BUSY'].includes(error?.code)) compilerReadiness.clear();
                throw error;
            }
            current();
            if (result?.board !== board || result.sourceHash !== sourceHash || typeof result.hex !== 'string' || result.hex.length > 262144)
                throw failure('HARDWARE_FIRMWARE_INVALID', 'Máy chủ trả về chương trình không khớp mã hoặc loại bo.');
            const uno = await loadUno(); current();
            const image = uno.parseUnoHex(result.hex);
            onProgress?.({ phase: 'prepared', loaded: 1, total: 1 });
            current();
            return rememberFirmware({ ...result, board, hex: image.hex, sourceHash, fileName: 'arduino-uno.hex', origin: 'source' });
        },
        async loadHex({ board, hex }, { signal, onProgress } = {}) {
            boardCheck(board); aborted(signal);
            if (board === 'arduino-uno-r3') {
                const uno = await loadUno(); aborted(signal);
                const image = uno.parseUnoHex(hex);
                return { board, hex: image.hex, fileName: 'arduino-uno.hex', origin: 'import', byteLength: image.byteLength };
            }
            const microbit = await microbitLoader(); aborted(signal);
            if (typeof microbit.validateMicrobitHex !== 'function') throw failure('HARDWARE_HEX_IMPORT_UNSUPPORTED', 'Chưa xác minh được loại bo của tệp HEX này. Hãy chuẩn bị chương trình từ mã MicroPython.');
            const image = await microbit.validateMicrobitHex(hex, { boardId: board, signal, onProgress }); aborted(signal);
            return { ...image, board, origin: 'import' };
        },
        connect(board) {
            // Keep requestPort/requestDevice in the original user click gesture.
            requireConnection(board);
            const request = board === 'arduino-uno-r3'
                ? navigatorObject.serial.requestPort().then(port => ({ board, port }))
                : navigatorObject.usb.requestDevice({ filters: [{ vendorId: 0x0d28, productId: 0x0204 }] }).then(device => ({ board, device }));
            return request.catch(error => { throw serialMessage(error, { selecting: true }); });
        },
        watchConnection(connection, onDisconnect) {
            const device = connection?.port || connection?.device;
            const events = connection?.port ? navigatorObject?.serial : navigatorObject?.usb;
            if (!device || typeof events?.addEventListener !== 'function') return () => {};
            const disconnected = event => {
                const target = event.port || event.device || event.target;
                if (target !== device) return;
                sessions.get(connection)?.control.abort();
                try { onDisconnect?.(); } catch { /* UI feedback cannot block USB cleanup. */ }
            };
            events.addEventListener('disconnect', disconnected);
            const dispose = () => { events.removeEventListener('disconnect', disconnected); connectionWatchers.delete(dispose); };
            connectionWatchers.add(dispose); return dispose;
        },
        async flash(connection, firmware, { signal, onProgress } = {}) {
            if (connection?.board !== firmware?.board) throw failure('HARDWARE_BOARD_MISMATCH', 'Chương trình và kết nối USB phải thuộc cùng loại bo.');
            return operation(connection, signal, async operationSignal => {
                if (connection.board === 'arduino-uno-r3') {
                    const uno = await loadUno(); aborted(operationSignal);
                    return uno.flashUno(connection.port, firmware.hex, { signal: operationSignal, onProgress });
                }
                const microbit = await microbitLoader(); aborted(operationSignal);
                return microbit.flashMicrobit(connection.device, firmware, { boardId: connection.board, signal: operationSignal, onProgress });
            });
        },
        async monitor(connection, { baudRate = 9600, onData, signal } = {}) {
            if (connection?.board !== 'arduino-uno-r3') throw failure('HARDWARE_MONITOR_UNSUPPORTED', 'Serial Monitor hiện dành cho Arduino Uno dùng ATmega328P.');
            if (![9600, 19200, 38400, 57600, 115200].includes(Number(baudRate))) throw failure('HARDWARE_BAUD_INVALID', 'Chọn tốc độ Serial phù hợp chương trình.');
            return operation(connection, signal, async operationSignal => {
                const port = connection.port; let reader, openedHere = false;
                const stop = () => { void reader?.cancel().catch(() => {}); };
                try {
                    if (port.readable || port.writable) throw failure('HARDWARE_DEVICE_BUSY', 'Cổng đang được dùng. Dừng nạp hoặc đóng Serial Monitor khác.');
                    await boundedDevice(() => port.open({ baudRate: Number(baudRate), bufferSize: 4096 }), 10000,
                        { signal: operationSignal, onLateSuccess: () => port.close() });
                    openedHere = true; aborted(operationSignal);
                    reader = port.readable.getReader();
                    operationSignal.addEventListener('abort', stop, { once: true });
                    // Assert terminal-ready for USB/serial bridges. Opening Serial
                    // can restart a normal Uno program; no flash write occurs.
                    if (typeof port.setSignals === 'function') await boundedDevice(
                        () => port.setSignals({ dataTerminalReady: true, requestToSend: false }), 1500, { signal: operationSignal });
                    const decoder = new TextDecoder();
                    while (!operationSignal.aborted) {
                        // An idle monitor may wait indefinitely, but account changes
                        // and Stop must settle even when the native driver stalls.
                        const result = await boundedDevice(() => reader.read(), null, { signal: operationSignal });
                        if (result.done) break;
                        if (result.value) onData?.(decoder.decode(result.value, { stream: true }));
                    }
                    if (!operationSignal.aborted) throw failure('HARDWARE_DEVICE_DISCONNECTED', 'Cổng Serial đã đóng hoặc thiết bị đã ngắt kết nối.');
                } catch (error) { if (!operationSignal.aborted) throw serialMessage(error); }
                finally {
                    operationSignal.removeEventListener('abort', stop);
                    try { if (reader) await boundedDevice(() => reader.cancel(), 1000); } catch { /* Already disconnected or native driver stalled. */ }
                    try { reader?.releaseLock(); } catch { /* Already released. */ }
                    try { if (openedHere && (port.readable || port.writable)) await boundedDevice(() => port.close(), 1500); } catch { /* Port may already be gone. */ }
                }
            });
        },
        async disconnect(connection) {
            if (!connection) return;
            const running = sessions.get(connection);
            if (running) {
                running.control.abort();
                let timer;
                try { await Promise.race([running.finished, new Promise(resolve => { timer = setTimeout(resolve, 3000); })]); }
                finally { clearTimeout(timer); }
            }
            try {
                if (connection.port?.readable || connection.port?.writable) await boundedDevice(() => connection.port.close(), 1500);
                if (connection.device?.opened) await boundedDevice(() => connection.device.close(), 1500);
            } catch { throw failure('HARDWARE_DEVICE_BUSY', 'Chưa đóng được kết nối thiết bị. Dừng chương trình khác hoặc rút cáp rồi kết nối lại.'); }
        },
        clearPrivateData() {
            clearFirmware();
            for (const running of sessions.values()) running.control.abort();
            for (const dispose of connectionWatchers) dispose();
            microbitModule?.clearMicrobitUploadCache?.();
        },
    };
}
