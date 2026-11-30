import { packageFirmware, inspectFirmware } from './microbit-core.js';

self.onmessage = event => {
    const { operation, source, hex, runtime, boardId } = event.data || {};
    try {
        const result = operation === 'build' ? packageFirmware(source, runtime, boardId)
            : operation === 'validate' ? inspectFirmware(hex, runtime, boardId) : null;
        if (!result) throw Error('Thao tác đóng gói không hợp lệ.');
        self.postMessage({ ok: true, result });
    } catch (error) { self.postMessage({ ok: false, message: error?.message || 'Chưa đóng gói được chương trình MicroPython.' }); }
};
