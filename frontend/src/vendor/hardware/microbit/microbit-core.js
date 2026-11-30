import { MicropythonFsHex, getIntelHexDeviceMemInfo, MemoryMap } from './microbit-libs.js';

const LIMIT = 20 * 1024;
const encoder = new TextEncoder();
const fail = message => { throw new Error(message); };

function checkedHex(hex) {
    if (typeof hex !== 'string' || hex.length > 2 * 1024 * 1024 || hex.includes('\0')) fail('Tệp HEX không hợp lệ hoặc vượt 2 MiB.');
    const lines = hex.trim().split(/\r?\n/);
    if (lines.at(-1) !== ':00000001FF') fail('Tệp HEX chưa có bản ghi kết thúc hợp lệ.');
    let ended = false;
    for (const line of lines) {
        if (ended || !/^:[0-9a-fA-F]+$/.test(line) || line.length < 11 || line.length % 2 !== 1) fail('Bản ghi HEX không hợp lệ.');
        const bytes = Uint8Array.from(line.slice(1).match(/../g), value => parseInt(value, 16));
        if (bytes.length !== bytes[0] + 5 || bytes.reduce((sum, value) => sum + value, 0) % 256) fail('Checksum hoặc độ dài bản ghi HEX không đúng.');
        if (![0, 1, 4, 5].includes(bytes[3])) fail('Chỉ nhận Intel HEX MicroPython của đúng phiên bản bo.');
        if (bytes[3] === 1) { if (line.toUpperCase() !== ':00000001FF') fail('Bản ghi kết thúc HEX không đúng.'); ended = true; }
    }
    return MemoryMap.fromHex(hex);
}

function runtimeInfo(runtime, boardId) {
    const info = getIntelHexDeviceMemInfo(runtime);
    if (info.deviceVersion !== (boardId === 'microbit-v1' ? 'V1' : 'V2')) fail('Firmware nền không khớp loại micro:bit.');
    return info;
}

/** Reject modified runtime/UICR: uploaded HEX may change the filesystem only. */
export function inspectFirmware(hex, runtime, boardId) {
    const expected = runtimeInfo(runtime, boardId);
    const candidate = checkedHex(hex);
    const info = getIntelHexDeviceMemInfo(hex);
    if (info.deviceVersion !== expected.deviceVersion || info.uPyVersion !== expected.uPyVersion) fail('HEX không phải firmware MicroPython được hỗ trợ cho bo đang chọn.');
    const reference = MemoryMap.fromHex(runtime).paginate(4096);
    const pages = candidate.paginate(4096);
    const addresses = new Set([...reference.keys(), ...pages.keys()]);
    for (const address of addresses) {
        const stock = reference.get(address);
        const image = pages.get(address);
        for (let index = 0; index < 4096; index++) {
            const absolute = address + index;
            if (absolute >= expected.fsStartAddress && absolute < expected.fsEndAddress) continue;
            if (!stock && image) fail('HEX chứa vùng nhớ ngoài firmware và filesystem được hỗ trợ.');
            if ((stock?.[index] ?? 255) !== (image?.[index] ?? 255)) fail('HEX đã thay đổi firmware nền hoặc cấu hình bo. Hãy tạo lại từ mã MicroPython.');
        }
    }
    const filesystem = new MicropythonFsHex(runtime);
    const files = filesystem.importFilesFromIntelHex(hex);
    if (!files.includes('main.py')) fail('HEX chưa có chương trình main.py.');
    const source = filesystem.read('main.py');
    if (!source.trim() || encoder.encode(source).length > LIMIT) fail('Mã main.py cần có nội dung và không vượt 20 KiB.');
    return { hex, sourceBytes: encoder.encode(source).length, runtimeVersion: expected.uPyVersion, flashSize: expected.flashSize };
}

export function packageFirmware(source, runtime, boardId) {
    if (typeof source !== 'string' || !source.trim() || source.includes('\0') || encoder.encode(source).length > LIMIT) fail('Mã MicroPython cần có nội dung và không vượt 20 KiB.');
    runtimeInfo(runtime, boardId);
    const filesystem = new MicropythonFsHex(runtime);
    filesystem.write('main.py', source.replace(/\r\n/g, '\n'));
    const hex = filesystem.getIntelHex();
    return inspectFirmware(hex, runtime, boardId);
}
