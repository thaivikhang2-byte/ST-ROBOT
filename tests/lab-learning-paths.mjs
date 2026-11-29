// Educational content and runnable-source contracts. No live providers, AI or servers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {getLabLearningPath, getLabProject} from '../frontend/src/modules/learning/LabLearningPaths.js';

const registry = {window: {}};
vm.runInNewContext(fs.readFileSync(new URL('../frontend/src/data/lab-platforms.js', import.meta.url), 'utf8'), registry);
const sequence = {
    arduino: ['led', 'timing', 'distance', 'alarm', 'project'],
    microbit: ['matrix', 'buttons', 'light', 'counter', 'project'],
    'vex-iq': ['drive', 'turn', 'detect', 'mission', 'control'],
    'lego-spike': ['mechanism', 'colors', 'sort', 'state', 'project'],
    'vex-vr': ['sequence', 'loop', 'avoid', 'search', 'experiment'],
};
const difficulty = ['Cơ bản', 'Trung bình', 'Nâng cao'];
const text = (value, label, minimum = 10) => {
    assert.equal(typeof value, 'string', `${label}: text is required`);
    assert.ok(value.trim().length >= minimum, `${label}: explanation is too short to guide a learner`);
    assert.ok(!value.includes('\0'), `${label}: invalid control character`);
};
const list = (value, label, minimum = 1) => {
    assert.ok(Array.isArray(value) && value.length >= minimum, `${label}: missing learning material`);
    for (const item of value) text(item, label, 3);
};
const all = [];
let paths = 0;
for (const [courseId, platforms] of Object.entries(registry.window.STROBOT_COURSE_LABS)) {
    for (const platformKey of platforms) {
        const label = `${courseId}/${platformKey}`;
        const learningPath = getLabLearningPath(courseId, platformKey);
        assert.ok(learningPath, `${label}: no progressive practice path`);
        text(learningPath.title, `${label}/title`);
        text(learningPath.intro, `${label}/intro`, 40);
        assert.equal(learningPath.projects.length, 5, `${label}: five progressive projects required`);
        assert.deepEqual(learningPath.projects.map(project => project.lessonId), sequence[courseId], `${label}: projects must stay in their own lesson/save scope`);
        assert.equal(new Set(learningPath.projects.map(project => project.title)).size, 5, `${label}: project titles repeat`);
        assert.equal(new Set(learningPath.projects.map(project => project.steps.map(step => step.instruction).join('\n'))).size, 5, `${label}: every project needs its own procedure`);
        let previousDifficulty = -1;
        for (const [index, project] of learningPath.projects.entries()) {
            const id = `${label}/${project.id}`;
            assert.equal(project.id, `p${index + 1}`, `${id}: stable progression ID`);
            assert.deepEqual(getLabProject(courseId, project.lessonId, platformKey), project, `${id}: resolver selected a different project`);
            text(project.title, `${id}/title`, 5);
            for (const field of ['goal', 'reflection', 'next']) text(project[field], `${id}/${field}`, 15);
            assert.ok(Number.isInteger(project.minutes) && project.minutes >= 5 && project.minutes <= 180, `${id}: unrealistic or missing duration`);
            const level = difficulty.indexOf(project.difficulty);
            assert.ok(level >= 0 && level >= previousDifficulty, `${id}: difficulty does not progress`);
            previousDifficulty = level;
            list(project.prerequisites, `${id}/prerequisites`);
            list(project.materials, `${id}/materials`);
            list(project.deliverables, `${id}/deliverables`);
            assert.ok(project.steps.length >= 7 && project.steps.length <= 24, `${id}: the task needs explicit, bounded steps`);
            for (const [stepIndex, step] of project.steps.entries()) {
                assert.equal(step.id, `s${stepIndex + 1}`, `${id}: unstable step ID`);
                text(step.title, `${id}/${step.id}/title`, 5);
                text(step.instruction, `${id}/${step.id}/instruction`, 35);
                text(step.check, `${id}/${step.id}/check`, 15);
            }
            assert.ok(project.checks.length >= 3 && project.checks.length <= 8, `${id}: baseline, changed-input and fault/boundary tests required`);
            for (const [checkIndex, check] of project.checks.entries()) {
                assert.equal(check.id, `c${checkIndex + 1}`, `${id}: unstable test ID`);
                text(check.action, `${id}/${check.id}/action`, 5);
                text(check.expected, `${id}/${check.id}/expected`, 15);
            }
            assert.ok(project.troubleshooting.length >= 2, `${id}: missing recovery instructions`);
            for (const issue of project.troubleshooting) {
                text(issue.symptom, `${id}/symptom`, 5);
                text(issue.fix, `${id}/fix`, 20);
            }
            if (['circuit', 'phet', 'local'].includes(platformKey)) {
                assert.ok(!project.code, `${id}: circuit/model project pretends to execute code`);
            } else if (project.code) {
                text(project.code.language, `${id}/language`, 3);
                assert.equal(project.code.extension, ['wokwi', 'avr'].includes(platformKey) ? 'ino' : 'py', `${id}: wrong code runtime`);
                text(project.code.source, `${id}/source`, 80);
                if (platformKey === 'avr') assert.doesNotMatch(project.code.source, /pulseIn\s*\(|UltrasonicSensor|from microbit/, `${id}: LED-only AVR exercise assumes unavailable hardware`);
            }
            all.push({courseId, platformKey, project, id});
        }
        assert.equal(learningPath.projects[0].difficulty, 'Cơ bản', `${label}: first project should be accessible`);
        assert.equal(learningPath.projects[4].difficulty, 'Nâng cao', `${label}: final project should combine skills`);
        paths++;
    }
}
assert.equal(paths, 13);
assert.equal(all.length, 65);
assert.equal(getLabLearningPath('unknown', 'local'), null);
assert.equal(getLabLearningPath('microbit', 'wokwi'), null);
assert.equal(getLabProject('arduino', 'calibration', 'wokwi'), null, 'Optional original lessons must not be assigned another project\'s save scope');

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'strobot-learning-paths-'));
try {
    const python = all.filter(item => item.project.code?.extension === 'py').map(item => ({id: item.id, code: item.project.code.source}));
    const pythonFile = path.join(temporary, 'python.json');
    fs.writeFileSync(pythonFile, JSON.stringify(python));
    const parsed = spawnSync('python3', ['-c', 'import ast,json,sys\nfor item in json.load(open(sys.argv[1])): ast.parse(item["code"], filename=item["id"])', pythonFile], {encoding: 'utf8', timeout: 10000});
    assert.equal(parsed.status, 0, parsed.stderr);
    const microbitFile = path.join(temporary, 'microbit.json');
    fs.writeFileSync(microbitFile, JSON.stringify(Object.fromEntries(all.filter(item => item.platformKey === 'python').map(item => [item.project.id, item.project.code.source]))));
    // Execute the actual displayed programs with declared button/light/time
    // inputs. This verifies their logic, not the provider's rendered simulator.
    const microbitContract = String.raw`
import contextlib,io,json,sys,types
programs=json.load(open(sys.argv[1]))
class Finished(BaseException): pass
def execute(code,events):
    state={'index':0,'now':events[0].get('t',0),'consumed':set(),'trace':[]}
    def current(): return events[state['index']]
    class Button:
        def __init__(self,name): self.name=name
        def is_pressed(self): return bool(current().get(self.name,0))
        def get_presses(self):
            if self.name in state['consumed']: return 0
            state['consumed'].add(self.name)
            return int(current().get(self.name,0))
        def was_pressed(self): return bool(self.get_presses())
    class Display:
        def show(self,value,**kwargs): state['trace'].append((state['now'],str(value)))
        def clear(self): state['trace'].append((state['now'],'CLEAR'))
        def scroll(self,value,**kwargs): self.show(value)
        def read_light_level(self): return current().get('light',80)
    class Image:
        HEART='HEART'; HAPPY='HAPPY'; SAD='SAD'; YES='YES'; NO='NO'
        def __init__(self,value): self.value=value
        def __str__(self): return self.value
    def sleep(ms):
        state['now']+=ms;state['index']+=1;state['consumed'].clear()
        if state['index']>=len(events): raise Finished()
        state['now']=current().get('t',state['now'])
    module=types.ModuleType('microbit')
    module.button_a=Button('a');module.button_b=Button('b');module.display=Display()
    module.Image=Image;module.sleep=sleep;module.running_time=lambda:state['now']
    sys.modules['microbit']=module
    try:
        with contextlib.redirect_stdout(io.StringIO()): exec(compile(code,'microbit-path','exec'),{'__name__':'__main__'})
    except Finished: pass
    return state['trace']
def symbols(trace): return [value for _,value in trace]
blink=execute(programs['p1'],[{},{}])
assert blink[:2]==[(0,'HEART'),(500,'CLEAR')],blink
buttons=execute(programs['p2'],[{}, {'a':1}, {'b':1}, {'a':1,'b':1}])
assert symbols(buttons)[-4:]==['CLEAR','HAPPY','SAD','HEART'],buttons
light=execute(programs['p3'],[{'light':80},{'light':79},{'light':80},{'light':81}])
assert symbols(light)[-3:]==['HEART','CLEAR','CLEAR'],light
count=execute(programs['p4'],[{}, {'a':1}, {'a':1}, {'b':1}, {'b':1}, {'a':1}])
assert symbols(count)[-6:]==['0','1','2','0','0','1'],count
saturated=execute(programs['p4'],[{'a':12},{'a':3},{'a':1,'b':1}])
assert symbols(saturated)[-3:]==['9','9','0'],saturated
events=[{'t':0,'a':1},{'t':1000,'a':1},{'t':2000,'b':1},{'t':7000},{'t':8000,'a':1}]+[{'t':t} for t in range(9000,14000,1000)]
countdown=execute(programs['p5'],events)
assert (1000,'4') in countdown,countdown
assert (2000,'0') in countdown,countdown
assert [(t,value) for t,value in countdown if value=='YES']==[(13000,'YES')],countdown
print('MicroPython: blink timing, four button states, light boundary, count/reset/saturation and countdown cancellation passed')
`;
    const microbit = spawnSync('python3', ['-c', microbitContract, microbitFile], {encoding: 'utf8', timeout: 10000});
    assert.equal(microbit.status, 0, microbit.stderr);
    process.stdout.write(microbit.stdout);

    const planningFile = path.join(temporary, 'gears-planning.json');
    fs.writeFileSync(planningFile, JSON.stringify(getLabProject('vex-vr','search','gears').code.source));
    const planningContract = String.raw`
import contextlib,io,json,sys,types
source=json.load(open(sys.argv[1]))
def execute(code):
    calls=[]
    class Motor:
        def __init__(self): self.position=0;self.is_running=False;self.is_stalled=False
    class Tank:
        def __init__(self,*unused): self.left_motor=Motor();self.right_motor=Motor()
        def on_for_degrees(self,left,right,degrees,**unused):
            calls.append((left,right,degrees))
            self.left_motor.position+=degrees if left>0 else -degrees
            self.right_motor.position+=degrees if right>0 else -degrees
        def off(self,**unused): pass
    class GPS:
        def __init__(self,*unused): self.position=[0,0,0]
    modules={name:types.ModuleType(name) for name in ['ev3dev2','ev3dev2.motor','ev3dev2.sensor','ev3dev2.sensor.virtual']}
    modules['ev3dev2.motor'].MoveTank=Tank
    modules['ev3dev2.motor'].OUTPUT_A='A';modules['ev3dev2.motor'].OUTPUT_B='B'
    modules['ev3dev2.sensor'].INPUT_4='in4';modules['ev3dev2.sensor.virtual'].GPSSensor=GPS
    sys.modules.update(modules)
    output=io.StringIO()
    with contextlib.redirect_stdout(output): exec(compile(code,'gears-planner','exec'),{'__name__':'__main__'})
    return calls,output.getvalue()
calls,output=execute(source)
assert 'Forward steps: 5' in output,output
assert len([call for call in calls if call[0]>0 and call[1]>0])==5,calls
assert 'Cell reached: (3, 2)' in output,output
blocked=source.replace('BLOCKED = {(1, 0), (1, 1)}','BLOCKED = {(1, 0), (1, 1), (1, 2)}')
assert blocked!=source
calls,output=execute(blocked)
assert 'NO_PATH' in output and not calls,(output,calls)
print('Gears planning: five declared grid moves; closed wall produces NO_PATH without motor commands (host model, not 3D execution)')
`;
    const planning = spawnSync('python3', ['-c', planningContract, planningFile], {encoding:'utf8',timeout:10000});
    assert.equal(planning.status,0,planning.stderr);
    process.stdout.write(planning.stdout);

    const arduinoHost = String.raw`
#include <iostream>
#include <sstream>
#include <cstdint>
#include <stdexcept>
using byte=unsigned char;
const int LED_BUILTIN=13,INPUT=0,OUTPUT=1,HIGH=1,LOW=0;
unsigned long clockUs=0,fakeEchoUs=0;
int pinValues[64]={};
void pinMode(int,int){}
void digitalWrite(int pin,int value){
 if(pin<0||pin>=64)throw std::runtime_error("invalid pin");
 pinValues[pin]=value;
 std::cout<<"W "<<clockUs/1000<<" "<<pin<<" "<<value<<"\n";
}
void delay(unsigned long ms){clockUs+=ms*1000;}
void delayMicroseconds(unsigned int us){clockUs+=us;}
unsigned long millis(){return clockUs/1000;}
unsigned long pulseIn(int,int,unsigned long){return fakeEchoUs;}
struct SerialHost{
 std::ostringstream line;
 void begin(unsigned long){}
 template<class T>void print(const T& value){line<<value;}
 template<class T>void println(const T& value){line<<value;std::cout<<"S "<<line.str()<<"\n";line.str("");line.clear();}
 void println(){std::cout<<"S "<<line.str()<<"\n";line.str("");line.clear();}
}Serial;
`;
    function runSketch(item, source, driver, suffix = '') {
        const name = `${item.platformKey}-${item.project.id}${suffix}`;
        const sourceFile = path.join(temporary, name + '.cpp');
        const binary = path.join(temporary, name);
        fs.writeFileSync(sourceFile, arduinoHost + '\n' + source + '\nint main(){setup();' + driver + '\n}\n');
        const compiled = spawnSync('g++', ['-std=c++11', sourceFile, '-o', binary], {encoding: 'utf8', timeout: 15000});
        assert.equal(compiled.status, 0, `${item.id}: ${compiled.stderr}`);
        const run = spawnSync(binary, [], {encoding: 'utf8', timeout: 5000});
        assert.equal(run.status, 0, `${item.id}: program did not finish a bounded test: ${run.stderr}`);
        const lines = run.stdout.trim().split('\n');
        return {
            writes: lines.filter(line => line.startsWith('W ')).map(line => line.slice(2).split(' ').map(Number)),
            serial: lines.filter(line => line.startsWith('S ')).map(line => line.slice(2)),
            results: lines.filter(line => line.startsWith('R ')).map(line => line.slice(2).split(' ').map(Number)),
        };
    }
    const inputs = [30, 19, 20, 22, -1, 25, 26, 22];
    for (const item of all.filter(value => ['avr', 'wokwi'].includes(value.platformKey))) {
        assert.ok(item.project.code, `${item.id}: no runnable sketch`);
        const source = item.project.code.source;
        let driver = 'loop();';
        if (item.platformKey === 'wokwi' && item.project.id === 'p3') {
            driver = 'for(int cm:{10,20,30,-1}){fakeEchoUs=cm<0?0:cm*58;loop();}';
        } else if (item.platformKey === 'wokwi' && item.project.id === 'p4') {
            driver = 'for(int cm:{19,20,21,-1,20}){fakeEchoUs=cm<0?0:cm*58;loop();std::cout<<"R "<<cm<<" "<<pinValues[8]<<"\\n";}';
        } else if (item.platformKey === 'wokwi' && item.project.id === 'p5') {
            driver = `for(int cm:{${inputs.join(',')}}){fakeEchoUs=cm<0?0:cm*58;loop();std::cout<<"R "<<cm<<" "<<pinValues[8]<<" "<<pinValues[7]<<" "<<alarm<<"\\n";}`;
        }
        const run = runSketch(item, source, driver);
        const ledPin = item.platformKey === 'avr' ? 13 : 8;
        const led = run.writes.filter(([, pin]) => pin === ledPin).map(([at, , state]) => [at, state]);
        const valueAt = at => led.filter(([time]) => time <= at).at(-1)?.[1];
        if (item.project.id === 'p1') assert.deepEqual(led, [[0, 1], [500, 0]], `${item.id}: 500/500 blink`);
        if (item.platformKey === 'avr') {
            if (item.project.id === 'p2') assert.deepEqual(led, [[0, 1], [200, 0]], `${item.id}: 20% duty cycle`);
            if (item.project.id === 'p3') {
                const durations = [];
                for (let index = 0; index + 1 < led.length; index++) if (led[index][1] === 1) durations.push(led[index + 1][0] - led[index][0]);
                assert.deepEqual(durations, [500, 500, 500, 100, 100, 100], `${item.id}: declared Echo samples must produce one/two long pulses and three short error pulses`);
            }
            if (item.project.id === 'p4') {
                assert.deepEqual([1000, 5000, 9000].map(valueAt), [1, 0, 0], `${item.id}: strict distance threshold`);
                assert.equal(led.filter(([at, value]) => at >= 13000 && value === 1).length, 3, `${item.id}: invalid sample error pattern`);
            }
            if (item.project.id === 'p5') assert.deepEqual([1000, 5000, 9000, 13000, 17600, 21000, 25000, 29000].map(valueAt), [0, 1, 1, 1, 1, 1, 0, 0], `${item.id}: hysteresis retains state across exact boundaries and invalid sample`);
        } else {
            if (item.project.id === 'p2') {
                const redHigh = run.writes.filter(([, pin, value]) => pin === 8 && value === 1).map(([at]) => at);
                const greenHigh = run.writes.filter(([, pin, value]) => pin === 7 && value === 1).map(([at]) => at);
                assert.deepEqual(redHigh, [0], `${item.id}: red starts the cycle`);
                assert.deepEqual(greenHigh, [1000], `${item.id}: green follows after red's 1000 ms phase`);
            }
            if (item.project.id === 'p3') assert.deepEqual(run.serial, ['Distance cm: 10', 'Distance cm: 20', 'Distance cm: 30', 'SENSOR_ERROR'], `${item.id}: cm conversion and explicit timeout`);
            if (item.project.id === 'p4') assert.deepEqual(run.results, [[19, 1], [20, 0], [21, 0], [-1, 1], [20, 0]], `${item.id}: near/far/error/recovery outputs`);
            if (item.project.id === 'p5') {
                assert.deepEqual(run.results.map(row => row.slice(1)), [[0, 1, 0], [1, 0, 1], [1, 0, 1], [1, 0, 1], [1, 0, 1], [1, 0, 1], [0, 1, 0], [0, 1, 0]], `${item.id}: red/green/state must agree, including error retention`);
                const testSource = source.replace('USE_TEST_SEQUENCE = false', 'USE_TEST_SEQUENCE = true');
                assert.notEqual(testSource, source, `${item.id}: declared repeatable sequence is missing`);
                const selfTest = runSketch(item, testSource, 'for(int index=0;index<8;index++){loop();std::cout<<"R "<<pinValues[8]<<" "<<pinValues[7]<<" "<<alarm<<"\\n";}', '-sequence');
                assert.deepEqual(selfTest.results, run.results.map(row => row.slice(1)), `${item.id}: built-in declared data and sensor input path disagree`);
            }
        }
    }
    console.log('Arduino: all ten sketches compiled/executed; LED timing, data encoding, distance conversion, threshold/error recovery and hysteresis passed.');
} finally {
    fs.rmSync(temporary, {recursive: true, force: true});
}

console.log(`Learning paths: ${paths} course/platform paths, ${all.length} scoped projects; step-by-step builds, test cases, progression and Python syntax passed. No live lab or hardware claims.`);
