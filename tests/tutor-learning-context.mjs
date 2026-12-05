import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTutorLearningContext } from '../frontend/src/services/TutorLearningContext.js';
import { tutorContextPrompt, validateTutorLearningContext } from '../ai-server/tutor-context.mjs';
import { createAiClient, AiRequestError, AI_ACCOUNT_CODES, AI_SERVICE_ORIGIN } from '../frontend/src/services/AiService.js';

const courses = JSON.parse(readFileSync(new URL('../ai-server/curriculum.json', import.meta.url)));
const readKeys = [];
const forbidden = 'private-auth-value-never-send';
const records = {
  arduino: { led: { done: true, note: 'Bản đã lưu', password: forbidden }, timing: { done: false } },
  microbit: { matrix: { done: true }, notARealLesson: { done: true, note: forbidden } },
};
const storage = { getItem(key) {
  readKeys.push(key);
  if (key === 'strobot.original.course.v3') return JSON.stringify(records);
  if (key === 'strobot.quiz.history.v1') return JSON.stringify([{courseId: 'arduino', lessonId: 'led', correct: 2, total: 3, accessToken: forbidden}]);
  throw new Error('Forbidden private storage key');
}};
const report = buildTutorLearningContext({ courses, courseId: 'arduino', lessonId: 'led', storage,
  currentRecord: {done: true, note: 'Bản nháp tôi vừa sửa', observation: 'LED sáng', secret: forbidden} });
assert.deepEqual(readKeys, ['strobot.original.course.v3', 'strobot.quiz.history.v1']);
assert.equal(report.currentLesson.journal.note, 'Bản nháp tôi vừa sửa');
assert.deepEqual(report.courses.find(c => c.courseId === 'arduino').completedLessonIds, ['led']);
assert.deepEqual(report.courses.find(c => c.courseId === 'microbit').completedLessonIds, ['matrix']);
assert.equal(report.quizHistory[0].correct, 2);
assert.ok(!JSON.stringify(report).includes(forbidden));
assert.deepEqual(validateTutorLearningContext(report, 'arduino', 'led'), report);
assert.equal(buildTutorLearningContext({courses, courseId: 'other', lessonId: 'led'}), undefined);
assert.equal(buildTutorLearningContext({courses, courseId: 'arduino', lessonId: 'other'}), undefined);

const prompt = tutorContextPrompt({educationalContext: report, platformKey: 'avr'}, 'arduino', 'led');
for (const word of ['CircuitJS', 'AVR8js', 'Wokwi', 'PhET', 'Bàn thí nghiệm', 'Bản nháp tôi vừa sửa']) assert.ok(prompt.includes(word), word);
assert.match(prompt, /không cần nhìn bên trong iframe/);
assert.match(prompt, /không gọi nó là điểm chấm/);
assert.match(tutorContextPrompt({}, 'microbit'), /Python Editor/);
assert.match(tutorContextPrompt({}, 'microbit'), /MicroPython/);
assert.doesNotMatch(tutorContextPrompt({}, 'microbit'), /Scratch|Arcade|TypeScript/);
for (const invalid of [
  {...report, accessToken: forbidden},
  {...report, source: 'postgresql-account'},
  {...report, currentLesson: {...report.currentLesson, courseId: 'microbit'}},
  {...report, currentLesson: {...report.currentLesson, journal: {note: 'x'.repeat(1601)}}},
  {...report, currentLesson: {...report.currentLesson, journal: {token: forbidden}}},
  {...report, courses: [...report.courses, report.courses[0]]},
  {...report, quizHistory: [{courseId: 'arduino', correct: 99, total: 2}]},
]) assert.throws(() => validateTutorLearningContext(invalid, 'arduino', 'led'));

const OWNER = '801c1c06-4236-4d99-9b02-234371f35755';
const CONVERSATION = '6ff63b39-e413-40fb-ab4e-f27fb722381d';
const REQUEST_ID = '056698db-55eb-415f-9d09-cb9b6590af44';
const payload = {course: 'arduino', lesson: 'led', question: 'Nên chọn nền tảng nào?',
  platformKey: 'avr', learningLevel: 'beginner', history: [], educationalContext: report};
