const BASE = new URL('../../vendor/hardware/microbit/', import.meta.url);
const encoder = new TextEncoder();
export const MICROBIT_USB_FILTERS = Object.freeze([{ vendorId: 0x0d28, productId: 0x0204 }]);
export const MICROBIT_SOURCE_BYTES = 20 * 1024;
const CONFIG = Object.freeze({
    'microbit-v1': { file:'micropython-v1-1.1.1.hex',sha256:'d3686e669677d456ece9d206a44b8acbe73ddf73e1a3211ff89b93972b953152',version:'V1',pageSize:1024,flashSize:262144 },
    'microbit-v2': { file:'micropython-v2-2.1.2.hex',sha256:'66fae07b71777e9e3a6b5122a27930b24cc0be5002ab9a67e92494c54a1645ef',version:'V2',pageSize:4096,flashSize:524288 },
});
const runtimes = new Map(), validated = new Map(), busyDevices = new WeakSet();
let cacheEpoch = 0;
/** Clear learner firmware cache when the host changes owner; stock runtimes are public. */
export function clearMicrobitUploadCache() { cacheEpoch++; validated.clear(); }
export class MicrobitUploadError extends Error {
    constructor(code, message, cause) { super(message); this.name='MicrobitUploadError';this.code=code;if(cause)this.cause=cause; }
}
const error = (code,message,cause) => new MicrobitUploadError(code,message,cause);
const cancelled = () => error('UPLOAD_CANCELLED','Đã dừng thao tác. Nếu đang ghi firmware, hãy nạp lại bản đầy đủ trước khi sử dụng bo.');
const check = signal => { if(signal?.aborted)throw signal.reason instanceof MicrobitUploadError?signal.reason:cancelled(); };
const configuration = boardId => { if(!Object.hasOwn(CONFIG,boardId))throw error('BOARD_UNSUPPORTED','Chọn micro:bit V1 hoặc V2.');return CONFIG[boardId]; };
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),value=>value.toString(16).padStart(2,'0')).join('');

function bounded(operation,{signal,timeout=30000,onCancel}={}) {
    check(signal);
    return new Promise((resolve,reject)=>{
        let settled=false;
        const finish=(callback,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);callback(value);};
        const abort=()=>{const reason=signal.reason instanceof MicrobitUploadError?signal.reason:cancelled();finish(reject,reason);onCancel?.(reason);};
        const timer=setTimeout(()=>{const reason=error('UPLOAD_TIMEOUT','Thiết bị hoặc quá trình đóng gói phản hồi quá lâu. Hãy kiểm tra kết nối rồi thử lại.');finish(reject,reason);onCancel?.(reason);},timeout);
        signal?.addEventListener('abort',abort,{once:true});
        Promise.resolve().then(operation).then(value=>finish(resolve,value),reason=>finish(reject,reason));
    });
}

async function loadRuntime(boardId,signal) {
    const config=configuration(boardId);check(signal);
    if(runtimes.has(boardId))return runtimes.get(boardId);
    const response=await fetch(new URL('runtime/'+config.file,BASE),{signal,cache:'force-cache',credentials:'omit'});
    if(!response.ok)throw error('RUNTIME_UNAVAILABLE','Chưa tải được firmware micro:bit. Kiểm tra kết nối rồi thử lại.');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length>2*1024*1024||await digest(bytes)!==config.sha256)throw error('RUNTIME_INTEGRITY','Firmware nền không đúng bản đã kiểm tra. Hãy tải lại trang.');
    check(signal);const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);runtimes.set(boardId,text);return text;
}

async function runBuild(operation,input,signal) {
    if(typeof Worker==='function') {
        const worker=new Worker(new URL('build-worker.js',BASE),{type:'module'});
        try {return await bounded(()=>new Promise((resolve,reject)=>{
            worker.onmessage=event=>event.data?.ok?resolve(event.data.result):reject(error('HEX_INVALID',event.data?.message||'Chưa tạo được HEX hợp lệ.'));
            worker.onerror=()=>reject(error('BUILD_WORKER_FAILED','Chưa mở được bộ đóng gói MicroPython. Hãy tải lại trang.'));
            worker.postMessage({operation,...input});
        }),{signal,onCancel:()=>worker.terminate()});}finally{worker.terminate();}
    }
    const core=await import(new URL('microbit-core.js',BASE));check(signal);
    return operation==='build'?core.packageFirmware(input.source,input.runtime,input.boardId):core.inspectFirmware(input.hex,input.runtime,input.boardId);
}

