import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { VideoStudioClient, videoStudioErrorMessage } from '../frontend/src/modules/video-studio/VideoStudioClient.js';
import { followVideoJob } from '../frontend/src/modules/video-studio/VideoJobPolling.js';
import { createCatalogPlan } from '../frontend/src/modules/video-studio/core/index.mjs';
const plan=createCatalogPlan({topicId:'arduino-led',durationSeconds:30}),id=randomUUID();
const job={id,status:'queued',progress:0,title:plan.title};
function fixture(){
 const calls=[];
 const account={user:{id:'owner-a'},sessionVersion:1,ready:async()=>{},async request(path,options){
  calls.push({path,options});
  if(path.endsWith('/status'))return{catalogAvailable:true,aiAvailable:true,renderAvailable:true};
  if(path.endsWith('/plans/authorize'))return{plan:options.body.plan,planToken:'fixture-owner-proof'};
  if(path.endsWith('/plans'))return{plan:{...plan,origin:'ai'},planToken:'fixture-owner-proof'};
  if(path.endsWith('/jobs')&&options.method==='POST')return job;
  if(path.endsWith('/jobs'))return[job];
  return{...job,status:options.method==='DELETE'?'cancelled':'ready',progress:100};
 }};
 return{account,calls,client:new VideoStudioClient(account)};
}
{
 const f=fixture();assert((await f.client.status()).renderAvailable);
 const ai=await f.client.createAiPlan({topicId:'arduino-led',durationSeconds:30,level:'beginner',style:'guided',description:'Giảng chậm'});
 assert.equal(ai.plan.origin,'ai');
 await f.client.render(plan,randomUUID());
 assert.deepEqual(f.calls.slice(-2).map(call=>call.path),['/v1/video-studio/plans/authorize','/v1/video-studio/jobs']);
 assert.equal(f.calls.at(-1).options.body.planToken,'fixture-owner-proof');
 assert.equal((await f.client.jobs())[0].id,id);
 assert.equal((await f.client.cancel(id)).status,'cancelled');
}
for(const change of ['owner','session']){
 const f=fixture();let calls=0;
 f.client.request=async()=>{
  calls++;
  queueMicrotask(()=>{if(change==='owner')f.account.user={id:'owner-b'};else f.account.sessionVersion++;});
  return{plan,planToken:'private-owner-proof'};
 };
 await assert.rejects(f.client.render(plan,randomUUID()),{name:'AbortError'});
 assert.equal(calls,1,'A session change between authorization and submission must never forward the old private plan');
}
{
 const f=fixture();let restore;
 f.account.ready=()=>new Promise(resolve=>{restore=resolve;});
 const pending=f.client.createAiPlan({topicId:'arduino-led'});
 await new Promise(resolve=>setImmediate(resolve));
 f.account.user={id:'owner-b'};f.account.sessionVersion++;restore();
 await assert.rejects(pending,{name:'AbortError'});assert.equal(f.calls.length,0);
}
{
 const f=fixture(); const progress=[]; let received;
 f.account.requestBlob=async(path,options)=>{
  received={path,options};options.onProgress?.({receivedBytes:1024,totalBytes:2048,percent:50});return new Blob(['private mp4']);
 };
 assert.equal((await f.client.download(id,undefined,value=>progress.push(value))).size,11);
 assert.equal(received.options.timeoutMs,180000);assert.equal(received.options.maxBytes,50*1024*1024);
 assert.equal(progress[0].percent,50);
 const message='Tệp video tạm đã hết hạn. Mở lại kịch bản để xuất lại.';
 assert.equal(videoStudioErrorMessage({code:'VIDEO_STUDIO_JOB_EXPIRED',status:410,message}),message);
}
{
 let time=0, calls=0;const jobs=[],retries=[];
 const client={async job(){
  calls++;if(calls===2)throw Object.assign(new Error('Disconnected'),{code:'NETWORK_ERROR'});
  if(calls===3)throw Object.assign(new Error('Read timeout'),{code:'REQUEST_ABORTED'});
  return{id,status:calls===5?'ready':'rendering',progress:calls===1?30:calls===4?70:100};
 }};
 const result=await followVideoJob(client,id,{now:()=>time,pause:async ms=>{time+=ms;},random:()=>.5,onJob:job=>jobs.push(job),onRetry:retry=>retries.push(retry)});
 assert.equal(result.status,'ready');assert.equal(calls,5);assert.deepEqual(jobs.map(job=>job.progress),[30,70,100]);
 assert.deepEqual(retries.map(retry=>retry.failures),[1,2]);assert(time<15000);
}
{
 let calls=0;
 await assert.rejects(followVideoJob({async job(){calls++;throw{status:401};}},id,{pause:async()=>{}}),error=>error.status===401);
 assert.equal(calls,1,'Authentication failures must not be retried');
}
{
 let time=0,calls=0;
 await assert.rejects(followVideoJob({async job(){calls++;throw{code:'NETWORK_ERROR'};}},id,{now:()=>time,pause:async ms=>{time+=ms;},random:()=>.5}),error=>error.code==='NETWORK_ERROR');
 assert.equal(calls,7,'Retry count must remain bounded after repeated network errors');
}
{
 let time=0,calls=0,current=true;
 await assert.rejects(followVideoJob({async job(){calls++;return{id,status:'rendering',progress:30};}},id,{isCurrent:()=>current,now:()=>time,pause:async ms=>{time+=ms;current=false;}}),{name:'AbortError'});
 assert.equal(calls,1,'Changing account stops all further status requests');
}
{
 let time=0,calls=0,hidden=true;
 const job=await followVideoJob({async job(){calls++;return{id,status:'ready',progress:100};}},id,{isHidden:()=>hidden,now:()=>time,pause:async ms=>{time+=ms;hidden=false;}});
 assert.equal(job.status,'ready');assert.equal(calls,1);assert.equal(time,2500,'Hidden tab waits without sending background requests');
}
{
 let time=0,calls=0;
 await assert.rejects(followVideoJob({async job(){calls++;return{id,status:'rendering',progress:30};}},id,{now:()=>time,pause:async ms=>{time+=ms;},maxMs:5000}),{code:'STUDIO_POLL_TIMEOUT'});
 assert.equal(calls,2);assert.equal(time,5000);
}
console.log('PASS video studio client: explicit AI calls, owner-proof/session guards, private downloads with byte progress, safe bounded status reconnection, hidden-tab pause and no mutation replay');
