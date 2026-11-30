import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { buildMicrobitHex, validateMicrobitHex, flashMicrobit, clearMicrobitUploadCache, MICROBIT_SOURCE_BYTES } from '../frontend/src/modules/hardware/MicrobitUploader.js';
import { MicropythonFsHex } from '../frontend/src/vendor/hardware/microbit/microbit-libs.js';

const assetBase=new URL('../frontend/src/vendor/hardware/microbit/',import.meta.url);
const provenance=JSON.parse(fs.readFileSync(new URL('manifest.json',assetBase),'utf8'));
for(const [name,expected] of Object.entries(provenance.files)) {
    assert.equal(createHash('sha256').update(fs.readFileSync(new URL(name,assetBase))).digest('hex'),expected,`vendored bytes must match provenance: ${name}`);
}
globalThis.fetch=async url=>{
    const resolved=new URL(url);
    assert.equal(resolved.protocol,'file:','Tests must not fetch any live provider or firmware');
    assert.ok(resolved.href.startsWith(assetBase.href));
    const bytes=fs.readFileSync(resolved);
    return {ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
};
const source='from microbit import *\n# kiểm thử nguồn UTF-8\ndisplay.show(Image.HEART)\n';
const images={};
for(const boardId of ['microbit-v1','microbit-v2']){
    const progress=[];const image=await buildMicrobitHex(source,{boardId,onProgress:event=>progress.push(event)});
    assert.equal(image.boardId,boardId);assert.equal(image.sourceBytes,new TextEncoder().encode(source).length);
    const stock=fs.readFileSync(new URL('runtime/'+(boardId==='microbit-v1'?'micropython-v1-1.1.1.hex':'micropython-v2-2.1.2.hex'),assetBase),'utf8');
    const filesystem=new MicropythonFsHex(stock);filesystem.importFilesFromIntelHex(image.hex);
    assert.equal(filesystem.read('main.py'),source,'actual official filesystem must preserve the full source');
    assert.equal((await validateMicrobitHex(image.hex,{boardId})).sha256,image.sha256);
    assert.ok(image.hex.endsWith(':00000001FF\n'));assert.equal(progress.at(-1).stage,'built');
    images[boardId]=image;
}
await assert.rejects(buildMicrobitHex('',{boardId:'microbit-v1'}),{code:'SOURCE_INVALID'});
await assert.rejects(buildMicrobitHex('x'.repeat(MICROBIT_SOURCE_BYTES+1),{boardId:'microbit-v1'}),{code:'SOURCE_INVALID'});
await assert.rejects(buildMicrobitHex(source,{boardId:'unknown'}),{code:'BOARD_UNSUPPORTED'});
await assert.rejects(validateMicrobitHex(images['microbit-v1'],{boardId:'microbit-v2'}),{code:'HEX_INVALID'});
await assert.rejects(validateMicrobitHex(images['microbit-v2'].hex.replace(':00000001FF\n',''),{boardId:'microbit-v2'}),{code:'HEX_INVALID'});
await assert.rejects(validateMicrobitHex(':00000001FF\n',{boardId:'microbit-v1'}),{code:'HEX_INVALID'});
const records=images['microbit-v2'].hex.trim().split('\n');
const change=records.findIndex(record=>parseInt(record.slice(7,9),16)===0);
const bytes=Uint8Array.from(records[change].slice(1).match(/../g),value=>parseInt(value,16));
bytes[4]^=1;bytes[bytes.length-1]=(256-bytes.subarray(0,-1).reduce((sum,value)=>sum+value,0)%256)%256;
records[change]=':'+Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('').toUpperCase();
await assert.rejects(validateMicrobitHex({hex:records.join('\n')+'\n',boardId:'microbit-v2',sha256:images['microbit-v2'].sha256},{boardId:'microbit-v2'}),{code:'HEX_INVALID'},'valid HEX checksum must not permit modified runtime vectors');
const aborted=new AbortController();aborted.abort();
await assert.rejects(buildMicrobitHex(source,{boardId:'microbit-v1',signal:aborted.signal}),{code:'UPLOAD_CANCELLED'});

// Exercise the actual vendored USB transport, CMSIS-DAP register operations,
// DAPLink UID detection and our full-flash stream against a device host model.
// This is not a physical-board claim. GPS/simulator code is not involved.
class UsbModel {
    constructor(version,{wrongGeometry=false,failWrite=false,closeStatus=0,earlyEof=false,noUid=false,onWrite}={}){
        this.vendorId=0x0d28;this.productId=0x0204;this.opened=false;this.version=version;
        // Deliberately wrong/anonymized browser serial: detection must use DAP UID.
        this.serialNumber='9900'+'0'.repeat(44);
        this.geometry=wrongGeometry?1024:version==='V1'?1024:4096;
        this.pages=version==='V1'?256:128;this.commands=[];this.firmware=[];
        Object.assign(this,{failWrite,closeStatus,earlyEof,noUid,onWrite});
        this.configuration={interfaces:[{interfaceNumber:4,alternates:[{interfaceClass:255,endpoints:version==='V1'?[]:[{direction:'in',endpointNumber:2},{direction:'out',endpointNumber:1}]}]}]};
    }
    async open(){this.opened=true;}
    async close(){this.opened=false;this.closed=true;}
    async selectConfiguration(){}
    async claimInterface(number){assert.equal(number,4);}
    response(packet){
        assert.ok(this.opened);const bytes=new Uint8Array(packet);const command=bytes[0];this.commands.push(command);
        if(command===0x05){
            const count=bytes[2];const reads=[];const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
            for(let i=0;i<count;i++){
                const at=3+i*5,request=bytes[at],read=Boolean(request&2),ap=Boolean(request&1),register=request&12;
                if(!read&&ap&&register===4)this.tar=view.getUint32(at+1,true);
                if(read){
                    let value=0;
                    if(!ap&&register===4)value=0xa0000000;
                    else if(!ap&&register===0)value=0x2ba01477;
                    else if(ap&&register===12)value=this.tar===0x10000010?this.geometry:this.tar===0x10000014?this.pages:this.tar===0x10000064?0x1234:0;
                    reads.push(value);
                }
            }
            const result=new Uint8Array(3+reads.length*4);result.set([command,count,1]);
            reads.forEach((value,index)=>new DataView(result.buffer).setUint32(3+index*4,value,true));return result;
        }
        if(command===0x80){if(this.noUid)return new Uint8Array([command,0]);const uid=new TextEncoder().encode((this.version==='V1'?'9901':'9906')+'0'.repeat(44));return new Uint8Array([command,uid.length,...uid]);}
        if(command===0x8c){
            const data=bytes.subarray(2,2+bytes[1]);this.firmware.push(...data);this.onWrite?.();
            return new Uint8Array([command,this.failWrite?5:this.earlyEof?18:0]);
        }
        if(command===0x8b)return new Uint8Array([command,this.closeStatus]);
        return new Uint8Array([command,command===2?1:0]);
    }
    async transferOut(endpoint,data){assert.equal(endpoint,1);this.next=this.response(data);return {status:'ok',bytesWritten:data.byteLength};}
    async transferIn(endpoint){assert.equal(endpoint,2);return {status:'ok',data:new DataView(this.next.buffer)};}
    async controlTransferOut(setup,data){assert.equal(setup.index,4);this.next=this.response(data);return {status:'ok',bytesWritten:data.byteLength};}
    async controlTransferIn(setup){assert.equal(setup.index,4);return {status:'ok',data:new DataView(this.next.buffer)};}
}
for(const boardId of ['microbit-v1','microbit-v2']){
    const device=new UsbModel(boardId==='microbit-v1'?'V1':'V2');const events=[];
    const result=await flashMicrobit(device,images[boardId],{boardId,onProgress:event=>events.push(event)});
    assert.equal(result.transportAcknowledged,true);assert.equal(result.verification,'daplink-close-acknowledged');
    assert.equal(new TextDecoder().decode(new Uint8Array(device.firmware)),images[boardId].hex,'every HEX byte must reach DAPLink in order');
    assert.ok(device.commands.includes(0x80),'must read actual DAPLink UID');
    assert.deepEqual(device.commands.filter(command=>[0x8a,0x8b,0x89].includes(command)),[0x8a,0x8b,0x89]);
    assert.equal(device.opened,false);assert.equal(events.at(-1).stage,'acknowledged');
}
const wrong=new UsbModel('V1');
await assert.rejects(flashMicrobit(wrong,images['microbit-v2'],{boardId:'microbit-v2'}),{code:'BOARD_MISMATCH'});
assert.ok(!wrong.commands.includes(0x8a),'wrong physical board must be rejected before opening a flash session');
assert.equal(wrong.opened,false);
const geometry=new UsbModel('V2',{wrongGeometry:true});
await assert.rejects(flashMicrobit(geometry,images['microbit-v2'],{boardId:'microbit-v2'}),{code:'BOARD_MISMATCH'});
const noUid=new UsbModel('V2',{noUid:true});
await assert.rejects(flashMicrobit(noUid,images['microbit-v2'],{boardId:'microbit-v2'}),{code:'BOARD_UNVERIFIED'});
assert.ok(!noUid.commands.includes(0x8a),'USB serial text alone cannot authorize firmware selection');
for(const [options,code] of [[{failWrite:true},'FLASH_WRITE_FAILED'],[{closeStatus:7},'FLASH_CLOSE_FAILED'],[{earlyEof:true},'FLASH_INCOMPLETE']]){
    const device=new UsbModel('V2',options);const events=[];
    await assert.rejects(flashMicrobit(device,images['microbit-v2'],{boardId:'microbit-v2',onProgress:event=>events.push(event)}),{code});
    assert.equal(device.opened,false);assert.ok(!events.some(event=>event.stage==='acknowledged'),'failed flash must never report success');
}
const cancel=new AbortController();const device=new UsbModel('V2',{onWrite:()=>cancel.abort()});
await assert.rejects(flashMicrobit(device,images['microbit-v2'],{boardId:'microbit-v2',signal:cancel.signal}),{code:'UPLOAD_CANCELLED'});
assert.equal(device.opened,false);
const stalled=new UsbModel('V2');
const originalTransfer=stalled.transferIn.bind(stalled);
stalled.transferIn=async endpoint=>stalled.commands.at(-1)===0x8a?new Promise(()=>{}):originalTransfer(endpoint);
await assert.rejects(flashMicrobit(stalled,images['microbit-v2'],{boardId:'microbit-v2'}),{code:'UPLOAD_TIMEOUT'});
assert.equal(stalled.opened,false,'timed-out USB transfer must close device');
const delayed=new UsbModel('V2');const delayedProgress=[];
const readNormally=delayed.transferIn.bind(delayed),closeNormally=delayed.close.bind(delayed);
let releaseWrite;
delayed.transferIn=async endpoint=>{
    if(delayed.commands.at(-1)===0x8c&&!releaseWrite){
        const response=delayed.next;
        return new Promise(resolve=>{releaseWrite=()=>resolve({status:'ok',data:new DataView(response.buffer)});});
    }
    return readNormally(endpoint);
};
delayed.close=async()=>new Promise(()=>{});
await assert.rejects(flashMicrobit(delayed,images['microbit-v2'],{boardId:'microbit-v2',timeoutMs:20,onProgress:event=>delayedProgress.push(event)}),{code:'UPLOAD_TIMEOUT'});
assert.ok(releaseWrite,'test must reach an in-flight flash write');
const writesAtDeadline=delayed.commands.filter(command=>command===0x8c).length;
delayed.close=closeNormally;releaseWrite();await new Promise(resolve=>setTimeout(resolve,25));
assert.equal(delayed.commands.filter(command=>command===0x8c).length,writesAtDeadline,'late USB acknowledgement must not restart writes after the operation deadline, even when device.close hung');
assert.ok(!delayedProgress.some(event=>event.stage==='acknowledged'));
await delayed.close();
const originalDigest=crypto.subtle.digest;
let releaseDigest;
crypto.subtle.digest=function(...args){return new Promise((resolve,reject)=>{releaseDigest=()=>originalDigest.apply(this,args).then(resolve,reject);});};
try {
    const late=buildMicrobitHex(source+'# owner changed\n',{boardId:'microbit-v1'});
    while(!releaseDigest)await new Promise(resolve=>setTimeout(resolve,0));
    clearMicrobitUploadCache();releaseDigest();
    await assert.rejects(late,{code:'UPLOAD_CANCELLED'},'clearing owner scope must also invalidate in-flight digest/cache completion');
}finally{crypto.subtle.digest=originalDigest;}
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new Uint8Array([0]).buffer});
const fresh=await import('../frontend/src/modules/hardware/MicrobitUploader.js?integrity-test');
await assert.rejects(fresh.buildMicrobitHex(source,{boardId:'microbit-v1'}),{code:'RUNTIME_INTEGRITY'});
globalThis.fetch=originalFetch;
console.log('PASS micro:bit V1/V2 official runtime packaging, UTF-8 roundtrip, immutable runtime/HEX validation, real CMSIS-DAP transport host-model flash, UID/geometry mismatch, write/close failure, cancellation and local integrity. Physical boards remain untested.');
