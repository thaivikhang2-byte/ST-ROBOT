import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createHardwareController } from '../frontend/src/modules/hardware/HardwareController.js';
import { getLabLearningPath } from '../frontend/src/modules/learning/LabLearningPaths.js';
import { parseUnoHex } from '../frontend/src/modules/hardware/UnoUploader.js';
import { AccountService } from '../frontend/src/services/AccountService.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const source = getLabLearningPath('arduino','wokwi').projects[0].code.source;
const requests = [], deviceRequests = [];
let reply, tamper = false;
const assets = async url => {
    const body = await fs.readFile(url, 'utf8');
    return new Response(tamper && String(url).endsWith('.hex') ? body.replace(':', ';') : body, {status:200});
};
const account = {user:{id:'fixture-owner'},sessionVersion:1,
    request:async (path,options) => {requests.push({path,options});return path==='/v1/hardware/prepare'?{ready:true}:reply;}};
const port = {};
const browser = {serial:{requestPort:async()=>{deviceRequests.push('serial');return port;}},
    usb:{requestDevice:async options=>{deviceRequests.push(options);return {vendorId:0x0d28,productId:0x0204};}}};
const controller=createHardwareController({account,fetchImpl:assets,navigatorObject:browser,secureContext:true});
assert.deepEqual(controller.capabilities(),{secureContext:true,serial:true,usb:true});
assert.equal(requests.length,0);assert.equal(deviceRequests.length,0);
const sample=await controller.compile({board:'arduino-uno-r3',source});
assert.equal(sample.origin,'sample');assert.equal(sample.sourceHash,hash(source));
assert.ok(parseUnoHex(sample.hex).byteLength>500);
assert.equal(requests.length,0,'approved source must prepare offline from real precompiled firmware');
assert.equal(deviceRequests.length,0,'preparing never asks for device permission');

const edited=source+'\n// learner comment\n';
reply={board:'arduino-uno-r3',hex:sample.hex,sourceHash:hash(edited),diagnostics:[]};
const customProgress=[];
const custom=await controller.compile({board:'arduino-uno-r3',source:edited},{onProgress:value=>customProgress.push(value)});
assert.equal(custom.origin,'source');
assert.deepEqual(requests.map(value=>value.path),['/v1/hardware/prepare','/v1/hardware/compile']);
assert.equal(requests[0].options.method,'POST');
assert.equal(Object.hasOwn(requests[0].options,'body'),false,'readiness must contain no private source');
assert.equal(requests[0].options.timeoutMs,100000,'readiness must cover the bounded backend cold start separately from compilation');
assert.deepEqual(requests[1].options.body,{board:'arduino-uno-r3',source:edited});
assert.equal(requests[1].options.timeoutMs,105000,'actual compilation has its own bounded request deadline');
assert.deepEqual(customProgress.map(value=>value.phase),['warming','compiling','prepared']);
assert.match(customProgress[0].message,/chưa được gửi/);
assert.match(customProgress[1].message,/đã sẵn sàng/);

