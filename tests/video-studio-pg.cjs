// Real Nest/JWT/PostgreSQL + private render-worker HTTP. No provider generation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {createRequire}=require('node:module');
const requireBackend=createRequire(path.resolve(__dirname,'../backend/package.json'));
const {Client}=requireBackend('pg');
const root=path.resolve(__dirname,'..'),backend=path.join(root,'backend');
const index=process.argv.indexOf('--env-file');
if(index<0)throw Error('Disposable loopback --env-file is required');
const input=JSON.parse(fs.readFileSync(process.argv[index+1],'utf8'));
const source=new URL(input.DATABASE_URL);
assert.equal(input.NODE_ENV,'test');assert(['localhost','127.0.0.1','[::1]'].includes(source.hostname));
const database='strobot_video_'+randomBytes(8).toString('hex')+'_test';
const target=new URL(source);target.pathname='/'+database;
Object.assign(process.env,input,{DATABASE_URL:target.href,NODE_ENV:'test',LOG_LEVEL:'error',VIDEO_WORKER_ENABLED:'false',
 VIDEO_STUDIO_ALLOW_LOCAL_HTTP:'true',VIDEO_STUDIO_WORKER_SECRET:randomBytes(32).toString('hex')});
const admin=new Client({connectionString:source.href});
let app,worker,db,created=false,transport;
async function main(){
 await admin.connect();await admin.query('CREATE DATABASE "'+database+'"');created=true;
 const migration=spawnSync(process.execPath,[path.join(backend,'scripts/apply-disposable-test-migrations.cjs')],{
  cwd:backend,env:process.env,encoding:'utf8',timeout:60000});
 if(migration.status!==0) console.error(String(migration.stderr||migration.stdout||'').replace(/postgres(?:ql)?:\/\/\S+/g,'[redacted]').replace(/(password|secret)\s*[:=]\s*\S+/gi,'$1=[redacted]').slice(-1800));
 assert.equal(migration.status,0,'Disposable video migration failed; connection details withheld');
 requireBackend('reflect-metadata');
 const {createStudioWorker}=await import('../video-studio-worker/server.mjs');
 const {createCatalogPlan}=await import('../frontend/src/modules/video-studio/core/index.mjs');
 const sample=fs.readFileSync('/tmp/strobot-video-studio-demo/arduino-distance-vi.mp4');
 const {createHash}=require('node:crypto');let submitted=0;
 worker=createStudioWorker({secret:process.env.VIDEO_STUDIO_WORKER_SECRET,renderer:async(plan,{directory})=>{
  submitted++;const file=path.join(directory,'video.mp4');await fs.promises.writeFile(file,sample);
  return {path:file,plan,durationSeconds:plan.durationSeconds,byteLength:sample.length,sha256:createHash('sha256').update(sample).digest('hex')};
 }});
 await new Promise(resolve=>worker.server.listen(0,'127.0.0.1',resolve));
 process.env.VIDEO_STUDIO_WORKER_URL='http://127.0.0.1:'+worker.server.address().port;
 const {Test}=requireBackend('@nestjs/testing');
 const {AppModule}=requireBackend('./dist/app.module.js');
 const {AiGatewayService}=requireBackend('./dist/modules/ai-gateway/ai-gateway.service.js');
 const {AiRegistryService}=requireBackend('./dist/modules/ai-gateway/ai-registry.service.js');
 let aiCalls=0;
 const module=await Test.createTestingModule({imports:[AppModule]})
  .overrideProvider(AiGatewayService).useValue({configurationStatus:async()=>({available:true}),chat:async(_actor,dto,_signal,_stream,_tools,policy)=>{
   aiCalls++;assert.equal(dto.allowFallback,false);assert.equal(policy.maxAttempts,1);assert(!dto.tools);
   const request=JSON.parse(dto.messages.at(-1).content);
   return {text:'Dưới đây là kịch bản:\n```json\n'+JSON.stringify({title:request.focus==='wiring'?'Lắp mạch HC-SR04 theo yêu cầu':'Giải thích mã đo khoảng cách HC-SR04',scenes:request.scenes.map(scene=>({id:scene.id,title:scene.title,bullets:scene.bullets,narration:scene.narration}))})+'\n```',finishReason:'stop'};
  }})
  .overrideProvider(AiRegistryService).useValue({select:async()=>({id:'fixture-model',max_output_tokens:2048})}).compile();
 app=module.createNestApplication({logger:false});
 requireBackend('./dist/config/setup-http.js').setupHttp(app);
 await app.listen(0,'127.0.0.1');
 const {PrismaService}=requireBackend('./dist/database/prisma.service.js');db=app.get(PrismaService);
 const {seed}=requireBackend('./dist/setup/prisma/seed.js');await seed(db);
 const {hashPassword}=requireBackend('./dist/shared/utils/hash.util.js');
 const {AuthService}=requireBackend('./dist/modules/auth/auth.service.js');
 const role=await db.role.findUniqueOrThrow({where:{name:'student'}});
 async function account(){
  const password=randomUUID()+'-Fixture!';
  const row=await db.user.create({data:{email:randomUUID()+'@video-fixture.test',first_name:'Video',last_name:'Fixture',
   role_id:role.id,is_email_verified:true,password_hash:await hashPassword(password)}});
  const login=await app.get(AuthService).login({email:row.email,password});
  return {id:row.id,password,email:row.email,token:login.tokens.accessToken};
 }
 const a=await account(),b=await account();
 const base='http://127.0.0.1:'+app.getHttpServer().address().port+'/api/v1/video-studio';
 async function call(route,{method='GET',body,actor=a,status=200,binary=false}={}){
  const response=await fetch(base+route,{method,headers:{...(actor?{Authorization:'Bearer '+actor.token}:{}),
   ...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,status,method+' '+route+' response status');
  if(binary)return Buffer.from(await response.arrayBuffer());
  const value=await response.json();return status<400?value.data:value;
 }
 await call('/status',{actor:null,status:401});
 const status=await call('/status');assert(status.catalogAvailable&&status.aiAvailable&&status.renderAvailable);
 assert.equal(status.topics.length,3);assert(!JSON.stringify(status).includes(process.env.VIDEO_STUDIO_WORKER_SECRET));
 const plan=(await call('/plans',{method:'POST',body:{topicId:'arduino-distance',durationSeconds:30,level:'beginner',style:'guided',mode:'catalog'}})).plan;
 const edited=structuredClone(plan);edited.scenes[0].narration='Bài học dùng Arduino Uno và cảm biến HC-SR04 để đo khoảng cách.';
 const authorized=await call('/plans/authorize',{method:'POST',body:{plan:edited}});
 await call('/jobs',{method:'POST',body:{plan:edited,requestId:randomUUID(),planToken:authorized.planToken},actor:b,status:400});
 const requestId=randomUUID(),body={plan:edited,requestId,planToken:authorized.planToken};
 const [one,two]=await Promise.all([call('/jobs',{method:'POST',body,status:201}),call('/jobs',{method:'POST',body,status:201})]);
 assert.equal(one.id,two.id);assert.equal(submitted,1,'Idempotent retries create one worker job');
 let ready;
 for(let attempt=0;attempt<20;attempt++){
  ready=await call('/jobs/'+one.id);if(ready.status==='ready')break;
  await new Promise(resolve=>setTimeout(resolve,30));
 }
 assert.equal(ready.status,'ready');
 await call('/jobs/'+one.id,{actor:b,status:404});
 const bytes=await call('/jobs/'+one.id+'/video',{binary:true});assert(bytes.equals(sample));
 const actual=await call('/jobs/'+one.id+'/plan');assert.equal(actual.scenes[0].narration,edited.scenes[0].narration);
 const other=structuredClone(edited);other.title+=' changed';
 const otherProof=await call('/plans/authorize',{method:'POST',body:{plan:other}});
 await call('/jobs',{method:'POST',body:{plan:other,requestId,planToken:otherProof.planToken},status:409});
 const codeAi=await call('/plans',{method:'POST',body:{topicId:'arduino-led',durationSeconds:60,level:'beginner',style:'guided',mode:'ai',description:'Chỉ viết code cảm biến HC-SR04, không lắp mạch, không thêm phần kiểm thử',focus:'auto'}});
 assert.equal(codeAi.plan.origin,'ai');assert.equal(codeAi.plan.focus,'code');assert.equal(codeAi.plan.topicId,'arduino-distance');
 assert.equal(codeAi.plan.focusPolicy,'exclusive-v1');assert(codeAi.plan.scenes.every(scene=>scene.kind==='code'&&scene.code.includes('pulseIn')));
 const ai=await call('/plans',{method:'POST',body:{topicId:'arduino-led',durationSeconds:90,level:'beginner',style:'guided',mode:'ai',description:'chỉ hd lắp hcsr04,chỉ lắp mạch thôi ko chỉ code',focus:'code'}});
 assert.equal(ai.plan.origin,'ai');assert.equal(ai.plan.focus,'wiring');assert.equal(ai.plan.topicId,'arduino-distance');
 assert.equal(ai.plan.focusPolicy,'exclusive-v1');assert.equal(ai.plan.scenes.length,6);assert(ai.plan.scenes.every(scene=>scene.kind==='circuit'&&!scene.code));
 assert.equal(aiCalls,2);assert.equal(submitted,1);
 const aiJob=await call('/jobs',{method:'POST',body:{plan:ai.plan,planToken:ai.planToken,requestId:randomUUID()},status:201});
 let aiReady;
 for(let attempt=0;attempt<20;attempt++){
  aiReady=await call('/jobs/'+aiJob.id);if(aiReady.status==='ready')break;
  await new Promise(resolve=>setTimeout(resolve,30));
 }
 assert.equal(aiReady.status,'ready');assert.equal(aiReady.mode,'ai');
 assert((await call('/jobs/'+aiJob.id+'/video',{binary:true})).equals(sample),'An explicitly requested AI plan must also produce a privately downloadable MP4');
 assert.equal(aiCalls,2,'Rendering and downloading must never call AI again');
 const second=await call('/jobs',{method:'POST',body:{...body,requestId:randomUUID()},status:201});
 const cancel=await call('/jobs/'+second.id,{method:'DELETE'});assert.equal(cancel.status,'cancelled');
 const again=await call('/jobs/'+second.id);assert.equal(again.status,'cancelled');
 const list=await call('/jobs');assert.equal(list.length,3);assert(list.every(row=>!('plan' in row)&&!('worker_id' in row)));
 await db.refreshToken.updateMany({where:{user_id:a.id},data:{is_revoked:true}});
 await call('/jobs/'+one.id+'/video',{status:401});
 console.log('PASS video studio fullstack: migrated PostgreSQL, real Nest/JWT ownership, signed edited plans, explicit AI gateway calls for 60s code and exact 90s wiring request, concurrent idempotency, private MP4 bytes, cancellation and session revocation; no paid provider calls');
}
main().catch(error=>{console.error(error?.name||'Error',String(error?.message||'Video verification failed').replace(/postgres(?:ql)?:\/\/\S+/g,'[redacted]').slice(0,700));process.exitCode=1;}).finally(async()=>{
 if(app)await app.close();if(worker)await worker.close();
 if(created)await admin.query('DROP DATABASE "'+database+'" WITH (FORCE)');await admin.end();
});