const json = value => new Response(JSON.stringify(value), {headers: {'Content-Type': 'application/json'}});
const events = [], metadata = [];
const account = {
  configured: true, baseUrl: 'https://accounts.example/api', user: {id: OWNER},
  async ready() { return this.user; },
  async request(path, options) {
    events.push(['agent', path, options.body]);
    return {message: 'AVR8js cho thử LED; Wokwi phù hợp mạch có cảm biến.', conversationId: CONVERSATION,
      contextSources: {source: 'postgresql-account', savedLearning: true, hasSnapshot: true, snapshotRevision: 3}};
  },
};
const client = createAiClient({ account, fetchImpl: async () => { throw new Error('Must not call legacy'); } });
const beforeAccountRequest = async () => { events.push(['sync']); return {status: 'synced'}; };
assert.match(await client.requestReply('/api/tutor', payload, {beforeAccountRequest, onContext: data => metadata.push(data)}), /AVR8js/);
assert.equal(events[0][0], 'sync');
assert.deepEqual(events[1], ['agent', '/v1/ai/agent/chat', {mode: 'EDUCATIONAL', message: payload.question,
  courseSlug: 'arduino', lessonSlug: 'led', selectedPlatformKey: 'avr', learningLevel: 'beginner'}]);
assert.equal(metadata[0].source, 'postgresql-account');
assert.equal(metadata[0].snapshotRevision, 3);
assert.equal(metadata[0].pendingSync, false);
assert.ok(!JSON.stringify(events[1]).includes('Bản nháp'), 'Authenticated chat must load own records on the server');
await client.requestReply('/api/tutor', payload);
assert.equal(events.at(-1)[2].conversationId, CONVERSATION);
client.resetConversation();
await client.requestReply('/api/tutor', payload);
assert.ok(!Object.hasOwn(events.at(-1)[2], 'conversationId'));
await client.requestReply('/api/tutor', payload, {beforeAccountRequest: async () => ({status: 'conflict'}), onContext: data => metadata.push(data)});
assert.equal(metadata.at(-1).pendingSync, true);

// The ordinary site chat must use the same owner-aware agent after login; it
// has its own conversation and lets the server load all-course learning data.
await client.requestReply('/api/home-chat', {question: 'Tiến độ học của tôi thế nào?', history: [{role:'user',content:'Untrusted browser history'}]}, {beforeAccountRequest});
assert.deepEqual(events.at(-1), ['agent', '/v1/ai/agent/chat', {mode:'EDUCATIONAL',message:'Tiến độ học của tôi thế nào?'}]);
await client.requestReply('/api/home-chat', {question: 'Nên luyện tiếp ở Lab nào?'});
assert.equal(events.at(-1)[2].conversationId, CONVERSATION);
client.resetConversation('/api/home-chat');
await client.requestReply('/api/home-chat', {question: 'Bắt đầu trao đổi mới'});
assert.ok(!Object.hasOwn(events.at(-1)[2], 'conversationId'));

for (const status of [0, 401, 403, 429, 503]) {
  let legacyCalls = 0;
  const failing = createAiClient({ account: {...account, async request() { throw Object.assign(new Error('Fixture'), {status}); }},
    fetchImpl: async () => { legacyCalls++; return json({reply: 'Not permitted fallback'}); } });
  await assert.rejects(failing.requestReply('/api/tutor', payload), error => error.code.startsWith('AI_')
    && error.api === account.baseUrl + '/v1/ai/agent/chat');
  await assert.rejects(failing.requestReply('/api/home-chat', {question: 'Tiến độ của tôi?'}), error => error.code.startsWith('AI_')
    && error.api === account.baseUrl + '/v1/ai/agent/chat');
  assert.equal(legacyCalls, 0, 'An account failure must never silently fall back to guest chat');
}