const emptyManifest=async()=>new Response(JSON.stringify({version:1,board:'arduino-uno-r3',entries:{}}));
for(const change of ['owner','session']) {
    const heldRequests=[];
    let releaseReady, startedReady;
    const started=new Promise(resolve=>{startedReady=resolve;});
    const heldAccount={user:{id:'owner-a'},sessionVersion:1,request:async(path,options)=>{
        heldRequests.push({path,options});
        assert.equal(path,'/v1/hardware/prepare');
        startedReady();
        return new Promise(resolve=>{releaseReady=()=>resolve({ready:true});});
    }};
    const heldController=createHardwareController({account:heldAccount,fetchImpl:emptyManifest});
    const held=heldController.compile({board:'arduino-uno-r3',source:edited});
    await started;
    if(change==='owner')heldAccount.user={id:'owner-b'};
    else heldAccount.sessionVersion++;
    releaseReady();
    await assert.rejects(held,error=>error.code==='REQUEST_ABORTED');
    assert.equal(heldRequests.length,1,'old private source must not reach compile after owner/session changes during readiness');
}
for(const ready of [null,false,{ready:false},{ready:'true'}]) {
    const paths=[];
    const unavailable=createHardwareController({fetchImpl:emptyManifest,account:{request:async path=>{paths.push(path);return ready;}}});
    await assert.rejects(unavailable.compile({board:'arduino-uno-r3',source:edited}),error=>error.code==='HARDWARE_COMPILER_UNAVAILABLE');
    assert.deepEqual(paths,['/v1/hardware/prepare']);
}
const outdatedPaths=[];
const outdated=createHardwareController({fetchImpl:emptyManifest,account:{request:async path=>{
    outdatedPaths.push(path);throw Object.assign(Error('not found'),{status:404});
}}});
await assert.rejects(outdated.compile({board:'arduino-uno-r3',source:edited}),error=>error.code==='HARDWARE_COMPILER_UPDATE_REQUIRED'&&/cập nhật/.test(error.message));
assert.deepEqual(outdatedPaths,['/v1/hardware/prepare']);
let releaseCancelledReady, beganCancelledReady;
const cancelReadiness=new AbortController(),cancelledPaths=[];
const cancelStarted=new Promise(resolve=>{beganCancelledReady=resolve;});
const cancellable=createHardwareController({fetchImpl:emptyManifest,account:{request:async(path,options)=>{
    cancelledPaths.push(path);assert.equal(options.signal.aborted,false);beganCancelledReady();
    cancelReadiness.signal.addEventListener('abort',()=>queueMicrotask(()=>assert.equal(options.signal.aborted,true)),{once:true});
    return new Promise(resolve=>{releaseCancelledReady=()=>resolve({ready:true});});
}}});
const cancelledPreparation=cancellable.compile({board:'arduino-uno-r3',source:edited},{signal:cancelReadiness.signal});
await cancelStarted;cancelReadiness.abort();releaseCancelledReady();
await assert.rejects(cancelledPreparation,error=>error.code==='REQUEST_ABORTED');
assert.deepEqual(cancelledPaths,['/v1/hardware/prepare']);
controller.clearPrivateData();
reply={...reply,sourceHash:hash('other source')};
await assert.rejects(controller.compile({board:'arduino-uno-r3',source:edited}),error=>error.code==='HARDWARE_FIRMWARE_INVALID');
reply={...reply,sourceHash:hash(edited),board:'microbit-v2'};
await assert.rejects(controller.compile({board:'arduino-uno-r3',source:edited}),error=>error.code==='HARDWARE_FIRMWARE_INVALID');
tamper=true;
await assert.rejects(controller.compile({board:'arduino-uno-r3',source}),error=>error.code==='HARDWARE_SAMPLE_INTEGRITY');
tamper=false;
const imported=await controller.loadHex({board:'arduino-uno-r3',hex:sample.hex});
assert.equal(imported.origin,'import');
await assert.rejects(controller.flash({board:'microbit-v2'},imported),error=>error.code==='HARDWARE_BOARD_MISMATCH');
const selected=await controller.connect('arduino-uno-r3');
assert.equal(selected.port,port);assert.deepEqual(deviceRequests,['serial']);
await controller.connect('microbit-v1');
assert.deepEqual(deviceRequests[1],{filters:[{vendorId:0x0d28,productId:0x0204}]});
const insecure=createHardwareController({secureContext:false,navigatorObject:browser});
assert.throws(()=>insecure.connect('arduino-uno-r3'),error=>error.code==='HARDWARE_HTTPS_REQUIRED');

// Cancelling while the browser is opening a port must settle promptly, and a
// late success must still close that port rather than leaking it to a new user.
let finishOpen,closed=0;
const latePort={readable:null,writable:null,open(){return new Promise(resolve=>{finishOpen=()=>{this.readable={};this.writable={};resolve();};});},
    async close(){closed++;this.readable=this.writable=null;}};
const cancel=new AbortController();
const monitor=controller.monitor({board:'arduino-uno-r3',port:latePort},{signal:cancel.signal});
await new Promise(resolve=>setTimeout(resolve,0));
cancel.abort();await monitor;
finishOpen();await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(closed,1);

