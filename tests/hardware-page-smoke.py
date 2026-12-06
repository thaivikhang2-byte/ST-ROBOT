#!/usr/bin/env python3
"""Real page/controller/local firmware assets; account/API and device picker fixtures.

This does not flash a physical board. The caller owns the bounded static server.
"""
import argparse
import ast
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser()
parser.add_argument('--base',required=True)
parser.add_argument('--chromium',default='/usr/bin/chromium')
args=parser.parse_args()
base=args.base.rstrip('/')
fixtures={}
for item in ast.parse(Path('tests/lab-learning-path-smoke.py').read_text()).body:
    if isinstance(item,ast.Assign):
        for target in item.targets:
            if isinstance(target,ast.Name) and target.id in ['LEARNER_FIXTURE','FILE_FIXTURE']:
                fixtures[target.id]=ast.literal_eval(item.value)
calls=[]
runtime_requests=[]
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    context=browser.new_context(accept_downloads=True,viewport={'width':1440,'height':1000})
    context.add_init_script('''
      window.__hardwarePickers=0;
      Object.defineProperty(navigator,'serial',{configurable:true,value:{requestPort(){window.__hardwarePickers++;return Promise.reject(new DOMException('Fixture cancelled','NotFoundError'));}}});
      Object.defineProperty(navigator,'usb',{configurable:true,value:{requestDevice(){window.__hardwarePickers++;return Promise.reject(new DOMException('Fixture cancelled','NotFoundError'));}}});
    ''')
    def route(r):
        parsed=urlparse(r.request.url)
        cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
        if parsed.path.endswith('/LearnerSyncService.js'):
            r.fulfill(status=200,content_type='text/javascript',body=fixtures['LEARNER_FIXTURE'])
        elif parsed.path.endswith('/LabFileStore.js'):
            r.fulfill(status=200,content_type='text/javascript',body=fixtures['FILE_FIXTURE'])
        elif '/v1/hardware/' in parsed.path:
            if r.request.method=='OPTIONS':r.fulfill(status=204,headers=cors,body='');return
            calls.append(parsed.path)
            if parsed.path.endswith('/status'):
                r.fulfill(status=200,headers=cors,content_type='application/json',body=json.dumps({'success':True,'data':{'compiler':{'configured':False,'verification':'not-probed'}}}))
            elif parsed.path.endswith('/prepare'):
                assert not r.request.post_data
                r.fulfill(status=200,headers=cors,content_type='application/json',body=json.dumps({'success':True,'data':{'ready':True}}))
            else:
                r.fulfill(status=422,headers=cors,content_type='application/json',body=json.dumps({'success':False,'message':'Mã chưa biên dịch được.','error':{'code':'HARDWARE_COMPILE_FAILED','details':{'diagnostics':[{'severity':'error','line':7,'column':3,'message':'expected semicolon <script>window.hardwareBad=1</script>'}]}}}))
        elif parsed.netloc==urlparse(base).netloc:
            if '/vendor/hardware/microbit/runtime/' in parsed.path:runtime_requests.append(parsed.path)
            r.continue_()
        elif r.request.resource_type=='document':r.fulfill(status=200,content_type='text/html',body='<html><body>External lab fixture</body></html>')
        else:r.abort()
    context.route('**/*',route)
    page=context.new_page();page.set_default_timeout(12000)
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('dialog',lambda dialog:dialog.accept())
    def owner(value):
        page.wait_for_function('typeof __openWorkspace === "function"')
        page.evaluate('owner=>__openWorkspace(owner)',value)
        page.wait_for_function('workspaceReady === true')
        page.evaluate('''async owner=>{
            const {accountService}=await import(new URL('../src/services/AccountService.js',location.href));
            accountService._accessToken='fixture-account-token';accountService._user={id:owner};accountService._warmup=null;
        }''',value)
    try:
        page.goto(base+'/frontend/public/course.learning.html?course=arduino&lesson=led&view=lab&lab=wokwi',wait_until='domcontentloaded')
        expect(page.locator('#hardwarePanel')).not_to_have_attribute('open','')
        expect(page.locator('#hardwarePrepare')).to_be_disabled()
        assert not calls and not runtime_requests and page.evaluate('__hardwarePickers')==0
        owner('hardware-owner-a')
        page.locator('#hardwarePanel > summary').click()
        page.locator('#hardwareUseSample').click()
        source=page.locator('#hardwareSource').input_value()
        assert source and 'LED_PIN = 8' in source
        page.locator('#hardwarePrepare').click()
        expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        assert not any(path.endswith('/compile') for path in calls)
        assert page.evaluate('hardwarePanel.firmware.origin')=='sample'
        page.locator('#hardwareConnect').click()
        expect(page.locator('#hardwareStatus')).to_contain_text('chọn thiết bị USB')
        expect(page.locator('#hardwareFlash')).to_be_disabled()
        assert page.evaluate('__hardwarePickers')==1
        page.locator('#labWorkNotes').fill('Native editor notes must stay separate from hardware source.')
        page.locator('#labWorkSave').click()
        native=page.evaluate('JSON.stringify(record().labWork)')
        page.locator('#hardwareSaveSource').click()
        assert page.evaluate('record().hardwareWork["arduino-uno-r3"].source')==source
        assert page.evaluate('JSON.stringify(record().labWork)')==native
        page.locator('#hardwareSource').fill(source+'\n// custom compiler request\n')
        expect(page.locator('#hardwareDownloadHex')).to_be_disabled()
        page.locator('#hardwarePrepare').click()
        expect(page.locator('#hardwareDiagnostics')).to_be_visible()
        expect(page.locator('#hardwareDiagnostics')).to_contain_text('7')
        expect(page.locator('#hardwareDiagnostics')).to_contain_text('expected semicolon')
        assert not page.evaluate('window.hardwareBad')
        page.locator('#hardwareUseSaved').click()
        # Explicit source replacement confirmation is used only for changed text.
        # The saved draft already matches the source expected by this fixture.
        expect(page.locator('#hardwareSource')).to_have_value(source)
        page.locator('#hardwareSaveSource').click()
        page.locator('#hardwarePrepare').click()
        expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        page.evaluate('document.dispatchEvent(new CustomEvent("strobot:learner-data-updated"))')
        expect(page.locator('#hardwarePanel')).to_have_attribute('open','')
        expect(page.locator('#hardwareSource')).to_have_value(source)
        expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        page.locator('#courseSelect').select_option('microbit')
        page.locator('#tabBtnLab').click();page.locator('#hardwarePanel > summary').click()
        assert not runtime_requests,'Runtime assets must remain lazy until source preparation'
        page.locator('#hardwareUseSample').click()
        page.locator('#hardwarePrepare').click()
        expect(page.locator('#hardwareDownloadHex')).to_be_enabled(timeout=30000)
        assert len(runtime_requests)==1
        assert page.evaluate('hardwarePanel.firmware.board')=='microbit-v2'
        with page.expect_download() as download:page.locator('#hardwareDownloadHex').click()
        hex_bytes=Path(download.value.path()).read_bytes()
        assert hex_bytes.startswith(b':') and len(hex_bytes)>200000
        page.locator('#hardwareSaveSource').click()
        page.locator('#hardwareBoard').select_option('microbit-v1')
        expect(page.locator('#hardwareDownloadHex')).to_be_disabled()
        page.locator('#hardwarePrepare').click()
        expect(page.locator('#hardwareDownloadHex')).to_be_enabled(timeout=30000)
        assert page.evaluate('hardwarePanel.firmware.board')=='microbit-v1'
        page.locator('#hardwareSaveSource').click()
        assert page.evaluate('Object.keys(record().hardwareWork).sort()')==['microbit-v1','microbit-v2']
        page.set_viewport_size({'width':390,'height':844})
        page.locator('#hardwareWorkspace').scroll_into_view_if_needed()
        assert page.evaluate('Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)<=innerWidth+1')
        page.screenshot(path='/tmp/strobot-hardware-page-mobile.png')
        assert not errors,errors
        assert page.evaluate('__hardwarePickers')==1,'Preparation must not prompt or flash automatically'
        print('PASS real hardware page: lazy exact-source Uno HEX, custom compile diagnostics, explicit device picker, separate account save, sync refresh preservation, both MicroPython runtimes/HEX download and mobile layout; no physical boards tested',flush=True)
    finally:context.close();browser.close()
