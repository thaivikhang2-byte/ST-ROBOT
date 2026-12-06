#!/usr/bin/env python3
"""Hardware UI regression with declared controller fixtures, never physical USB.

No HTTP server is needed: Playwright serves the real panel module and CSS from
the checkout. This verifies source/device state, not device flashing protocols.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser()
parser.add_argument('--chromium',default='/usr/bin/chromium')
parser.add_argument('--output',default='/tmp/strobot-hardware-panel-results.json')
args=parser.parse_args()
ROOT=Path(__file__).resolve().parents[1]
HTML=r'''<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/variables.css"><link rel="stylesheet" href="/hardware.css"></head><body style="margin:12px"><main id="host"></main><script type="module">
import {HardwarePanel} from '/HardwarePanel.js';
window.calls=[];window.owner=null;window.course='arduino';window.mode={status:true,serial:true,usb:true,secure:true};
const controller={
 capabilities(){return{secureContext:mode.secure,serial:mode.serial,usb:mode.usb}},
 async warmup({signal}){calls.push({kind:'warmup'});return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{calls.push({kind:'warmup-cancel'});reject(Object.assign(Error('cancelled'),{name:'AbortError'}));},{once:true}))},
 async status(){calls.push({kind:'status'});if(mode.statusNetworkError)throw Error('network');return{unoCompilerAvailable:mode.status}},
 async compile({board,source},{signal,onProgress}){
   calls.push({kind:'compile',board,source});onProgress({progress:.5});
   if(mode.compileError)throw{message:'Biên dịch chưa thành công',diagnostics:[{line:7,column:3,message:'expected semicolon <script>window.bad=1<\/script>'}]};
   const firmware={board,hex:':00000001FF\n',sourceHash:'fixture-only',origin:mode.remoteCompile?'source':'sample'};
   if(mode.holdCompile)return await new Promise(resolve=>window.releaseCompile=()=>resolve(firmware));
   return firmware;
 },
 connect(board){calls.push({kind:'connect',board});const connection={board,id:'fixture-device'};if(mode.holdConnect)return new Promise(resolve=>window.releaseConnect=()=>resolve(connection));return Promise.resolve(connection)},
 async flash(connection,firmware,{signal,onProgress}){
   calls.push({kind:'flash',board:connection.board});onProgress({progress:.6});
   if(mode.holdFlash)return await new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Object.assign(Error('cancelled'),{name:'AbortError'})),{once:true});window.releaseFlash=()=>resolve({verified:true})});
   if(mode.unknownFlash)return{};
   return connection.board==='arduino-uno-r3'?{verified:true}:{transportAcknowledged:true};
 },
 async disconnect(connection){calls.push({kind:'disconnect',board:connection.board})},
 watchConnection(connection,onDisconnect){const key={connection,onDisconnect};(window.watchers ||= new Set()).add(key);window.dropUsb=()=>onDisconnect();return()=>window.watchers.delete(key)},
 async loadHex({board,hex}){calls.push({kind:'hex',board});if(!hex.startsWith(':'))throw Error('HEX không hợp lệ');return{board,hex,imported:true}},
 async monitor(connection,{signal,onData}){calls.push({kind:'monitor'});if(mode.monitorError)throw{code:'HARDWARE_DEVICE_DISCONNECTED',message:'USB fixture detached'};if(!mode.monitorSilent)onData('Serial fixture <b>not HTML</b>\n');window.serialData=onData;await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))}
};
window.panel=new HardwarePanel(document.getElementById('host'),{controller,
 isCurrent:c=>c.ownerId===owner&&c.courseId===course,
 getSource:(c,b)=>b==='arduino-uno-r3'?'void setup() {}\nvoid loop() {}':'from microbit import *\ndisplay.show(Image.HEART)',
 getSavedSource:()=> '// saved fixture source',
 onSave:(c,value)=>{calls.push({kind:'save',owner:c.ownerId,...value});return true}
});
window.setOwner=(id,selectedCourse='arduino')=>{owner=id;course=selectedCourse;panel.setContext({ownerId:id,courseId:course,lessonId:'led',platformKey:course==='arduino'?'wokwi':'python',ready:!!id,accountLabel:id||''},{suggestedBoard:course==='arduino'?'arduino-uno-r3':'microbit-v2'})};
setOwner(null);window.fixtureReady=true;
</script></body></html>'''

checks=[];errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    context=browser.new_context(viewport={'width':1280,'height':900},accept_downloads=True)
    def route(r):
        path=urlparse(r.request.url).path
        files={'/HardwarePanel.js':ROOT/'frontend/src/modules/hardware/HardwarePanel.js','/hardware.css':ROOT/'frontend/src/assets/css/pages/hardware.css','/variables.css':ROOT/'frontend/src/assets/css/variables.css'}
        if path=='/':r.fulfill(status=200,content_type='text/html',body=HTML)
        elif path in files:r.fulfill(status=200,content_type='text/javascript' if path.endswith('.js') else 'text/css',body=files[path].read_text())
        else:r.abort()
    context.route('**/*',route)
    page=context.new_page();page.set_default_timeout(7000);page.on('pageerror',lambda error:errors.append(str(error)))
    try:
        page.goto('https://hardware-fixture.test/',wait_until='domcontentloaded');page.wait_for_function('window.fixtureReady===true')
        assert page.evaluate('calls.length')==0
        page.locator('#hardwarePanel>summary').click()
        expect(page.locator('#hardwareSource')).to_be_disabled()
        expect(page.locator('#hardwareConnect')).to_be_disabled()
        assert page.evaluate('calls.length')==0
        checks.append('guest and page load never request a device or compile')
        page.evaluate('setOwner("owner-a")');page.locator('#hardwarePanel>summary').click()
        page.wait_for_function('calls.filter(c=>c.kind==="status").length===1')
        page.wait_for_function('calls.filter(c=>c.kind==="warmup").length===1')
        assert page.evaluate('calls.filter(c=>["compile","connect","flash"].includes(c.kind)).length')==0
        page.locator('#hardwarePanel>summary').click()
        page.wait_for_function('calls.filter(c=>c.kind==="warmup-cancel").length===1')
        page.locator('#hardwarePanel>summary').click()
        page.wait_for_function('calls.filter(c=>c.kind==="warmup").length===2')
        checks.append('explicit Uno panel opening prepares the service once without source/device operations and closing cancels background preparation')
        # A returning learner can read existing firmware without preparing or
        # flashing another program, starting from an empty page connection.
        page.locator('#hardwareMonitor>summary').click()
        expect(page.locator('#hardwareMonitorStart')).to_have_text('Kết nối và đọc Serial')
        page.locator('#hardwareMonitorStart').click()
        expect(page.locator('#hardwareSerialOutput')).to_contain_text('Serial fixture')
        assert page.evaluate('calls.filter(c=>c.kind==="compile"||c.kind==="flash").length')==0
        page.evaluate('dropUsb()')
        expect(page.locator('#hardwareStatus')).to_contain_text('USB đã ngắt kết nối')
        expect(page.locator('#hardwareConnect')).to_be_enabled()
        expect(page.locator('#hardwareMonitorStart')).to_have_text('Kết nối và đọc Serial')
        assert page.evaluate('panel.connection===null && watchers.size===0')
        page.evaluate('mode.monitorError=true')
        page.locator('#hardwareMonitorStart').click()
        expect(page.locator('#hardwareStatus')).to_contain_text('USB fixture detached')
        expect(page.locator('#hardwareConnect')).to_be_enabled()
        assert page.evaluate('panel.connection===null && watchers.size===0')
        page.evaluate('mode.monitorError=false;mode.monitorSilent=true')
        page.locator('#hardwareMonitorStart').click()
        expect(page.locator('#hardwareStatus')).to_contain_text('Chưa nhận dữ liệu Serial trong 8 giây',timeout=11000)
        expect(page.locator('#hardwareStatus')).to_contain_text('Serial.begin')
        page.evaluate('serialData("distance=12.5 cm\\n")')
        expect(page.locator('#hardwareStatus')).to_contain_text('Đang nhận dữ liệu Serial')
        expect(page.locator('#hardwareSerialOutput')).to_contain_text('distance=12.5 cm')
        page.locator('#hardwareMonitorStop').click()
        expect(page.locator('#hardwareStatus')).to_contain_text('Đã dừng đọc')
        page.locator('#hardwareDisconnect').click()
        expect(page.locator('#hardwareStatus')).to_contain_text('Đã đóng kết nối')
        page.locator('#hardwareMonitor>summary').click()
        page.evaluate('mode.monitorSilent=false;calls.length=0')
        checks.append('existing firmware read without compile/flash, unplug/error recovery, explicit reconnect and actionable no-data baud guidance')
        page.evaluate('panel.options.hasSample=false;panel.options.hasSaved=false;panel.updateControls()')
        expect(page.locator('#hardwareUseSample')).to_be_disabled();expect(page.locator('#hardwareUseSaved')).to_be_disabled()
        page.evaluate('panel.options.hasSample=true;panel.options.hasSaved=true;panel.updateControls()')
        page.locator('#hardwareUseSample').click();assert 'void setup()' in page.locator('#hardwareSource').input_value()
        page.evaluate('mode.status=false;panel.loadStatus(true)')
        expect(page.locator('.hardware-compiler-notice')).to_be_visible()
        expect(page.locator('.hardware-compiler-notice')).to_contain_text('Mã mẫu nguyên bản có thể nạp ngay')
        expect(page.locator('.hardware-compiler-notice')).to_contain_text('không cần tải HEX')
        previous_source=page.locator('#hardwareSource').input_value()
        page.evaluate('mode.statusNetworkError=true;panel.loadStatus(true)')
        expect(page.locator('#hardwareStatus')).to_contain_text('Chưa đọc được trạng thái')
        assert page.evaluate('panel.unoCompilerAvailable===null && panel.statusLoaded===false')
        assert page.locator('#hardwareSource').input_value()==previous_source
        page.evaluate('mode.statusNetworkError=false;panel.loadStatus(true)')
        expect(page.locator('.hardware-compiler-notice')).to_be_visible()
        previous=page.evaluate('calls.filter(c=>c.kind==="connect"||c.kind==="compile"||c.kind==="flash").length')
        page.locator('#hardwareReadExisting').click()
        expect(page.locator('#hardwareMonitor')).to_have_attribute('open','')
        assert page.evaluate('calls.filter(c=>c.kind==="connect"||c.kind==="compile"||c.kind==="flash").length')==previous
        page.locator('#hardwareMonitor>summary').click()
        expect(page.locator('#hardwarePrepare')).to_be_enabled()
        page.evaluate('mode.remoteCompile=true')
        page.locator('#hardwarePrepare').click();expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        expect(page.locator('.hardware-compiler-notice')).to_be_hidden()
        page.evaluate('mode.remoteCompile=false')
        expect(page.locator('#hardwareFlash')).to_be_disabled()
        assert page.evaluate('calls.filter(c=>c.kind==="connect").length')==0
        page.locator('#hardwareConnect').click();expect(page.locator('#hardwareFlash')).to_be_enabled()
        page.locator('#hardwareFlash').click();expect(page.locator('#hardwareStatus')).to_contain_text('đọc đối chiếu')
        assert page.locator('#hardwareStatus').get_attribute('data-state')=='success'
        checks.append('compile does not flash until explicit device selection and upload')
        page.locator('#hardwareSource').fill('void setup() {}\nvoid loop() { delay(10); }')
        expect(page.locator('#hardwareFlash')).to_be_disabled();expect(page.locator('#hardwareDownloadHex')).to_be_disabled()
        page.locator('#hardwarePrepare').click();expect(page.locator('#hardwareFlash')).to_be_enabled()
        page.evaluate('mode.unknownFlash=true');page.locator('#hardwareFlash').click()
        expect(page.locator('#hardwareStatus')).to_contain_text('Chưa nhận được xác nhận')
        assert page.locator('#hardwareStatus').get_attribute('data-state')=='error'
        page.evaluate('mode.unknownFlash=false')
        checks.append('source edits invalidate firmware and unacknowledged flash never reports success')
        page.evaluate('mode.compileError=true');page.locator('#hardwarePrepare').click()
        expect(page.locator('#hardwareDiagnostics pre')).to_contain_text('Dòng 7, cột 3: expected semicolon')
        expect(page.locator('#hardwareMonitorStart')).to_be_enabled()
        assert page.evaluate('window.bad') is None
        page.evaluate('mode.compileError=false')
        page.locator('#hardwarePrepare').click();expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        with page.expect_download() as download:page.locator('#hardwareDownloadHex').click()
        assert Path(download.value.path()).read_text()==':00000001FF\n'
        checks.append('structured compiler diagnostics are text and downloadable firmware is exact')
        page.locator('#hardwareSaveSource').click();expect(page.locator('#hardwareStatus')).to_contain_text('Đã giữ mã')
        assert page.evaluate('calls.find(c=>c.kind==="save").owner')=='owner-a'
        page.locator('#hardwareMonitor>summary').click();page.locator('#hardwareMonitorStart').click()
        expect(page.locator('#hardwareSerialOutput')).to_contain_text('<b>not HTML</b>')
        assert page.locator('#hardwareSerialOutput b').count()==0
        page.locator('#hardwareMonitorStop').click();expect(page.locator('#hardwareStatus')).to_contain_text('Đã dừng đọc')
        checks.append('explicit account save and bounded inert serial monitor')
        page.evaluate('mode.holdFlash=true');page.locator('#hardwareFlash').click();expect(page.locator('#hardwareCancel')).to_be_visible()
        page.locator('#hardwareCancel').click();expect(page.locator('#hardwareStatus')).to_contain_text('Đã hủy')
        expect(page.locator('#hardwareCancel')).to_be_hidden();expect(page.locator('#hardwareConnect')).to_be_enabled()
        page.evaluate('mode.holdFlash=false;mode.holdCompile=true')
        page.locator('#hardwarePrepare').click();page.wait_for_function('typeof releaseCompile==="function"')
        page.evaluate('setOwner("owner-b");releaseCompile()')
        expect(page.locator('#hardwareSource')).to_have_value('')
        expect(page.locator('#hardwareDownloadHex')).to_be_disabled()
        page.wait_for_function('panel.busy===false')
        checks.append('cancel cleans device state and stale compile cannot cross account scope')
        page.evaluate('mode.holdCompile=false;mode.holdConnect=true')
        page.locator('#hardwarePanel>summary').click();page.locator('#hardwareConnect').click();page.wait_for_function('typeof releaseConnect==="function"')
        previous=page.evaluate('calls.filter(c=>c.kind==="disconnect").length')
        page.evaluate('setOwner("owner-c")')
        page.wait_for_function('panel.busy===false')
        assert page.evaluate('panel.connection===null')
        page.evaluate('releaseConnect()')
        page.wait_for_function('(count)=>calls.filter(c=>c.kind==="disconnect").length>count',arg=previous)
        page.wait_for_function('panel.busy===false')
        expect(page.locator('#hardwareSource')).to_have_value('')
        checks.append('device granted after account change is closed instead of attached to new owner')
        page.evaluate('mode.holdConnect=false;setOwner("owner-c","microbit")');page.locator('#hardwarePanel>summary').click()
        expect(page.locator('#hardwareBoard')).to_have_value('microbit-v2')
        expect(page.locator('#hardwareSourceSize')).to_contain_text('20.480')
        page.locator('#hardwareUseSample').click();page.locator('#hardwarePrepare').click();expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        page.locator('#hardwareBoard').select_option('microbit-v1');expect(page.locator('#hardwareDownloadHex')).to_be_disabled()
        page.locator('#hardwarePrepare').click();expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        page.locator('#hardwareConnect').click();expect(page.locator('#hardwareFlash')).to_be_enabled()
        page.locator('#hardwareFlash').click();expect(page.locator('#hardwareStatus')).to_contain_text('xác nhận nhận chương trình')
        checks.append('microbit board changes invalidate artifacts and use transport acknowledgement wording')
        page.evaluate('mode.usb=false;panel.updateControls()');expect(page.locator('#hardwareConnect')).to_be_disabled()
        expect(page.locator('#hardwareDownloadHex')).to_be_enabled()
        with page.expect_download() as download:page.locator('#hardwareDownloadHex').click()
        assert download.value.suggested_filename.endswith('microbit-v1.hex')
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)<=innerWidth+1')
        page.screenshot(path='/tmp/strobot-hardware-panel-mobile.png')
        page.evaluate('setOwner(null,"microbit")')
        expect(page.locator('#hardwareSource')).to_have_value('');expect(page.locator('#hardwareFlash')).to_be_disabled()
        page.evaluate('setOwner("owner-d");mode.holdCompile=true;delete window.releaseCompile')
        page.locator('#hardwarePanel>summary').click();page.locator('#hardwareUseSample').click();page.locator('#hardwarePrepare').click()
        page.wait_for_function('typeof releaseCompile==="function"')
        page.evaluate('panel.destroy()');expect(page.locator('#host')).to_be_hidden()
        assert page.evaluate('panel.hasDraft()') is False
        page.evaluate('releaseCompile()')
        assert not errors,errors
        checks.append('unsupported USB retains firmware download; mobile layout and logout cleanup')
    except Exception:
        print(json.dumps({'page_errors':errors},ensure_ascii=False),flush=True)
        raise
    finally:context.close();browser.close()
result={'checks':checks,'passed':len(checks),'page_errors':errors,'physical_hardware_tested':False,'live_compilation_or_usb_calls':0}
Path(args.output).write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps(result,ensure_ascii=False,indent=2))
