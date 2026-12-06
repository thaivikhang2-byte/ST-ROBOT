import assert from 'node:assert/strict';
import { createAiClient, AiRequestError } from '../frontend/src/services/AiService.js';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0V8AAAAASUVORK5CYII=';
const image={dataUrl:'data:image/png;base64,'+png};
const owner='8baf4a41-95d8-4a6f-b48f-ed1a259c40e9';
const conversation='927820b6-ccdd-49aa-91d4-8624a3b5d6e7';
const payload={course:'arduino',lesson:'distance',platformKey:'wokwi',learningLevel:'beginner',question:'Kiểm tra ảnh mạch',
    images:[{...image,privateBrowserMetadata:'must-not-leave'}],history:[{role:'user',images:[image]}],
    educationalContext:{privateUnsyncedNote:'must-not-leave'}};
function fixture(status={supportsImages:true,economyEnabled:true,spendingEnabled:true}) {
    const calls=[],contexts=[];
    const account={configured:true,baseUrl:'https://accounts.example/api',user:{id:owner},sessionVersion:1,
        async ready(){return this.user;},async request(path,options){calls.push({path,options});
            return path.includes('/status?')?status:{message:'Đã đọc ảnh',conversationId:conversation,contextSources:{savedLearning:true}};}};
    const client=createAiClient({account,fetchImpl:async()=>{assert.fail('Account images must never reach legacy public AI');}});
    return {account,calls,contexts,client};
}
{
    const {client,calls,contexts}=fixture();
    assert.equal(await client.requestReply('/api/tutor',payload,{onContext:value=>contexts.push(value)}),'Đã đọc ảnh');
    assert.deepEqual(calls.map(x=>x.path),['/v1/ai/agent/status?mode=EDUCATIONAL','/v1/ai/agent/chat']);
    assert.equal(calls[0].options.body,undefined,'Metadata must not send the question or images');
    assert.deepEqual(calls[1].options.body.images,[{mimeType:'image/png',dataBase64:png}]);
    assert.ok(!JSON.stringify(calls).includes('must-not-leave'));
    assert.ok(!JSON.stringify(calls[1].options.body).includes('dataUrl'));
    assert.equal(contexts[0].source,'postgresql-account');assert.equal(contexts[0].vision,true);
    await client.requestReply('/api/tutor',{...payload,images:[]});
    assert.equal(calls.length,3);assert.equal(calls[2].options.body.conversationId,conversation);
    assert.ok(!Object.hasOwn(calls[2].options.body,'images'),'Prior image bytes are not replayed on a text turn');
}
for(const policy of [{supportsImages:false,economyEnabled:false,spendingEnabled:false},
    {supportsImages:false,imageReason:'vision_not_declared'},
    {supportsImages:false,imageReason:'image_endpoint_not_configured'}]) {
    const {client,calls}=fixture(policy);
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>e.code==='AI_IMAGE_UNSUPPORTED'&&!e.retryable
        && e.imageReason===(policy.imageReason||'vision_model_not_configured') && !Object.hasOwn(e,'backendCode'));
    assert.equal(calls.length,1);assert.equal(calls[0].options.body,undefined);
}
for(const policy of [{economyEnabled:true,spendingEnabled:true},null,{supportsImages:'true'}]) {
    const {client,calls}=fixture(policy);
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>e.code==='AI_STARTUP_RESPONSE'
        && e.imageReason==='status_schema_missing'&&!Object.hasOwn(e,'backendCode'));
    assert.equal(calls.length,1,'An older status schema never triggers a paid photo attempt');
}
for(const reason of ['gateway_disabled','provider_not_configured']) {
    const {client,calls}=fixture({supportsImages:false,imageReason:reason});
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>e.code==='AI_UNAVAILABLE'&&e.imageReason===reason);
    assert.equal(calls.length,1);
}
{
    const policy={supportsImages:false,imageReason:'vision_not_declared'};
    const {account,client,calls}=fixture(policy);
    Object.assign(account.user,{isEmailVerified:true,permissions:['ai:manage'],roles:[{group:'MANAGER',scopeType:'SYSTEM'}]});
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>e.canManageImageSetup===true
        &&e.message.includes('Mở Cấu hình đọc ảnh')&&!Object.hasOwn(e,'backendCode'));
    // A saved admin repair is seen on the next explicit send without a page
    // reload, a probe image, a duplicate POST or a public-chat fallback.
    policy.supportsImages=true;policy.imageReason='configured';
    assert.equal(await client.requestReply('/api/tutor',payload),'Đã đọc ảnh');
    assert.deepEqual(calls.map(x=>x.path),['/v1/ai/agent/status?mode=EDUCATIONAL',
        '/v1/ai/agent/status?mode=EDUCATIONAL','/v1/ai/agent/chat']);
    assert.deepEqual(calls[2].options.body.images,[{mimeType:'image/png',dataBase64:png}]);
}
{
    const {account,client}=fixture({supportsImages:false,imageReason:'vision_not_declared',imageSetup:{canManage:true}});
    account.user.permissions=['ai:manage'];account.user.roles=[];
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>!e.canManageImageSetup&&e.message.includes('báo quản trị viên'));
    const error=new AiRequestError('fixed',{imageReason:'secret=must-not-leave'});
    assert(!Object.hasOwn(error,'imageReason'),'Only fixed non-sensitive reasons enter copied reports');
}
for(const images of [null,{},[{}],[{dataUrl:'https://private.test/secret.png'}],[{dataUrl:'data:image/svg+xml;base64,AAAA'}],
    [{dataUrl:'data:image/png;base64,AAAA'}],[image,image,image]]) {
    const {client,calls}=fixture();
    await assert.rejects(client.requestReply('/api/tutor',{...payload,images}),e=>e.code==='AI_IMAGE_INVALID');
    assert.equal(calls.length,0,'Invalid images are rejected before metadata or chat');
}
{
    const bytes=Buffer.alloc(512*1024+1);bytes.set([255,216,255]);
    const {client,calls}=fixture();
    await assert.rejects(client.requestReply('/api/tutor',{...payload,images:[{dataUrl:'data:image/jpeg;base64,'+bytes.toString('base64')}]}),e=>e.code==='AI_IMAGE_TOO_LARGE');
    assert.equal(calls.length,0);
}
for(const [status,code] of [[0,'AI_NETWORK'],[401,'AI_AUTH'],[503,'AI_UNAVAILABLE']]) {
    const {account,client}=fixture();account.request=async()=>{throw Object.assign(Error('private-provider-message'),{status});};
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>e.code===code&&!e.message.includes('private-provider-message'));
}
{
    const {account,client,calls}=fixture();let release;
    account.request=async path=>{calls.push({path});return new Promise(resolve=>{release=resolve;});};
    const pending=client.requestReply('/api/tutor',payload);
    while(!release)await new Promise(resolve=>setTimeout(resolve,0));
    account.sessionVersion++;release({supportsImages:true});
    await assert.rejects(pending,{name:'AbortError'});assert.equal(calls.length,1);
}
{
    const {account,client,calls}=fixture();let restore;
    account.ready=()=>new Promise(resolve=>{restore=resolve;});
    const pending=client.requestReply('/api/tutor',payload);
    while(!restore)await new Promise(resolve=>setTimeout(resolve,0));
    account.user={id:'different-owner'};account.sessionVersion++;restore();
    await assert.rejects(pending,{name:'AbortError'});assert.equal(calls.length,0,'An account switch during ready() must not rebind captured private images');
}
{
    const {account,client}=fixture();
    account.request=async path=>{if(path.includes('/status?'))return {supportsImages:true};
        throw Object.assign(Error('private upstream image error'),{status:400,code:'AI_CAPABILITY_UNSUPPORTED'});};
    await assert.rejects(client.requestReply('/api/tutor',payload),e=>e.code==='AI_IMAGE_UNSUPPORTED'&&e.backendCode==='AI_CAPABILITY_UNSUPPORTED'&&!e.message.includes('private upstream'));
}
console.log('PASS account tutor images: bounded MIME data, authenticated vision with economy/spending, no legacy fallback/history replay, owner/session checks and truthful unsupported/network errors');