async function resultFor(hex,info,boardId,epoch,signal) {
    const sha256=await digest(encoder.encode(hex));
    check(signal);if(epoch!==cacheEpoch)throw cancelled();
    const result=Object.freeze({boardId,hex,fileName:boardId+'-main.hex',sourceBytes:info.sourceBytes,runtimeVersion:info.runtimeVersion,flashSize:info.flashSize,sha256});
    if(validated.size>=4)validated.delete(validated.keys().next().value);
    validated.set(boardId+':'+sha256,result);return result;
}

export async function buildMicrobitHex(source,{boardId,signal,onProgress}={}) {
    const epoch=cacheEpoch;
    configuration(boardId);check(signal);
    if(typeof source!=='string'||!source.trim()||source.includes('\0')||encoder.encode(source).length>MICROBIT_SOURCE_BYTES)throw error('SOURCE_INVALID','Mã MicroPython cần có nội dung và không vượt 20 KiB.');
    onProgress?.({stage:'runtime',progress:0});
    try {const runtime=await loadRuntime(boardId,signal);check(signal);onProgress?.({stage:'packaging',progress:.3});
        const info=await runBuild('build',{source,runtime,boardId},signal);check(signal);const result=await resultFor(info.hex,info,boardId,epoch,signal);check(signal);onProgress?.({stage:'built',progress:1});return result;
    }catch(cause){if(cause instanceof MicrobitUploadError)throw cause;if(signal?.aborted)throw cancelled();throw error('BUILD_FAILED',cause?.message||'Chưa tạo được firmware MicroPython.',cause);}
}

/** Only intact, supported MicroPython runtimes with an editable filesystem. */
export async function validateMicrobitHex(value,{boardId,signal,onProgress}={}) {
    const epoch=cacheEpoch;
    configuration(boardId);check(signal);
    const hex=typeof value==='string'?value:value?.hex;
    if(typeof hex!=='string'||hex.length>2*1024*1024)throw error('HEX_INVALID','Chọn tệp Intel HEX MicroPython hợp lệ, không vượt 2 MiB.');
    const sha256=await digest(encoder.encode(hex));check(signal);if(epoch!==cacheEpoch)throw cancelled();
    const cached=validated.get(boardId+':'+sha256);if(cached)return cached;
    try {onProgress?.({stage:'validating',progress:0});const runtime=await loadRuntime(boardId,signal);const info=await runBuild('validate',{hex,runtime,boardId},signal);check(signal);return await resultFor(hex,info,boardId,epoch,signal);
    }catch(cause){if(cause instanceof MicrobitUploadError)throw cause;if(signal?.aborted)throw cancelled();throw error('HEX_INVALID',cause?.message||'HEX không khớp firmware của bo được chọn.',cause);}
}

