// Arduino Uno R1/R2/R3 / ATmega328P, 16 MHz, Uno Optiboot at 115200 baud.
// Board revision and USB bridge descriptors are not used to select firmware.
// This module never discovers ports or asks for browser device permissions.
export const UNO_FLASH_LIMIT = 32256;
export const UNO_PAGE_BYTES = 128;
export const UNO_SIGNATURE = '1e950f';

export class UnoUploadError extends Error {
    constructor(code, message, cause) {
        super(message, cause === undefined ? undefined : { cause });
        this.name = 'UnoUploadError'; this.code = code;
    }
}
const error = (code, message, cause) => new UnoUploadError(code, message, cause);
const aborted = () => error('REQUEST_ABORTED', 'Đã dừng nạp. Nếu đã bắt đầu ghi, hãy nạp lại toàn bộ chương trình trước khi sử dụng bo.');
const checkAbort = signal => { if (signal?.aborted) throw aborted(); };

/** Parse an AVR Intel HEX file, including its checksum and address records.
 * bytes spans whole 128-byte pages; byteLength is the last declared address+1.
 * The original HEX is retained so flashUno can validate a parsed object again.
 */
export function parseUnoHex(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 262144 || text.includes('\0'))
        throw error('UNO_HEX_INVALID', 'Chọn tệp Intel HEX hợp lệ dành cho Arduino Uno dùng ATmega328P.');
    const memory = new Uint8Array(UNO_FLASH_LIMIT).fill(255);
    const present = new Uint8Array(UNO_FLASH_LIMIT);
    let base = 0, ended = false, length = 0, count = 0;
    for (const raw of text.split(/\r\n|\r|\n/)) {
        const line = raw.trim(); if (!line) continue;
        if (ended) throw error('UNO_HEX_AFTER_EOF', 'Tệp HEX có dữ liệu sau bản ghi kết thúc.');
        if (!/^:(?:[0-9a-fA-F]{2}){5,260}$/.test(line))
            throw error('UNO_HEX_INVALID', 'Bản ghi Intel HEX bị lỗi định dạng.');
        const record = Uint8Array.from(line.slice(1).match(/../g), byte => Number.parseInt(byte, 16));
        const size = record[0], address = record[1] * 256 + record[2], type = record[3];
        if (record.length !== size + 5 || (record.reduce((sum, byte) => sum + byte, 0) & 255) !== 0)
            throw error('UNO_HEX_CHECKSUM', 'Tệp HEX không đúng độ dài hoặc checksum. Hãy biên dịch lại chương trình.');
        if (type === 0) {
            if (address + size > 65536 || base + address + size > UNO_FLASH_LIMIT)
                throw error('UNO_HEX_ADDRESS', 'Firmware vượt vùng chương trình Arduino Uno hoặc chạm vùng bootloader.');
            for (let index = 0; index < size; index++) {
                const target = base + address + index;
                if (present[target]) throw error('UNO_HEX_OVERLAP', 'Tệp HEX chứa các vùng dữ liệu chồng lên nhau.');
                present[target] = 1; memory[target] = record[index + 4]; count++;
                length = Math.max(length, target + 1);
            }
        } else if (type === 1) {
            if (size !== 0 || address !== 0) throw error('UNO_HEX_INVALID', 'Bản ghi kết thúc Intel HEX không hợp lệ.');
            ended = true;
        } else if (type === 2 || type === 4) {
            if (size !== 2 || address !== 0) throw error('UNO_HEX_INVALID', 'Địa chỉ mở rộng trong tệp HEX không hợp lệ.');
            base = (record[4] * 256 + record[5]) * (type === 2 ? 16 : 65536);
        } else if (type === 3 || type === 5) {
            if (size !== 4 || address !== 0 || record.slice(4, 8).some(byte => byte !== 0))
                throw error('UNO_HEX_ENTRY', 'Tệp HEX khai báo điểm chạy không phù hợp với Arduino Uno dùng ATmega328P.');
        } else throw error('UNO_HEX_RECORD', 'Loại bản ghi HEX này chưa được hỗ trợ cho Arduino Uno.');
    }
    if (!ended) throw error('UNO_HEX_EOF', 'Tệp HEX thiếu bản ghi kết thúc; không nạp tệp chưa hoàn chỉnh.');
    if (!count || !present[0] || !present[1] || (memory[0] === 255 && memory[1] === 255))
        throw error('UNO_HEX_RESET', 'Firmware thiếu mã khởi động tại địa chỉ đầu của Arduino Uno.');
    const pageCount = Math.ceil(length / UNO_PAGE_BYTES);
    return Object.freeze({ hex: text, bytes: memory.slice(0, pageCount * UNO_PAGE_BYTES), byteLength: length, addressedBytes: count, pageCount });
}

