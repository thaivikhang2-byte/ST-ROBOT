import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { VideoStudioClient } from '../frontend/src/modules/video-studio/VideoStudioClient.js';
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
console.log('PASS video studio client: explicit AI calls, owner-proof submission, current-session guards across multi-request workflow, private job actions and no legacy fallback');