// Native drivers can leave both read() and cancel() pending after unplugging.
// Abort still releases the operation; a later account must never stay busy.
let waitingForRead,monitorClosed=0;
const readStarted=new Promise(resolve=>{waitingForRead=resolve;});
const stalledReader={read(){waitingForRead();return new Promise(()=>{});},cancel(){return new Promise(()=>{});},releaseLock(){}};
const stalledPort={readable:null,writable:null,async open(){this.readable={getReader:()=>stalledReader};this.writable={};},
    async close(){monitorClosed++;this.readable=this.writable=null;}};
const stopReading=new AbortController();
const stalledMonitor=controller.monitor({board:'arduino-uno-r3',port:stalledPort},{signal:stopReading.signal});
await readStarted;const stoppedAt=Date.now();stopReading.abort();await stalledMonitor;
assert.ok(Date.now()-stoppedAt<2000,'a stalled native read/cancel must not trap account-scope cleanup');
assert.equal(monitorClosed,1);

// Opening an existing programmed Uno is a read-only operation. The data may
// cross USB packets in the middle of a UTF-8 code point, so decode as a stream.
const serialText='Khoảng cách: 42.5 cm\n';
class MonitorPort {
    constructor(text=serialText){this.text=text;this.events=[];this.readable=this.writable=null;this.opens=0;this.closes=0;this.writes=0;}
    async open(options){
        this.opens++;this.options=options;this.events.push('open');
        this.readable=new ReadableStream({start:stream=>{this.input=stream;}});
        this.writable=new WritableStream({write:()=>{this.writes++;}});
    }
    async setSignals(options){
        this.events.push(['signals',options]);
        for(const byte of new TextEncoder().encode(this.text))this.input.enqueue(Uint8Array.of(byte));
    }
    async close(){
        assert.ok(!this.readable?.locked&&!this.writable?.locked,'monitor releases stream locks before closing');
        this.closes++;this.readable=this.writable=null;
    }
}
const readPort=new MonitorPort(),readConnection={board:'arduino-uno-r3',port:readPort};
const compileRequestsBeforeMonitor=requests.length,deviceSelectionsBeforeMonitor=deviceRequests.length;
for(const baudRate of [57600,115200]){
    const stop=new AbortController();let text='';
    await controller.monitor(readConnection,{baudRate,signal:stop.signal,onData:chunk=>{text+=chunk;if(text===serialText)stop.abort();}});
    assert.equal(text,serialText,'split UTF-8 bytes must round-trip without replacement characters');
    assert.equal(readPort.options.baudRate,baudRate);
    assert.deepEqual(readPort.events.at(-1),['signals',{dataTerminalReady:true,requestToSend:false}]);
}
assert.equal(readPort.opens,2);assert.equal(readPort.closes,2);
assert.equal(readPort.writes,0,'reading an existing program never writes firmware or Serial commands');
assert.equal(requests.length,compileRequestsBeforeMonitor,'reading does not compile or contact a backend');
assert.equal(deviceRequests.length,deviceSelectionsBeforeMonitor,'a selected port may be reopened without an implicit picker');

// A busy port belongs to someone else; refusing the read must not close it.
let busyClosed=0,busyOpened=0;
const busyPort={readable:{},writable:{},async open(){busyOpened++;},async close(){busyClosed++;}};
await assert.rejects(controller.monitor({board:'arduino-uno-r3',port:busyPort}),error=>error.code==='HARDWARE_DEVICE_BUSY');
assert.equal(busyOpened,0);assert.equal(busyClosed,0,'busy external streams are left untouched');

// Browser DOMException.code is numeric. A port removed after selection is a
// disconnected device, not a cancelled device picker.
let missingClosed=0;
const removedPort={readable:null,writable:null,async open(){throw new DOMException('Device removed','NotFoundError');},async close(){missingClosed++;}};
await assert.rejects(controller.monitor({board:'arduino-uno-r3',port:removedPort}),error=>error.code==='HARDWARE_DEVICE_DISCONNECTED');
assert.equal(missingClosed,0,'a failed open does not claim ownership of the port');
const cancelledPicker=createHardwareController({secureContext:true,navigatorObject:{serial:{requestPort:async()=>{throw new DOMException('No choice','NotFoundError');}}}});
await assert.rejects(cancelledPicker.connect('arduino-uno-r3'),error=>error.code==='HARDWARE_DEVICE_NOT_SELECTED');