function bounded(promise, milliseconds, signal, timeoutError) {
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (callback, value) => {
            if (settled) return;
            settled = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel); callback(value);
        };
        const cancel = () => finish(reject, aborted());
        const timer = setTimeout(() => finish(reject, timeoutError), milliseconds);
        signal?.addEventListener('abort', cancel, { once: true });
        Promise.resolve(promise).then(value => finish(resolve, value), cause => finish(reject, cause));
        if (signal?.aborted) cancel();
    });
}
const pause = (milliseconds, signal) => bounded(new Promise(resolve => setTimeout(resolve, milliseconds)), milliseconds + 1000, signal,
    error('UNO_TIMEOUT', 'Thiết bị không phản hồi trong thời gian cho phép.'));

class SerialBytes {
    constructor() { this.bytes = []; this.waiter = null; this.failure = null; }
    push(value) {
        if (this.failure) return;
        if (!(value instanceof Uint8Array) || this.bytes.length + value.length > 8192) {
            this.fail(error('UNO_SERIAL_DATA', 'Cổng USB trả về dữ liệu không hợp lệ hoặc quá nhiều.')); return;
        }
        this.bytes.push(...value); this.wake();
    }
    clear() { this.bytes.length = 0; }
    fail(cause) { this.failure = cause; this.wake(); }
    wake() {
        const waiter = this.waiter;
        if (!waiter) return;
        if (this.failure) { this.waiter = null; waiter.reject(this.failure); }
        else if (this.bytes.length >= waiter.size) {
            this.waiter = null; waiter.resolve(Uint8Array.from(this.bytes.splice(0, waiter.size)));
        }
    }
    async read(size, milliseconds, signal) {
        checkAbort(signal);
        if (this.failure) throw this.failure;
        if (this.bytes.length >= size) return Uint8Array.from(this.bytes.splice(0, size));
        const pending = new Promise((resolve, reject) => { this.waiter = { size, resolve, reject }; });
        try { return await bounded(pending, milliseconds, signal, error('UNO_TIMEOUT', 'Bo không trả lời. Kiểm tra cáp dữ liệu, cổng đang chọn và bộ nạp chuẩn Uno.')); }
        finally { this.waiter = null; }
    }
}

/**
 * Open, reset and flash an already-granted ATmega328P Uno SerialPort. Every written
 * page is read back before returning {verified:true}. The port is closed on
 * both success and failure. A cancelled/failed flash never returns success.
 * onProgress({phase,loaded,total,page,pageCount}) reports bytes, not a verdict.
 */