/** The caller obtains USBDevice through a user-initiated browser picker. */
export async function flashMicrobit(device,value,{boardId,signal:externalSignal,onProgress,timeoutMs=240000}={}) {
    const epoch=cacheEpoch;
    const config=configuration(boardId);check(externalSignal);
    if(!device||device.vendorId!==0x0d28||device.productId!==0x0204)throw error('USB_DEVICE_UNSUPPORTED','Chọn đúng thiết bị micro:bit DAPLink.');
    if(busyDevices.has(device))throw error('DEVICE_BUSY','Bo này đang có thao tác nạp. Hãy chờ hoặc hủy lượt hiện tại.');
    busyDevices.add(device);
    const controller=new AbortController(),signal=controller.signal;
    const forwardAbort=()=>controller.abort(externalSignal.reason);
    externalSignal?.addEventListener('abort',forwardAbort,{once:true});
    if(externalSignal?.aborted)forwardAbort();
    let wrapper,opened=false,flashOpen=false;
    const closeDevice=()=>{if(device.opened)void device.close().catch(()=>{});};
    const abortOperation=reason=>{if(!signal.aborted)controller.abort(reason);closeDevice();};
    const checkCurrent=()=>{check(signal);if(epoch!==cacheEpoch)throw cancelled();};
    const send=async(command,data)=>{checkCurrent();return bounded(()=>wrapper.adi.dap.send(command,data),{signal,timeout:4000,onCancel:abortOperation});};
    const status=async(command,data)=>{const response=await send(command,data);if(response.byteLength<2)throw error('DAP_INVALID_RESPONSE','Phản hồi DAPLink thiếu trạng thái xác nhận.');return response.getUint8(1);};
    const notify=(stage,progress)=>onProgress?.({stage,progress});
    try {
        const firmware=await validateMicrobitHex(value,{boardId,signal});checkCurrent();
        const {USBDeviceWrapper}=await import(new URL('microbit-libs.js',BASE));check(signal);
        wrapper=new USBDeviceWrapper(device,{log(){},error(){},event(){}});
        const operation=async()=>{
            notify('connecting',0);
            const info=await bounded(()=>wrapper.reconnect(),{signal,timeout:15000,onCancel:abortOperation});opened=true;checkCurrent();
            // Require the DAPLink vendor UID as well as SWD geometry. Browser
            // USB serial descriptors may be anonymized; never guess from them.
            const uniqueId=await send(0x80);
            const uidLength=uniqueId.byteLength>1?uniqueId.getUint8(1):0;
            const uid=uidLength>=4&&uidLength<=uniqueId.byteLength-2?new TextDecoder().decode(new Uint8Array(uniqueId.buffer,uniqueId.byteOffset+2,uidLength)):'';
            const prefix=uid.slice(0,4).toLowerCase();
            const actualVersion=['9900','9901'].includes(prefix)?'V1':['9903','9904','9905','9906'].includes(prefix)?'V2':null;
            if(!actualVersion)throw error('BOARD_UNVERIFIED','Chưa đọc được mã bo từ DAPLink. Cập nhật firmware giao tiếp hoặc tải HEX và chép vào ổ MICROBIT.');
            if(actualVersion!==config.version||info.boardSerialInfo.id.toBoardVersion()!==config.version||info.pageSize!==config.pageSize||info.pageSize*info.numPages!==config.flashSize)throw error('BOARD_MISMATCH','Bo đang kết nối không đúng phiên bản đã chọn. Dừng nạp và chọn lại V1/V2.');
            if(await status(0x8a,new Uint8Array([1,0,0,0]))!==0)throw error('FLASH_OPEN_FAILED','DAPLink chưa chấp nhận mở lượt ghi firmware.');
            flashOpen=true;
            const bytes=encoder.encode(firmware.hex);let written=0;
            while(written<bytes.length){
                checkCurrent();const page=bytes.subarray(written,Math.min(written+62,bytes.length));const packet=new Uint8Array(page.length+1);packet[0]=page.length;packet.set(page,1);
                const response=await status(0x8c,packet);written+=page.length;
                // DAPLink V1 may report ERROR_ERASE_SECTOR (16) late in a
                // successful stream; official connection1.0.3 permits it.
                if(![0,18,19].includes(response)&&!(config.version==='V1'&&response===16))throw error('FLASH_WRITE_FAILED','DAPLink báo lỗi khi ghi chương trình. Hãy nạp lại bản đầy đủ.');
                if(response===18&&written<bytes.length)throw error('FLASH_INCOMPLETE','Thiết bị kết thúc trước khi nhận đủ firmware. Chưa xác nhận nạp xong.');
                if(written===bytes.length||written%(62*128)===0)notify('flashing',Math.min(.98,written/bytes.length*.98));
            }
            if(await status(0x8b)!==0)throw error('FLASH_CLOSE_FAILED','DAPLink chưa xác nhận ghi firmware hoàn tất. Hãy nạp lại.');
            flashOpen=false;
            await send(0x89);wrapper.adi.resetState();checkCurrent();
            notify('acknowledged',1);
            return {boardId,transportAcknowledged:true,verification:'daplink-close-acknowledged',bytesWritten:bytes.length};
        };
        const deadline=Number.isFinite(timeoutMs)&&timeoutMs>=10?Math.min(timeoutMs,240000):240000;
        return await bounded(operation,{signal,timeout:deadline,onCancel:abortOperation});
    }catch(cause){if(cause instanceof MicrobitUploadError)throw cause;if(signal?.aborted)throw cancelled();throw error('FLASH_FAILED','Chưa nạp xong. Kiểm tra cáp dữ liệu, đóng editor đang giữ USB và cập nhật DAPLink nếu cần.',cause);
    }finally{
        if(flashOpen&&device.opened&&wrapper){try{await bounded(()=>wrapper.adi.dap.send(0x8b),{timeout:1000,onCancel:closeDevice});}catch{}}
        if(wrapper&&(opened||device.opened)){try{await bounded(()=>wrapper.disconnect(),{timeout:1500,onCancel:closeDevice});}catch{}}
        if(device.opened){try{await bounded(()=>device.close(),{timeout:1000});}catch{}}
        externalSignal?.removeEventListener('abort',forwardAbort);
        busyDevices.delete(device);
    }
}