// Native Serial disconnect notifications must only affect their own selected
// port. A matching event aborts an idle read; disposal removes the listener.
const serialEvents=new EventTarget();let added=0,removed=0;
const eventAdd=serialEvents.addEventListener.bind(serialEvents),eventRemove=serialEvents.removeEventListener.bind(serialEvents);
serialEvents.addEventListener=(...args)=>{added++;return eventAdd(...args);};
serialEvents.removeEventListener=(...args)=>{removed++;return eventRemove(...args);};
const watchController=createHardwareController({secureContext:true,navigatorObject:{serial:serialEvents}});
let startedRead,wasDisconnected=0;
const monitorStarted=new Promise(resolve=>{startedRead=resolve;});
const idlePort=new MonitorPort('');
idlePort.setSignals=async()=>{startedRead();};
const idleConnection={board:'arduino-uno-r3',port:idlePort};
const unwatch=watchController.watchConnection(idleConnection,()=>{wasDisconnected++;});
const idleMonitor=watchController.monitor(idleConnection);
await monitorStarted;
const dispatchDisconnect=selectedPort=>{const event=new Event('disconnect');Object.defineProperty(event,'port',{value:selectedPort});serialEvents.dispatchEvent(event);};
dispatchDisconnect({});
assert.equal(wasDisconnected,0);assert.equal(idlePort.closes,0);
dispatchDisconnect(idlePort);await idleMonitor;
assert.equal(wasDisconnected,1);assert.equal(idlePort.closes,1);assert.equal(idlePort.writes,0);
unwatch();dispatchDisconnect(idlePort);
assert.equal(wasDisconnected,1,'disposed listeners cannot notify a previous account');
assert.equal(added,1);assert.equal(removed,1);
let previousOwnerNotified=0;
watchController.watchConnection(idleConnection,()=>{previousOwnerNotified++;});
watchController.clearPrivateData();dispatchDisconnect(idlePort);
assert.equal(previousOwnerNotified,0,'private-data cleanup also removes native device listeners');

let microbitCleared=0;
const microbit=createHardwareController({account,fetchImpl:assets,navigatorObject:browser,secureContext:true,loadMicrobit:async()=>({
    buildMicrobitHex:async (text,{boardId})=>({boardId,hex:'fixture-only',sourceBytes:new TextEncoder().encode(text).length}),
    clearMicrobitUploadCache(){microbitCleared++;},
})});
const py=await microbit.compile({board:'microbit-v2',source:'print("UTF-8: chào")'});
assert.equal(py.board,'microbit-v2');assert.equal(py.sourceHash,hash('print("UTF-8: chào")'));
microbit.clearPrivateData();assert.equal(microbitCleared,1);
assert.equal(deviceRequests.length,2,'source build does not implicitly connect USB');
const diagnosticAccount = new AccountService({baseUrl:'https://fixture-account.example/api',storage:null,warmup:false,
    fetchImpl:async()=>new Response(JSON.stringify({success:false,message:'Compile failed',error:{code:'HARDWARE_COMPILE_FAILED',
        details:{diagnostics:[{severity:'error',line:7,column:3,message:'expected semicolon\u0000'},{severity:'unknown',message:'not accepted'}]}}}),
        {status:422,headers:{'Content-Type':'application/json'}})});
await assert.rejects(diagnosticAccount.request('/v1/hardware/compile',{auth:false}),error=>{
    assert.deepEqual(error.diagnostics,[{severity:'error',line:7,column:3,message:'expected semicolon'}]);return true;
});
await assert.rejects(diagnosticAccount.request('/v1/learner-state',{auth:false}),error=>!Object.hasOwn(error,'diagnostics'));
console.log('PASS hardware controller: source-free readiness before authenticated compile, exact firmware, owner/session/cancellation guards, explicit gestures, read-only Serial reconnect/UTF-8/DTR, busy-port ownership, disconnect cleanup and private cache clearing');