// The same HTTP 503 can mean an operator switch, missing model, or an upstream
// outage. Keep safe backend codes so both clients can explain the next action
// without copying arbitrary server messages or trying another AI service.
for (const path of ['/api/tutor', '/api/home-chat']) {
  for (const scenario of [
    { backendCode: 'FEATURE_DISABLED', code: 'AI_UNAVAILABLE', retryable: false, message: /bật agent/i },
    { backendCode: 'AI_MODEL_UNAVAILABLE', code: 'AI_MODEL', retryable: false, message: /mô hình|model/i },
    { backendCode: 'AI_PROVIDER_UNAVAILABLE', code: 'AI_UNAVAILABLE', retryable: true },
    { backendCode: 'AI_PROVIDER_AUTH_FAILED', code: 'AI_AUTH', retryable: false, stage: 'provider', message: /báo quản trị viên.*vẫn được giữ/i },
  ]) {
    let legacyCalls = 0;
    const calls = [];
    const failing = createAiClient({
      account: { ...account, async request(api, options) {
        calls.push({ api, options });
        throw Object.assign(new Error('Untrusted provider detail: ' + forbidden), {
          status: 503, code: scenario.backendCode, requestId: REQUEST_ID,
        });
      } },
      fetchImpl: async () => { legacyCalls++; throw new Error('Account failures cannot invoke legacy AI'); },
    });
    await assert.rejects(failing.requestReply(path, path === '/api/tutor' ? payload : { question: 'Tiến độ của tôi?' }), error => {
      assert.ok(error instanceof AiRequestError);
      assert.equal(error.code, scenario.code);
      assert.equal(error.backendCode, scenario.backendCode);
      assert.ok(AI_ACCOUNT_CODES.includes(error.backendCode));
      assert.equal(error.httpStatus, 503);
      assert.equal(error.requestId, REQUEST_ID);
      assert.equal(error.stage, scenario.stage || 'reply');
      assert.equal(error.api, account.baseUrl + '/v1/ai/agent/chat');
      assert.equal(error.retryable, scenario.retryable);
      if (scenario.message) assert.match(error.message, scenario.message);
      if (scenario.backendCode === 'AI_PROVIDER_AUTH_FAILED')
        assert.doesNotMatch(error.message, /Woku|Gemini|API key|Cấu hình AI/,
          'Students should report the shared connection issue, not configure provider credentials');
      assert.ok(!error.message.includes(forbidden));
      assert.ok(!JSON.stringify(error).includes(forbidden));
      return true;
    });
    assert.equal(calls.length, 1, 'Diagnostics must not issue status checks or replay a paid chat');
    assert.equal(calls[0].api, '/v1/ai/agent/chat');
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(legacyCalls, 0);
  }

  const failing = createAiClient({
    account: { ...account, async request() {
      throw Object.assign(new Error('Untrusted backend message: ' + forbidden), {
        status: 503, code: forbidden,
      });
    } },
    fetchImpl: async () => { throw new Error('Unknown backend codes cannot trigger fallback'); },
  });
  await assert.rejects(failing.requestReply(path, path === '/api/tutor' ? payload : { question: 'Xin chào' }), error => {
    assert.equal(error.code, 'AI_UNAVAILABLE');
    assert.equal(error.backendCode, undefined);
    assert.ok(!error.message.includes(forbidden));
    assert.ok(!JSON.stringify(error).includes(forbidden));
    return true;
  });
}

// Admin guidance distinguishes a rejected key from missing account/model access;
// it must not present either possibility as a proven bad key. A cached/offline
// profile cannot unlock provider setup instructions.
for (const path of ['/api/tutor', '/api/home-chat']) {
  for (const offline of [false, true]) {
    const failing = createAiClient({
      account: { ...account, sessionOffline: offline,
        user: {id: OWNER, isEmailVerified: true, permissions: ['ai:manage'],
          roles: [{group: 'MANAGER', scopeType: 'SYSTEM'}]},
        async request() { throw Object.assign(new Error(forbidden), {
          status: 503, code: 'AI_PROVIDER_AUTH_FAILED', requestId: REQUEST_ID,
        }); } },
      fetchImpl: async () => { throw new Error('Auth diagnostics cannot use another AI service'); },
    });
    await assert.rejects(failing.requestReply(path, path === '/api/tutor' ? payload : {question:'Xin chào'}), error => {
      assert.equal(error.code, 'AI_AUTH');
      assert.equal(error.retryable, false);
      assert.equal(error.requestId, REQUEST_ID);
      if (offline) assert.doesNotMatch(error.message, /Woku|Gemini|API key|Cấu hình AI/);
      else {
        assert.match(error.message, /khóa kết nối hoặc quyền của tài khoản\/model/);
        assert.match(error.message, /key Woku.*Woku.*key Gemini.*Google Gemini/);
      }
      assert.ok(!JSON.stringify(error).includes(forbidden));
      return true;
    });
  }

  // These are separate deliberate submissions. Auth quarantine remains an
  // auth diagnosis when the backend preserves that code; a later generic
  // unavailable response must not inherit an old diagnosis from browser cache.
  const sequence = ['AI_PROVIDER_AUTH_FAILED', 'AI_PROVIDER_AUTH_FAILED', 'AI_PROVIDER_UNAVAILABLE'];
  let requests = 0;
  const sequenced = createAiClient({ account: { ...account, async request() {
    throw Object.assign(new Error(forbidden), {status:503, code:sequence[requests++], requestId:forbidden});
  } }, fetchImpl: async () => { throw new Error('No automatic fallback'); } });
  for (const backendCode of sequence) await assert.rejects(
    sequenced.requestReply(path, path === '/api/tutor' ? payload : {question:'Câu hỏi được giữ'}), error => {
      assert.equal(error.backendCode, backendCode);
      assert.equal(error.retryable, backendCode !== 'AI_PROVIDER_AUTH_FAILED');
      assert.equal(error.requestId, undefined, 'Only safe UUID request IDs enter diagnostics');
      assert.ok(!JSON.stringify(error).includes(forbidden));
      return true;
    });
  assert.equal(requests, 3, 'No provider error may replay a paid chat automatically');
}
for (const path of ['/api/tutor', '/api/home-chat']) {
  for (const [backendCode, code, guidance] of [
    ['AI_REQUEST_LIMIT_EXCEEDED', 'AI_REQUEST', /giới hạn.*mô hình|giới hạn.*đăng ký|giới hạn.*model/i],
    ['AI_CAPABILITY_UNSUPPORTED', 'AI_MODEL', /ID model|mô hình|model/i],
    ['VALIDATION_ERROR', 'AI_REQUEST', /từ chối yêu cầu/i],
  ]) {
    let calls = 0;
    const failing = createAiClient({ account: { ...account, async request() {
      calls++;
      throw Object.assign(new Error(forbidden), { status: 400, code: backendCode });
    } }, fetchImpl: async () => { throw new Error('Rejected account requests cannot use a fallback'); } });
    await assert.rejects(failing.requestReply(path, path === '/api/tutor' ? payload : { question: 'Xin chào' }), error => {
      assert.equal(error.backendCode, backendCode);
      assert.equal(error.code, code);
      assert.equal(error.httpStatus, 400);
      assert.equal(error.retryable, false);
      assert.match(error.message, guidance);
      assert.ok(!error.message.includes(forbidden));
      return true;
    });
    assert.equal(calls, 1, 'A rejected request must not be sent again');
  }
}
for (const backendCode of [forbidden, 'AI_PROVIDER_UNAVAILABLE ' + forbidden, '__proto__', 503, { code: 'AI_PROVIDER_UNAVAILABLE' }]) {
  const error = new AiRequestError('Safe message', { backendCode });
  assert.equal(error.backendCode, undefined, 'Only declared account error codes can appear in diagnostics');
  assert.ok(!JSON.stringify(error).includes(forbidden));
}

