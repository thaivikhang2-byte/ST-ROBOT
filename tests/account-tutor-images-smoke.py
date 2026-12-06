#!/usr/bin/env python3
"""Authenticated tutor image UI against account/provider fixtures; never paid AI."""
import argparse,ast,base64,json,pathlib
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect

p=argparse.ArgumentParser();p.add_argument('--base',required=True);p.add_argument('--chromium',default='/usr/bin/chromium');a=p.parse_args()
base=a.base.rstrip('/');fixtures={}
for entry in ast.parse(pathlib.Path('tests/lab-learning-path-smoke.py').read_text()).body:
    if isinstance(entry,ast.Assign):
        for target in entry.targets:
            if isinstance(target,ast.Name) and target.id in ['LEARNER_FIXTURE','FILE_FIXTURE']:fixtures[target.id]=ast.literal_eval(entry.value)
calls=[];errors=[];mode={'vision':True}
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':1000})
    def route(r):
        parsed=urlparse(r.request.url)
        cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
        if parsed.path.endswith('/LearnerSyncService.js'):r.fulfill(status=200,content_type='text/javascript',body=fixtures['LEARNER_FIXTURE'])
        elif parsed.path.endswith('/LabFileStore.js'):r.fulfill(status=200,content_type='text/javascript',body=fixtures['FILE_FIXTURE'])
        elif parsed.path.endswith('/v1/ai/agent/status'):
            if r.request.method=='OPTIONS':r.fulfill(status=204,headers=cors,body='');return
            assert r.request.method=='GET'
            calls.append({'path':parsed.path,'method':'GET'})
            r.fulfill(status=200,headers=cors,content_type='application/json',body=json.dumps({'success':True,'data':{
                'available':True,'supportsImages':mode['vision'],'imageReason':'configured' if mode['vision'] else 'vision_not_declared',
                'economyEnabled':True,'spendingEnabled':True}}))
        elif parsed.path.endswith('/v1/ai/agent/chat'):
            if r.request.method=='OPTIONS':r.fulfill(status=204,headers=cors,body='');return
            body=r.request.post_data_json;calls.append({'path':parsed.path,'method':r.request.method,'body':body})
            r.fulfill(status=200,headers=cors,content_type='application/json',body=json.dumps({'success':True,'data':{
                'message':'Đã nhận ảnh trong lượt hỏi tài khoản.','conversationId':'927820b6-ccdd-49aa-91d4-8624a3b5d6e7',
                'contextSources':{'savedLearning':True,'hasSnapshot':True}}}))
        elif parsed.netloc==urlparse(base).netloc:r.continue_()
        elif r.request.resource_type=='document':r.fulfill(status=200,content_type='text/html',body='<html><body>External lab fixture</body></html>')
        else:
            assert parsed.netloc!='st-robot-1.onrender.com','Account request attempted public legacy AI'
            r.abort()
    context.route('**/*',route)
    page=context.new_page();page.set_default_timeout(12000);page.on('pageerror',lambda e:errors.append(str(e)))
    try:
        page.goto(base+'/frontend/public/course.learning.html?course=arduino&lesson=distance&view=lab&lab=wokwi',wait_until='domcontentloaded')
        page.wait_for_function('typeof __openWorkspace==="function"');page.evaluate('__openWorkspace("image-owner")');page.wait_for_function('workspaceReady===true')
        page.evaluate('''async()=>{const {accountService}=await import(new URL('../src/services/AccountService.js',location.href));
          accountService._user={id:'image-owner',isEmailVerified:true,permissions:['ai:manage'],roles:[{group:'MANAGER',scopeType:'SYSTEM'}]};
          accountService._accessToken='fixture-only';accountService._warmup=null;}''')
        page.locator('#tutorLauncher').click()
        raw=page.evaluate('''()=>{const c=document.createElement('canvas');c.width=2000;c.height=1100;
          const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';x.font='40px sans-serif';
          x.fillText('Sensor distance fixture: 25 cm',40,80);return c.toDataURL('image/png').split(',')[1];}''')
        page.locator('#tutorImageInput').set_input_files({'name':'sensor.png','mimeType':'image/png','buffer':base64.b64decode(raw)})
        expect(page.locator('#tutorAttachments figure')).to_have_count(1)
        assert not calls,'Preparing an image must not send it'
        page.locator('#tutorQuestion').fill('Kiểm tra mạch trong ảnh')
        page.locator('#tutorSend').click()
        expect(page.locator('#tutorMessages')).to_contain_text('Đã nhận ảnh trong lượt hỏi tài khoản.')
        expect(page.locator('#tutorAttachments figure')).to_have_count(0)
        posts=[x for x in calls if x['method']=='POST'];assert len(posts)==1
        body=posts[0]['body'];assert body['courseSlug']=='arduino' and body['lessonSlug']=='distance'
        assert set(body['images'][0])=={'mimeType','dataBase64'}
        assert body['images'][0]['mimeType']=='image/jpeg'
        assert len(base64.b64decode(body['images'][0]['dataBase64']))<=512*1024
        assert 'educationalContext' not in body and 'history' not in body
        pathlib.Path('/tmp/strobot-managed-image-fixture.json').write_text(json.dumps(body['images']))
        page.locator('#tutorQuestion').fill('Nói rõ bước kiểm tra tiếp theo');page.locator('#tutorSend').click()
        page.wait_for_function('document.getElementById("tutorSend").disabled===false')
        posts=[x for x in calls if x['method']=='POST'];assert len(posts)==2 and 'images' not in posts[-1]['body']
        mode['vision']=False
        page.locator('#tutorImageInput').set_input_files({'name':'sensor.png','mimeType':'image/png','buffer':base64.b64decode(raw)})
        expect(page.locator('#tutorAttachments figure')).to_have_count(1)
        page.locator('#tutorQuestion').fill('Câu hỏi ảnh được giữ khi chưa có model');page.locator('#tutorSend').click()
        expect(page.locator('#tutorStatus')).to_contain_text('chưa được bật khả năng đọc ảnh')
        expect(page.locator('#tutorErrorDetails')).to_contain_text('vision_not_declared')
        expect(page.locator('#tutorErrorDetails')).not_to_contain_text('backendCode')
        setup=page.locator('#tutorErrorDetails a')
        expect(setup).to_have_attribute('href','account.html#ai-images')
        expect(setup).to_have_attribute('target','_blank')
        expect(page.locator('#tutorAttachments figure')).to_have_count(1)
        expect(page.locator('#tutorQuestion')).to_have_value('Câu hỏi ảnh được giữ khi chưa có model')
        assert len([x for x in calls if x['method']=='POST'])==2
        # The next explicit send sees the repaired declaration. Retained image
        # bytes reach the account route once; metadata itself sends no image.
        mode['vision']=True
        page.locator('#tutorSend').click()
        expect(page.locator('#tutorAttachments figure')).to_have_count(0)
        assert len([x for x in calls if x['method']=='POST'])==3
        assert len([x for x in calls if x['method']=='GET'])==3
        page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        assert not errors,errors
        print('PASS managed image UI: bounded JPEG, exact readiness reason, admin repair link, retained draft and successful resend, no paid probes or legacy fallback, mobile layout')
    finally:browser.close()