export async function flashUno(port, hex, { signal, onProgress, responseTimeoutMs = 1500 } = {}) {
    const image = parseUnoHex(typeof hex === 'string' ? hex : hex?.hex);
    checkAbort(signal);
    if (!port || typeof port.open !== 'function' || typeof port.close !== 'function' || typeof port.setSignals !== 'function')
        throw error('UNO_PORT_INVALID', 'Chọn cổng USB của Arduino Uno trong trình duyệt hỗ trợ Web Serial.');
    if (port.readable || port.writable) throw error('UNO_PORT_BUSY', 'Cổng đang mở. Dừng Serial Monitor hoặc ứng dụng đang dùng cổng rồi thử lại.');
    if (!Number.isFinite(responseTimeoutMs) || responseTimeoutMs < 50 || responseTimeoutMs > 5000)
        throw error('UNO_TIMEOUT_INVALID', 'Thời gian chờ cổng USB không hợp lệ.');
    const notify = (phase, loaded = 0, page = 0) => {
        try { onProgress?.({ phase, loaded, total: image.bytes.length, page, pageCount: image.pageCount }); } catch { /* UI reporting cannot interrupt an active page write. */ }
    };
    let opened = false, reader, writer, pump, stopped = false, result, failure, closeFailure;
    const queue = new SerialBytes();
    try {
        notify('connecting');
        const opening = Promise.resolve(port.open({ baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', bufferSize: 65536 }));
        // SerialPort.open cannot be cancelled. If it completes after timeout or
        // abort, close that late connection instead of leaving it owned forever.
        opening.then(async () => { opened = true; if (stopped) await port.close(); }, () => {}).catch(() => {});
        await bounded(opening, 5000, signal,
            error('UNO_OPEN_TIMEOUT', 'Không mở được cổng USB trong thời gian cho phép.'));
        opened = true; checkAbort(signal);
        if (!port.readable || !port.writable) throw error('UNO_PORT_INVALID', 'Cổng USB không có luồng đọc/ghi.');
        reader = port.readable.getReader(); writer = port.writable.getWriter();
        pump = (async () => {
            try {
                while (!stopped) {
                    const { value, done } = await reader.read();
                    if (done) { if (!stopped) queue.fail(error('UNO_DISCONNECTED', 'Kết nối USB đã đóng trước khi nạp hoàn tất.')); return; }
                    if (value) queue.push(value);
                }
            } catch (cause) { if (!stopped) queue.fail(error('UNO_DISCONNECTED', 'Mất kết nối USB trong khi nạp. Hãy kiểm tra cáp và nạp lại.', cause)); }
        })();
        const command = async (payload, answerBytes = 0, timeout = responseTimeoutMs) => {
            checkAbort(signal);
            await bounded(writer.write(Uint8Array.from([...payload, 0x20])), timeout, signal,
                error('UNO_WRITE_TIMEOUT', 'Cổng USB không nhận dữ liệu nạp.'));
            const response = await queue.read(answerBytes + 2, timeout, signal);
            if (response[0] !== 0x14 || response[response.length - 1] !== 0x10)
                throw error('UNO_PROTOCOL', 'Bộ nạp của bo trả lời không đúng giao thức Arduino Uno đang hỗ trợ. Dừng nạp và kiểm tra loại bo.');
            return response.slice(1, -1);
        };
        let synced = false;
        for (let cycle = 0; cycle < 2 && !synced; cycle++) {
            notify('resetting');
            await bounded(port.setSignals({ dataTerminalReady: false, requestToSend: false }), responseTimeoutMs, signal, error('UNO_RESET', 'Không điều khiển được chân reset USB.'));
            await pause(50, signal);
            await bounded(port.setSignals({ dataTerminalReady: true, requestToSend: false }), responseTimeoutMs, signal, error('UNO_RESET', 'Không điều khiển được chân reset USB.'));
            await pause(250, signal);
            notify('syncing');
            for (let attempt = 0; attempt < 5 && !synced; attempt++) {
                checkAbort(signal); queue.clear();
                try { await command([0x30], 0, Math.min(responseTimeoutMs, 250)); synced = true; }
                catch (cause) {
                    if (signal?.aborted || !['UNO_TIMEOUT', 'UNO_PROTOCOL'].includes(cause?.code)) throw cause;
                    await pause(20, signal);
                }
            }
        }
        if (!synced) throw error('UNO_SYNC_FAILED', 'Chưa kết nối được bộ nạp chuẩn Arduino Uno. Kiểm tra cáp dữ liệu, đóng ứng dụng dùng cổng rồi thử lại. Bo cần ATmega328P và bootloader Uno Optiboot; Uno R4 cần bộ nạp khác.');
        notify('checking');
        const signature = Array.from(await command([0x75], 3), byte => byte.toString(16).padStart(2, '0')).join('');
        if (signature !== UNO_SIGNATURE) throw error('UNO_SIGNATURE_MISMATCH', 'Bo không trả về chữ ký chip ATmega328P mà bộ nạp Arduino Uno hỗ trợ. Firmware chưa được ghi.');
        await command([0x50]);
        for (let page = 0; page < image.pageCount; page++) {
            checkAbort(signal);
            const offset = page * UNO_PAGE_BYTES, address = offset / 2;
            notify('writing', offset, page + 1);
            checkAbort(signal);
            await command([0x55, address & 255, (address >> 8) & 255]);
            await command([0x64, 0, UNO_PAGE_BYTES, 0x46, ...image.bytes.slice(offset, offset + UNO_PAGE_BYTES)]);
            notify('verifying', offset, page + 1);
            await command([0x55, address & 255, (address >> 8) & 255]);
            const readback = await command([0x74, 0, UNO_PAGE_BYTES, 0x46], UNO_PAGE_BYTES);
            if (readback.some((byte, index) => byte !== image.bytes[offset + index]))
                throw error('UNO_VERIFY_FAILED', 'Dữ liệu đọc lại không khớp firmware. Chưa xác nhận nạp thành công; hãy kiểm tra cáp và nạp lại.');
            notify('verifying', offset + UNO_PAGE_BYTES, page + 1);
        }
        checkAbort(signal);
        await command([0x51]);
        result = { verified: true, signature, byteLength: image.byteLength, pagesWritten: image.pageCount };
    } catch (cause) {
        failure = cause instanceof UnoUploadError ? cause : error('UNO_SERIAL_FAILED', 'Không hoàn tất được thao tác cổng USB. Kiểm tra thiết bị và thử lại.', cause);
    } finally {
        stopped = true;
        queue.fail(failure || error('UNO_PORT_CLOSED', 'Cổng USB đã đóng.'));
        const cleanup = async action => {
            try { await bounded(Promise.resolve().then(action), 1000, undefined, error('UNO_CLOSE_TIMEOUT', 'Cổng USB chưa đóng xong.')); }
            catch (cause) { closeFailure ||= cause; }
        };
        if (reader) await cleanup(() => reader.cancel());
        if (pump) await cleanup(() => pump);
        try { reader?.releaseLock(); } catch (cause) { closeFailure ||= cause; }
        if (failure && writer?.abort) await cleanup(() => writer.abort(failure));
        try { writer?.releaseLock(); } catch (cause) { closeFailure ||= cause; }
        if (opened) await cleanup(() => port.close());
    }
    if (failure) throw failure;
    if (closeFailure) throw error('UNO_PORT_CLOSE', 'Firmware đã được kiểm tra nhưng cổng USB chưa đóng bình thường. Ngắt kết nối trước khi mở Serial Monitor.', closeFailure);
    notify('complete', image.bytes.length, image.pageCount);
    return result;
}
