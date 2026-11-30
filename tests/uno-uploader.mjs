import assert from 'node:assert/strict';
import { parseUnoHex, flashUno, UNO_FLASH_LIMIT, UNO_PAGE_BYTES } from '../frontend/src/modules/hardware/UnoUploader.js';

const record = (address, type, values = []) => {
    const bytes = [values.length, address >> 8, address & 255, type, ...values];
    bytes.push((-bytes.reduce((sum, byte) => sum + byte, 0)) & 255);
    return ':' + bytes.map(byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
};
const eof = record(0, 1);
const hex = (bytes, address = 0) => {
    const rows = [];
    for (let offset = 0; offset < bytes.length; offset += 16) rows.push(record(address + offset, 0, Array.from(bytes.slice(offset, offset + 16))));
    return [...rows, eof].join('\n');
};
const firmware = Uint8Array.from({ length: 301 }, (_, index) => index % 251);
const firmwareHex = hex(firmware);

// The format parser rejects ambiguity and cannot reach Optiboot's flash pages.
{
    const image = parseUnoHex(firmwareHex.replaceAll('\n', '\r\n'));
    assert.equal(image.byteLength, 301); assert.equal(image.addressedBytes, 301); assert.equal(image.pageCount, 3);
    assert.deepEqual(image.bytes.slice(0, 301), firmware);
    assert.ok(image.bytes.slice(301).every(byte => byte === 255));
    const sparse = [record(0, 0, [0x0c, 0x94]), record(0x100, 0, [3, 4]), eof].join('\n');
    assert.ok(parseUnoHex(sparse).bytes.slice(2, 0x100).every(byte => byte === 255), 'unwritten gaps have erased flash values');
    assert.deepEqual(parseUnoHex([record(0, 4, [0, 0]), record(0, 2, [0, 0]), record(0, 5, [0, 0, 0, 0]), record(0, 3, [0, 0, 0, 0]), firmwareHex].join('\n')).bytes, image.bytes);
    const reject = (text, code) => assert.throws(() => parseUnoHex(text), cause => cause.code === code);
    reject(firmwareHex.slice(0, -1) + '0', 'UNO_HEX_CHECKSUM');
    reject(record(0, 0, [0, 1]), 'UNO_HEX_EOF');
    reject([record(0, 0, [0, 1]), eof, eof].join('\n'), 'UNO_HEX_AFTER_EOF');
    reject([record(0, 0, [0, 1]), record(1, 0, [1]), eof].join('\n'), 'UNO_HEX_OVERLAP');
    reject([record(0, 0, [0, 1]), record(UNO_FLASH_LIMIT, 0, [42]), eof].join('\n'), 'UNO_HEX_ADDRESS');
    reject([record(0, 4, [0, 1]), record(0, 0, [0, 1]), eof].join('\n'), 'UNO_HEX_ADDRESS');
    reject([record(0, 2, [0x10, 0]), record(0, 0, [0, 1]), eof].join('\n'), 'UNO_HEX_ADDRESS');
    reject([record(0, 0, [0, 1]), record(0, 5, [0, 0, 0, 1]), eof].join('\n'), 'UNO_HEX_ENTRY');
    reject([record(0, 6), eof].join('\n'), 'UNO_HEX_RECORD');
    reject(hex([0, 1], 128), 'UNO_HEX_RESET');
    reject(hex([255, 255]), 'UNO_HEX_RESET');
    reject('not Intel HEX', 'UNO_HEX_INVALID');
    reject('A'.repeat(262145), 'UNO_HEX_INVALID');
    assert.equal(parseUnoHex(hex(Uint8Array.from({length:UNO_FLASH_LIMIT}, (_, index) => index & 255))).bytes.length, UNO_FLASH_LIMIT);
}

// This independent STK500v1 peer models flash memory and command framing. It
// does not claim to validate USB drivers, DTR electronics or physical hardware.
class BootloaderPort {
    constructor(options = {}) {
        this.options = options; this.readable = null; this.writable = null;
        this.flash = new Uint8Array(32768).fill(0xa5);
        this.commands = []; this.signals = []; this.wordAddress = 0; this.closed = false; this.programmed = 0; this.openCount = 0;
    }
    async open(configuration) {
        this.openCount++; this.configuration = configuration;
        if (this.options.lateOpen) await new Promise(resolve => setTimeout(resolve, this.options.lateOpen));
        this.readable = new ReadableStream({ start: controller => { this.controller = controller; }, cancel: () => { this.cancelled = true; } });
        this.writable = new WritableStream({ write: packet => this.accept(Array.from(packet)), abort: () => { this.aborted = true; } });
    }
    async setSignals(value) { this.signals.push(value); }
    async close() {
        assert.ok(!this.readable?.locked && !this.writable?.locked, 'uploader releases both stream locks before closing');
        this.closed = true; this.readable = this.writable = null;
    }
    send(bytes) {
        // Responses are fragmented as they are over a real serial transport.
        for (const byte of bytes) this.controller.enqueue(Uint8Array.of(byte));
    }
    accept(packet) {
        assert.equal(packet.at(-1), 0x20, 'every command has CRC_EOP');
        const command = packet[0]; this.commands.push(packet);
        const reply = payload => this.send([0x14, ...payload, 0x10]);
        switch (command) {
            case 0x30:
                if (this.options.dropSync > 0) { this.options.dropSync--; return; }
                reply([]); break;
            case 0x75:
                if (this.options.disconnectSignature) { this.controller.error(Error('Device unplugged')); return; }
                if (this.options.holdSignature) return;
                if (this.options.badSignatureAck) { this.send([0x14,0x1e,0x95,0x0f,0x11]); return; }
                reply(this.options.signature || [0x1e, 0x95, 0x0f]); break;
            case 0x50: reply([]); break;
            case 0x55:
                this.wordAddress = packet[1] + packet[2] * 256; reply([]); break;
            case 0x64: {
                const length = packet[1] * 256 + packet[2];
                assert.equal(length, 128); assert.equal(packet[3], 0x46); assert.equal(packet.length, length + 5);
                const address = this.wordAddress * 2;
                assert.ok(address + length <= 0x7e00, 'application upload cannot write bootloader');
                this.flash.fill(255, address, address + length);
                this.flash.set(packet.slice(4, -1), address); this.programmed++; reply([]); break;
            }
            case 0x74: {
                const length = packet[1] * 256 + packet[2]; assert.equal(packet[3], 0x46);
                const bytes = this.flash.slice(this.wordAddress * 2, this.wordAddress * 2 + length);
                if (this.options.corruptReadback) bytes[17] ^= 1;
                if (this.options.partialReadback) { this.send([0x14,...bytes.slice(0,63)]); return; }
                reply(bytes); break;
            }
            case 0x51: this.leftProgramming = true; reply([]); break;
            default: assert.fail('Unexpected command ' + command.toString(16));
        }
    }
}

{
    const port = new BootloaderPort({dropSync: 1}); const progress = [];
    const result = await flashUno(port, firmwareHex, {onProgress:event=>progress.push(event)});
    assert.deepEqual(result, {verified:true,signature:'1e950f',byteLength:301,pagesWritten:3});
    assert.equal(port.configuration.baudRate,115200);
    assert.equal(port.signals[0].dataTerminalReady,false); assert.equal(port.signals[1].dataTerminalReady,true);
    assert.deepEqual(port.flash.slice(0,301),firmware);
    assert.ok(port.flash.slice(301,384).every(byte=>byte===255));
    assert.ok(port.flash.slice(0x7e00).every(byte=>byte===0xa5),'bootloader memory stays untouched');
    assert.equal(port.programmed,3); assert.equal(port.leftProgramming,true); assert.equal(port.closed,true);
    assert.ok(port.commands.findIndex(command=>command[0]===0x75)<port.commands.findIndex(command=>command[0]===0x64),'MCU signature is read before the first flash page');
    assert.equal(progress.at(-1).phase,'complete'); assert.equal(progress.at(-1).loaded,384);
    assert.equal(port.commands.filter(command=>command[0]===0x74).length,3,'every programmed page is independently read back');
}

{
    const parsed = parseUnoHex(firmwareHex); parsed.bytes.fill(0);
    const port = new BootloaderPort(); await flashUno(port,parsed);
    assert.deepEqual(port.flash.slice(0,301),firmware,'a mutated parsed byte buffer cannot bypass original HEX validation');
}

for (const [options, code] of [
    [{signature:[0x1e,0x98,0x01]},'UNO_SIGNATURE_MISMATCH'],
    [{corruptReadback:true},'UNO_VERIFY_FAILED'],
    [{holdSignature:true},'UNO_TIMEOUT'],
    [{disconnectSignature:true},'UNO_DISCONNECTED'],
    [{badSignatureAck:true},'UNO_PROTOCOL'],
    [{partialReadback:true},'UNO_TIMEOUT'],
    [{dropSync:20},'UNO_SYNC_FAILED'],
]) {
    const port = new BootloaderPort(options), phases = [];
    await assert.rejects(flashUno(port,firmwareHex,{responseTimeoutMs:70,onProgress:event=>phases.push(event.phase)}),cause=>cause.code===code);
    assert.equal(port.closed,true); assert.ok(!phases.includes('complete'));
    if(code==='UNO_SIGNATURE_MISMATCH') assert.equal(port.programmed,0,'wrong chips are never programmed');
    assert.ok(!port.leftProgramming,'failed verification/connection never reports leaving a valid upload');
}

{
    const controller = new AbortController(), port = new BootloaderPort();
    await assert.rejects(flashUno(port,firmwareHex,{signal:controller.signal,onProgress:event=>{
        if(event.phase==='verifying'&&event.loaded===UNO_PAGE_BYTES)controller.abort();
    }}),cause=>cause.code==='REQUEST_ABORTED');
    assert.equal(port.programmed,1,'cancellation stops before programming another page');
    assert.equal(port.closed,true); assert.ok(!port.leftProgramming);
}
{
    const controller = new AbortController(), port = new BootloaderPort({holdSignature:true});
    const pending = flashUno(port,firmwareHex,{signal:controller.signal,onProgress:event=>{
        if(event.phase==='checking')setTimeout(()=>controller.abort(),10);
    }});
    await assert.rejects(pending,cause=>cause.code==='REQUEST_ABORTED');
    assert.equal(port.programmed,0); assert.equal(port.closed,true);
}
{
    const port = new BootloaderPort();
    await assert.rejects(flashUno(port,'wrong firmware'),cause=>cause.code==='UNO_HEX_INVALID');
    assert.equal(port.openCount,0,'bad firmware is rejected before opening/resetting the device');
    const controller = new AbortController(); controller.abort();
    await assert.rejects(flashUno(port,firmwareHex,{signal:controller.signal}),cause=>cause.code==='REQUEST_ABORTED');
    assert.equal(port.openCount,0);
}
{
    const controller = new AbortController(),port = new BootloaderPort({lateOpen:50});
    const pending = flashUno(port,firmwareHex,{signal:controller.signal});
    setTimeout(()=>controller.abort(),5);
    await assert.rejects(pending,cause=>cause.code==='REQUEST_ABORTED');
    await new Promise(resolve=>setTimeout(resolve,80));
    assert.equal(port.closed,true,'a connection that opens after cancellation is closed as soon as it arrives');
}
{
    const port = new BootloaderPort(); await port.open({});
    await assert.rejects(flashUno(port,firmwareHex),cause=>cause.code==='UNO_PORT_BUSY');
    assert.equal(port.openCount,1); await port.close();
}

console.log('PASS Uno HEX validation, 115200 reset/sync, signature guard, STK500 page programming/readback, cancellation/disconnect/late-open cleanup; host bootloader model only');
