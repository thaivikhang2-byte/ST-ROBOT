#!/usr/bin/env python3
"""Actual Canvas/MediaRecorder UI, no paid provider or production account."""
import argparse, json, pathlib, subprocess
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

p=argparse.ArgumentParser();p.add_argument('--chromium',default='/usr/bin/chromium');p.add_argument('--webm',action='store_true');a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
server=subprocess.Popen(['node','-e','const s=require("./start-web.cjs").createFrontendServer();s.listen(0,"127.0.0.1",()=>console.log(s.address().port));'],cwd=root,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
port=int(server.stdout.readline().strip())
base='http://127.0.0.1:'+str(port);out=pathlib.Path('/tmp/strobot-video-studio-demo');out.mkdir(exist_ok=True)
errors=[];private_calls=[]
try:
 with sync_playwright() as pw:
    executable=a.chromium if pathlib.Path(a.chromium).is_file() else pw.chromium.executable_path
    browser=pw.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    context=browser.new_context(viewport={'width':1440,'height':1100},accept_downloads=True)
    def route(r):
        parsed=urlparse(r.request.url)
        if parsed.netloc==urlparse(base).netloc:r.continue_();return
        if parsed.path.endswith('/system/health/live'):
            r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},content_type='application/json',body='{"status":"ok"}');return
        private_calls.append(parsed.path);r.abort()
    context.route('**/*',route)
    page=context.new_page();page.set_default_timeout(12000);page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(base+'/frontend/public/video-studio.html',wait_until='domcontentloaded')
    page.wait_for_function('Boolean(window.STROBOT_VIDEO_STUDIO?.plan)')
    expect(page.locator('#studioTopic option')).to_have_count(3)
    expect(page.locator('#studioFocus option')).to_have_count(5)
    expect(page.locator('#studioScenes details')).to_have_count(5)
    expect(page.locator('#studioOrigin')).to_have_text('Bài có sẵn')
    expect(page.locator('#studioRender')).to_be_disabled()
    expect(page.locator('[name=mode][value=ai]')).to_be_disabled()
    for topic in ['arduino-led','arduino-distance','microbit-led']:
        page.locator('#studioTopic').select_option(topic);page.locator('#studioDuration').select_option('30')
        page.locator('#studioCreate').click()
        page.wait_for_function('(topic)=>window.STROBOT_VIDEO_STUDIO.plan.topicId===topic',arg=topic)
        before=page.locator('#studioCanvas').evaluate('(canvas)=>canvas.toDataURL()')
        page.locator('#studioSeek').evaluate('(input)=>{input.value="12";input.dispatchEvent(new Event("input",{bubbles:true}));}')
        after=page.locator('#studioCanvas').evaluate('(canvas)=>canvas.toDataURL()')
        assert before!=after,'The video preview must draw real changing frames'
    # Exact reported request overrides stale LED/code controls before any AI call.
    exact_wiring='chỉ hd lắp hcsr04,chỉ lắp mạch thôi ko chỉ code'
    page.locator('#studioTopic').select_option('arduino-led')
    page.locator('#studioFocus').select_option('code')
    page.locator('#studioDuration').select_option('90')
    page.locator('#studioDescription').fill(exact_wiring)
    page.locator('#studioCreate').click()
    expect(page.locator('#studioTopic')).to_have_value('arduino-distance')
    expect(page.locator('#studioScenes details')).to_have_count(6)
    assert page.evaluate('window.STROBOT_VIDEO_STUDIO.plan.focus==="wiring" && window.STROBOT_VIDEO_STUDIO.plan.durationSeconds===90 && window.STROBOT_VIDEO_STUDIO.plan.focusPolicy==="exclusive-v1" && window.STROBOT_VIDEO_STUDIO.plan.scenes.every(scene=>scene.kind==="circuit" && !scene.code)'),'Exact90s assembly request must have only HC-SR04 circuit scenes'
    page.locator('#studioFocus').select_option('overview')
    page.locator('#studioDescription').fill('')
    page.locator('#studioDuration').select_option('30')
    page.locator('#studioTopic').select_option('arduino-distance');page.locator('#studioCreate').click()
    page.locator('#studioScenes details').first.locator('summary').click()
    narration='Bài thực hành dùng cảm biến HC-SR04 để đo khoảng cách. Hãy kiểm tra Trig ở chân 9 và Echo ở chân 10.'
    page.locator('#studioNarration0').fill(narration)
    expect(page.locator('#studioOrigin')).to_contain_text('đã chỉnh sửa')
    with page.expect_download() as item:page.locator('#studioProject').click()
    project_path=out/'studio-project.json';item.value.save_as(project_path)
    project=json.loads(project_path.read_text(encoding='utf-8-sig'))
    assert project['plan']['scenes'][0]['narration']==narration
    with page.expect_download() as item:page.locator('#studioSubtitles').click()
    subtitle_path=out/'studio-captions.srt';item.value.save_as(subtitle_path)
    assert '-->' in subtitle_path.read_text(encoding='utf-8-sig')
    page.locator('#studioDescription').fill('Tạo video về bóng đá');page.locator('#studioCreate').click()
    expect(page.locator('#studioGlobalStatus')).to_contain_text('phạm vi')
    assert page.evaluate('window.STROBOT_VIDEO_STUDIO.plan.scenes[0].narration')==narration
    page.locator('#studioDescription').fill('Giải thích chậm cho người mới');page.locator('#studioCreate').click()
    page.locator('#studioFocus').select_option('wiring');page.locator('#studioCreate').click()
    page.wait_for_function('window.STROBOT_VIDEO_STUDIO.plan.focus==="wiring"')
    expect(page.locator('#studioPlanSummary')).to_contain_text('Lắp mạch')
    page.locator('#studioFocus').select_option('auto')
    page.locator('#studioDescription').fill('Chỉ tập trung viết code và giải thích từng dòng chương trình.')
    page.locator('#studioCreate').click()
    page.wait_for_function('window.STROBOT_VIDEO_STUDIO.plan.focus==="code"')
    expect(page.locator('#studioFocus')).to_have_value('auto')
    expect(page.locator('#studioPlanSummary')).to_contain_text('Viết và giải thích code')
    page.evaluate('scrollTo(0,0)')
    page.screenshot(path=str(out/'studio-desktop.png'),full_page=True)
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Mobile view overflows'
    page.screenshot(path=str(out/'studio-mobile.png'),full_page=True)
    page.set_viewport_size({'width':1440,'height':1100})
    if a.webm:
        with page.expect_download(timeout=50000) as item:page.locator('#studioWebm').click()
        video=out/'browser-preview.webm';item.value.save_as(video)
        info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(video)],timeout=10))
        assert any(stream['codec_type']=='video' for stream in info['streams'])
        assert not any(stream['codec_type']=='audio' for stream in info['streams']),'Silent browser export must not pretend to have narration'
        packets=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','packet=pts_time','-of','json',str(video)],timeout=10))
        assert max(float(packet.get('pts_time',0)) for packet in packets['packets'])>=29
    # Exercise current-session UI with a controlled authenticated client; no provider or real account.
    page.evaluate('''async()=>{
      const {createCatalogPlan}=await import('/frontend/src/modules/video-studio/core/index.mjs?v=studio-v3');
      const studio=window.STROBOT_VIDEO_STUDIO;
      window.__studioFixture={ai:0,render:0,status:0,downloads:0,failAi:false,wrongAiPlan:false};
      const calls=window.__studioFixture,id='11111111-1111-4111-8111-111111111111';
      studio.account={user:{id:'fixture-owner'},sessionVersion:51,sessionOffline:false};
      studio.client={
        status:async()=>({aiAvailable:true,renderAvailable:true}),jobs:async()=>[],
        createAiPlan:async input=>{calls.ai++;if(calls.failAi)throw Object.assign(new Error('AI chưa trả về kịch bản đúng định dạng.'),{code:'VALIDATION_ERROR',status:400});return{plan:{...createCatalogPlan(calls.wrongAiPlan?{...input,topicId:'arduino-led',description:'',focus:'code'}:input),origin:'ai'},planToken:'fixture'};},
        render:async plan=>{calls.render++;return{id,title:plan.title,mode:'ai',status:'queued',progress:0};},
        job:async()=>{calls.status++;if(calls.status===2)throw Object.assign(new Error('Read disconnected'),{code:'NETWORK_ERROR'});return{id,title:'Video kiểm tra',mode:'ai',status:calls.status>=3?'ready':'rendering',phase:'frames',progress:calls.status>=3?100:30,elapsedSeconds:calls.status*3};},
        download:async(id,signal,onProgress)=>{calls.downloads++;onProgress?.({receivedBytes:0,totalBytes:16,percent:0});onProgress?.({receivedBytes:16,totalBytes:16,percent:100});return new Blob([new Uint8Array([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0])],{type:'video/mp4'});},
      };
      studio.renderAccount();
    }''')
    expect(page.locator('[name=mode][value=ai]')).to_be_enabled()
    expect(page.locator('[name=mode][value=ai]')).to_be_checked()
    page.locator('#studioTopic').select_option('arduino-led')
    page.locator('#studioDuration').select_option('60')
    page.locator('#studioFocus').select_option('auto')
    page.locator('#studioDescription').fill('Chỉ giải thích code đo khoảng cách bằng HC-SR04, không hướng dẫn lắp mạch.')
    assert page.evaluate('window.__studioFixture.ai')==0,'Choosing AI or entering a request must never call it automatically'
    page.locator('#studioCreate').click()
    expect(page.locator('#studioOrigin')).to_have_text('Kịch bản AI')
    expect(page.locator('#studioTopic')).to_have_value('arduino-distance')
    assert page.evaluate('window.STROBOT_VIDEO_STUDIO.plan.scenes.every(scene=>scene.kind==="code" && scene.code.includes("TRIG_PIN") && !scene.code.includes("LED_PIN"))'),'The requested sensor must determine the code, even when the old topic dropdown was LED'
    assert page.evaluate('window.STROBOT_VIDEO_STUDIO.plan.durationSeconds')==60
    expect(page.locator('[name=mode][value=ai]')).to_be_checked()
    assert page.evaluate('window.__studioFixture.ai')==1
    assert page.evaluate('window.__studioFixture.render')==0,'Preview generation must not create MP4 automatically'
    previous_plan=page.evaluate('JSON.stringify(window.STROBOT_VIDEO_STUDIO.plan)')
    page.evaluate('window.__studioFixture.failAi=true')
    page.locator('#studioDuration').select_option('90')
    expect(page.locator('#studioRender')).to_be_disabled()
    expect(page.locator('#studioWebm')).to_be_disabled()
    page.locator('#studioCreate').click()
    expect(page.locator('#studioGlobalStatus')).to_contain_text('Bản xem trước cũ được giữ lại')
    assert page.evaluate('JSON.stringify(window.STROBOT_VIDEO_STUDIO.plan)')==previous_plan
    assert page.evaluate('window.__studioFixture.ai')==2,'Failed AI generation must not retry itself'
    expect(page.locator('#studioOrigin')).to_contain_text('Bản trước chưa cập nhật')
    expect(page.locator('#studioPreviewNote')).to_contain_text('Yêu cầu mới chưa tạo được kịch bản')
    for name in ['studioRender','studioWebm','studioScript','studioSubtitles','studioProject']:
        expect(page.locator('#'+name)).to_be_disabled()
    page.evaluate('async()=>{const studio=window.STROBOT_VIDEO_STUDIO;await studio.renderMp4();await studio.exportWebm();studio.exportText("txt","old","text/plain");}')
    assert page.evaluate('window.__studioFixture.render')==0,'A failed 90s request must not export the old 60s preview, even through direct handlers'
    page.set_viewport_size({'width':390,'height':844})
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Outdated-preview notice must fit mobile screens'
    page.set_viewport_size({'width':1440,'height':1100})
    page.evaluate('window.__studioFixture.failAi=false;window.__studioFixture.wrongAiPlan=true')
    page.locator('#studioCreate').click()
    expect(page.locator('#studioGlobalStatus')).to_contain_text('Máy chủ chưa trả kịch bản AI đúng bài')
    expect(page.locator('#studioRender')).to_be_disabled()
    assert page.evaluate('JSON.stringify(window.STROBOT_VIDEO_STUDIO.plan)')==previous_plan,'A mismatched backend response must never replace the preview with unrelated LED code'
    assert page.evaluate('window.__studioFixture.ai')==3
    page.evaluate('window.__studioFixture.wrongAiPlan=false')
    page.locator('#studioCreate').click()
    expect(page.locator('#studioOrigin')).to_have_text('Kịch bản AI')
    assert page.evaluate('window.STROBOT_VIDEO_STUDIO.plan.durationSeconds')==90
    assert page.evaluate('window.__studioFixture.ai')==4
    expect(page.locator('#studioRender')).to_be_enabled()
    page.locator('#studioRender').click()
    expect(page.locator('#studioExportLabel')).to_contain_text('30%')
    expect(page.locator('#studioExportStatus')).to_contain_text('Đây là tiến độ dựng video')
    expect(page.locator('#studioExportStatus')).to_contain_text('đã sẵn sàng',timeout=20000)
    assert page.evaluate('window.__studioFixture.render')==1,'Reconnect must only read the existing job'
    assert page.evaluate('window.__studioFixture.status')==3
    with page.expect_download() as item:page.get_by_role('button',name='Tải MP4',exact=True).click()
    item.value.save_as(out/'fixture-download.mp4')
    assert (out/'fixture-download.mp4').stat().st_size==16
    assert page.evaluate('window.__studioFixture.downloads')==1
    page.locator('#studioTopic').select_option('arduino-led')
    page.locator('#studioFocus').select_option('code')
    page.locator('#studioDuration').select_option('90')
    page.locator('#studioDescription').fill(exact_wiring)
    page.locator('#studioCreate').click()
    expect(page.locator('#studioOrigin')).to_have_text('Kịch bản AI')
    expect(page.locator('#studioTopic')).to_have_value('arduino-distance')
    expect(page.locator('#studioScenes details')).to_have_count(6)
    assert page.evaluate('window.STROBOT_VIDEO_STUDIO.plan.origin==="ai" && window.STROBOT_VIDEO_STUDIO.plan.focus==="wiring" && window.STROBOT_VIDEO_STUDIO.plan.durationSeconds===90 && window.STROBOT_VIDEO_STUDIO.plan.focusPolicy==="exclusive-v1" && window.STROBOT_VIDEO_STUDIO.plan.scenes.every(scene=>scene.kind==="circuit" && !scene.code)'),'AI must honor the same exact assembly-only request'
    assert page.evaluate('window.__studioFixture.ai')==5
    assert page.evaluate('window.__studioFixture.render')==1,'Assembly AI preview must not automatically render another video'
    page.evaluate('''()=>{
      const studio=window.STROBOT_VIDEO_STUDIO;
      studio.account.sessionVersion++;
      studio.client.status=()=>new Promise(resolve=>{window.__resolveStudioStatus=resolve;});
      studio.renderAccount();
    }''')
    page.locator('[name=mode][value=catalog]').click()
    page.evaluate('window.__resolveStudioStatus({aiAvailable:true,renderAvailable:true})')
    expect(page.locator('[name=mode][value=catalog]')).to_be_checked()
    assert page.evaluate('window.__studioFixture.ai')==5,'Availability updates must honor a manual catalog choice and never call AI'
    assert not errors,errors
    assert not private_calls,private_calls
    browser.close()
    print('PASS video studio UI: focus selection/inference, animated previews, edit/export, scope refusal, mobile layout, explicit AI and sensor code selection,60s→90s failure and mismatched server plan block stale exports,manual catalog choice preserved,30% job reconnect without resubmission and private MP4 download'+(' and real silent WebM' if a.webm else ''))
finally:
 server.terminate()
 try:server.wait(timeout=5)
 except subprocess.TimeoutExpired:server.kill();server.wait(timeout=3)