const visionCalls = [], visionMetadata = [];
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0V8AAAAASUVORK5CYII=';
const vision = createAiClient({ account: {...account, async request(path,options) {
  visionCalls.push({path,options});
  return path.endsWith('status?mode=EDUCATIONAL') ? {supportsImages:true,economyEnabled:true,spendingEnabled:true}
    : {message:'Ảnh thấy LED.',contextSources:{savedLearning:true}};
}}, fetchImpl:async()=>{throw Error('Account images must never use public chat');} });
await vision.requestReply('/api/tutor', {...payload, images: [{dataUrl:'data:image/png;base64,'+png}]}, {onContext: info => visionMetadata.push(info)});
assert.deepEqual(visionCalls.map(call => call.path), ['/v1/ai/agent/status?mode=EDUCATIONAL','/v1/ai/agent/chat']);
assert.deepEqual(visionCalls[1].options.body.images,[{mimeType:'image/png',dataBase64:png}]);
assert.ok(!JSON.stringify(visionCalls).includes('Bản nháp tôi vừa sửa'));
assert.equal(visionMetadata[0].source, 'postgresql-account');
assert.equal(visionMetadata[0].vision, true);

let release;
const changing = {...account, request: () => new Promise(resolve => { release = resolve; })};
const race = createAiClient({account: changing, fetchImpl: async () => { throw new Error('No fallback'); }});
const request = race.requestReply('/api/tutor', payload);
while (!release) await new Promise(resolve => setTimeout(resolve, 0));
changing.user = {id: '31069412-7af9-491d-ad8b-96db148e15bd'};
release({message: 'Old owner reply', conversationId: CONVERSATION});
await assert.rejects(request, error => error.name === 'AbortError');

let capturedSignal;
const hanging = createAiClient({agentTimeoutMs: 20, account: {...account, request: (_path, options) => {
  capturedSignal = options.signal; return new Promise(() => {});
}}, fetchImpl: async () => { throw new Error('No fallback'); }});
await assert.rejects(hanging.requestReply('/api/tutor', payload), error => error.code === 'AI_REPLY_TIMEOUT');
assert.equal(capturedSignal.aborted, true);
console.log('PASS trusted lab catalogs, scoped browser reports, account agent routing and safe error diagnostics, saved-source markers, vision preservation, owner isolation and no silent fallback');
