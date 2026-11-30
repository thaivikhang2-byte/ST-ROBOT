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
const account = {request:async (path,options) => {requests.push({path,options});return reply;}};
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
const custom=await controller.compile({board:'arduino-uno-r3',source:edited});
assert.equal(custom.origin,'source');
assert.deepEqual(requests[0].options.body,{board:'arduino-uno-r3',source:edited});
assert.equal(requests[0].path,'/v1/hardware/compile');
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
console.log('PASS hardware controller: exact-source firmware integrity, authenticated custom compile, target/hash binding, explicit device gestures, cancelled/late Serial open and stalled-read cleanup, private cache clearing');
