import { accountService } from '../../services/AccountService.js';
import { VideoStudioClient, videoStudioErrorMessage } from './VideoStudioClient.js?v=studio-v6';
import { TOPICS, resolveVideoRequest, createCatalogPlan, validateVideoPlan, getVideoDuration, getCaptionCues, renderVideoFrame } from './core/index.mjs?v=studio-v6';
import { followVideoJob } from './VideoJobPolling.js?v=studio-v6';

const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = String(text);
    if (className) element.className = className;
    return element;
};
const copy = value => JSON.parse(JSON.stringify(value));
const aborted = () => new DOMException('Đã dừng thao tác.', 'AbortError');
const clock = seconds => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds)) % 60).padStart(2, '0')}`;
const srtClock = seconds => {
    const ms = Math.max(0, Math.round(seconds * 1000));
    return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};
export function planSubtitles(value) {
    const plan = validateVideoPlan(value);
    return getCaptionCues(plan).map((entry, index) => `${index + 1}\n${srtClock(entry.startSeconds)} --> ${srtClock(entry.endSeconds)}\n${entry.text.replace(/-->/g, '→')}\n`).join('\n');
}
export function planScript(value) {
    const plan = validateVideoPlan(value);
    return `${plan.title}\n\nNguồn lời giảng: ${plan.origin === 'ai' ? 'AI' : 'Bài có sẵn'}\nThời lượng bản xem trước: ${Math.round(plan.durationSeconds)} giây\n\n`
        + plan.scenes.map((scene, index) => `${index + 1}. ${scene.title}\n${scene.narration}\n${scene.code ? '\nMã mẫu:\n' + scene.code + '\n' : ''}`).join('\n')
        + '\nNguồn tham khảo:\n' + plan.references.map(reference => `${reference.title}: ${reference.url}`).join('\n') + '\n';
}

export function silentWebmType(Recorder = globalThis.MediaRecorder) {
    if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return null;
    return ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => Recorder.isTypeSupported(type)) || null;
}

/** Actual browser recording. Browser speech is deliberately not presented as an audio track. */
export async function recordSilentVideo(value, { signal, onProgress = () => {} } = {}) {
    const plan = validateVideoPlan(value), type = silentWebmType();
    if (!type || typeof HTMLCanvasElement.prototype.captureStream !== 'function')
        throw new Error('Trình duyệt chưa hỗ trợ ghi WebM. Dùng Chrome hoặc Edge trên máy tính, hoặc chọn xuất MP4.');
    if (plan.durationSeconds > 90) throw new Error('Xuất trên thiết bị hỗ trợ tối đa 90 giây. Chọn MP4 cho video dài hơn.');
    if (signal?.aborted) throw aborted();
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 540;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Chưa tạo được khung hình. Thử tải lại trang.');
    renderVideoFrame(context, plan, 0, { width: canvas.width, height: canvas.height });
    const stream = canvas.captureStream(12), chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1800000 });
    let timer, bytes = 0, elapsed = 0;
    try {
        return await new Promise((resolve, reject) => {
            let settled = false;
            const cleanup = () => { clearInterval(timer); signal?.removeEventListener('abort', cancel); };
            const finish = (callback, result) => { if (settled) return; settled = true; cleanup(); callback(result); };
            const cancel = () => { finish(reject, aborted()); if (recorder.state !== 'inactive') recorder.stop(); };
            signal?.addEventListener('abort', cancel, { once: true });
            recorder.ondataavailable = event => {
                if (!event.data?.size || settled) return;
                bytes += event.data.size;
                if (bytes > 32 * 1024 * 1024) { finish(reject, new Error('Video vượt giới hạn 32 MB khi ghi trên thiết bị. Hãy chọn thời lượng ngắn hơn.')); if (recorder.state !== 'inactive') recorder.stop(); return; }
                chunks.push(event.data);
            };
            recorder.onerror = () => finish(reject, new Error('Trình duyệt chưa ghi được video. Giữ tab hiển thị và thử lại.'));
            recorder.onstop = () => {
                if (signal?.aborted) return finish(reject, aborted());
                const blob = new Blob(chunks, { type: 'video/webm' });
                if (!blob.size || elapsed < plan.durationSeconds - 0.25) return finish(reject, new Error('Video chưa được ghi đủ. Giữ tab hiển thị trong lúc xuất.'));
                finish(resolve, blob);
            };
            const began = performance.now();
            recorder.start(250);
            timer = setInterval(() => {
                if (signal?.aborted) return cancel();
                elapsed = Math.min(plan.durationSeconds, (performance.now() - began) / 1000);
                try { renderVideoFrame(context, plan, elapsed, { width: canvas.width, height: canvas.height }); }
                catch (error) { finish(reject, error); if (recorder.state !== 'inactive') recorder.stop(); return; }
                onProgress({ elapsed, total: plan.durationSeconds, percent: elapsed / plan.durationSeconds * 100 });
                if (elapsed >= plan.durationSeconds && recorder.state !== 'inactive') recorder.stop();
            }, 1000 / 12);
            if (signal?.aborted) cancel();
        });
    } finally {
        clearInterval(timer);
        if (recorder.state !== 'inactive') { try { recorder.stop(); } catch { /* Already stopping. */ } }
        stream.getTracks().forEach(track => track.stop());
    }
}

const jobState = job => ({ submitting: 'Đang kết nối bộ dựng', queued: 'Đang chờ dựng', rendering: 'Đang dựng video', ready: 'Sẵn sàng', failed: 'Chưa tạo được video', cancelled: 'Đã hủy' }[job.status] || 'Chưa rõ trạng thái');
const jobPhase = job => job.status !== 'rendering' ? jobState(job) : ({ speech: 'Đang tạo giọng đọc', frames: 'Đang dựng hình', encoding: 'Đang ghép hình và tiếng', verifying: 'Đang kiểm tra tệp MP4' }[job.phase]
    || (job.progress < 30 ? 'Đang tạo giọng đọc' : job.progress < 90 ? 'Đang dựng hình' : 'Đang hoàn thiện MP4'));
const focusName = focus => ({ overview: 'Toàn bộ bài học', wiring: 'Lắp mạch', code: 'Viết và giải thích code', testing: 'Chạy thử và sửa lỗi', 'wiring-code': 'Lắp mạch và viết code', 'wiring-testing': 'Lắp mạch và chạy thử', 'code-testing': 'Viết code và chạy thử' }[focus] || 'Toàn bộ bài học');
const randomId = () => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16)); bytes[6] = bytes[6] & 15 | 64; bytes[8] = bytes[8] & 63 | 128;
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export class VideoStudioPage {
    constructor(root = document, { account = accountService, client = new VideoStudioClient(account) } = {}) {
        Object.assign(this, { root, account, client });
        this.plan = null; this.planRevision = 0; this.position = 0; this.playing = false; this.frame = null;
        this.busy = ''; this.scope = ''; this.jobs = []; this.urls = new Set(); this.invalidEditors = new Set();
        this.serviceStatus = { aiAvailable: false, renderAvailable: false }; this.operation = null; this.pollAbort = null;
        this.previewOutdated = false; this.previewIssue = ''; this.planEdited = false; this.formTouched = false; this.modeChosen = false; this.previewCreated = false;
    }
    $(id) { return this.root.querySelector('#' + id); }
    init() {
        if (!this.$('studioForm')) return;
        this.context = this.$('studioCanvas').getContext('2d');
        for (const topic of TOPICS) { const option = node('option', topic.title); option.value = topic.id; this.$('studioTopic').append(option); }
        this.$('studioForm').addEventListener('submit', event => { event.preventDefault(); void this.create(); });
        const requestChanged = event => {
            if (!event.target.matches('input,textarea,select')) return;
            this.formTouched = true;
            if (event.target.name === 'mode') this.modeChosen = true;
            this.markPreviewOutdated('Bạn đã đổi yêu cầu. Bấm tạo bản xem trước để cập nhật nội dung trước khi xuất.');
        };
        this.$('studioForm').addEventListener('input', requestChanged);
        this.$('studioForm').addEventListener('change', requestChanged);
        this.$('studioForm').addEventListener('click', event => {
            if (event.target.matches('input[name=mode]')) { this.formTouched = true; this.modeChosen = true; }
        });
        this.$('studioPlay').addEventListener('click', () => this.playing ? this.pause() : this.play());
        this.$('studioSeek').addEventListener('input', event => { this.pause(); this.position = Number(event.target.value); this.draw(); });
        this.$('studioWebm').addEventListener('click', () => void this.exportWebm());
        this.$('studioRender').addEventListener('click', () => void this.renderMp4());
        this.$('studioCancelExport').addEventListener('click', () => void this.cancelExport());
        this.$('studioScript').addEventListener('click', () => this.exportText('txt', planScript(this.plan), 'text/plain;charset=utf-8'));
        this.$('studioSubtitles').addEventListener('click', () => this.exportText('srt', planSubtitles(this.plan), 'text/plain;charset=utf-8'));
        this.$('studioProject').addEventListener('click', () => this.exportText('json', JSON.stringify({ format: 'strobot-video-plan', version: 1, plan: this.plan }, null, 2), 'application/json'));
        this.$('studioImport').addEventListener('change', () => void this.importProject());
        this.$('studioRefreshJobs').addEventListener('click', () => void this.refreshJobs());
        document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); if (this.busy === 'webm') this.operation?.abort(); } });
        window.addEventListener('pagehide', () => { this.pause(); this.operation?.abort(); this.scopeAbort?.abort(); this.pollAbort?.abort(); this.revokeUrls(); });
        this.setPlan(createCatalogPlan(this.readInput()), false);
        this.renderAccount();
        this.unsubscribe = this.account.subscribe(() => this.renderAccount());
        void this.account.ready().then(() => this.renderAccount()).catch(() => this.renderAccount());
        window.STROBOT_VIDEO_STUDIO = this;
    }
    message(text, error = false) { const host = this.$('studioGlobalStatus'); host.textContent = text; host.dataset.kind = error ? 'error' : 'info'; }
    markPreviewOutdated(reason) {
        this.previewOutdated = true; this.previewIssue = reason; this.pause(); this.controls();
    }
    readInput() {
        return { topicId: this.$('studioTopic').value, description: this.$('studioDescription').value.trim(),
            focus: this.$('studioFocus').value,
            durationSeconds: Number(this.$('studioDuration').value), level: this.$('studioLevel').value, style: this.$('studioStyle').value };
    }
    current(ticket, signal) { return ticket === this.scope && !signal?.aborted; }
    signedIn() { return Boolean(this.account.user?.id && !this.account.sessionOffline); }
    hasPendingJob() { return Boolean(this.activeJob || this.jobs.some(job => ['submitting', 'queued', 'rendering'].includes(job.status))); }
    renderAccount() {
        const next = JSON.stringify([this.account.user?.id || null, this.account.sessionVersion, Boolean(this.account.sessionOffline)]);
        if (this.scope === next) { this.controls(); return; }
        const previous = this.scope; this.scope = next;
        this.operation?.abort(); this.scopeAbort?.abort(); this.pollAbort?.abort(); this.pause(); this.revokeUrls();
        this.operation = null; this.pollAbort = null; this.activeJob = null; this.busy = ''; this.jobs = [];
        this.scopeAbort = new AbortController(); this.serviceStatus = { aiAvailable: false, renderAvailable: false };
        this.formTouched = false; this.modeChosen = false; this.previewCreated = false;
        this.$('studioJobs').replaceChildren(); this.$('studioExportProgress').hidden = true;
        this.$('studioExportStatus').textContent = ''; this.$('studioDescription').value = '';
        this.$('studioForm').querySelector('[name=mode][value=catalog]').checked = true;
        if (previous) { this.setPlan(createCatalogPlan(this.readInput()), false); this.message('Đã đổi phiên làm việc. Bản nhập và video của phiên trước đã được đóng.'); }
        const hint = this.$('studioLibraryHint');
        hint.textContent = this.signedIn() ? 'Đang đọc video đã tạo của tài khoản…' : 'Đăng nhập để xem video đã tạo của bạn. Bài có sẵn vẫn xem và xuất trên thiết bị được.';
        this.controls();
        if (!this.signedIn()) return;
        const ticket = this.scope, signal = this.scopeAbort.signal;
        void this.client.status(signal).then(status => {
            if (!this.current(ticket, signal)) return;
            this.serviceStatus = status;
            if (status.aiAvailable && !this.formTouched && !this.modeChosen && !this.previewCreated) {
                this.$('studioForm').querySelector('[name=mode][value=ai]').checked = true;
                this.markPreviewOutdated('AI đã sẵn sàng. Nhập yêu cầu rồi bấm Nhờ AI soạn bản xem trước; chưa có lượt AI nào được gọi.');
            }
            this.controls();
        })
            .catch(() => { if (this.current(ticket, signal)) { this.serviceStatus = { aiAvailable: false, renderAvailable: false }; this.controls(); } });
        void this.refreshJobs();
    }
    controls() {
        const locked = Boolean(this.busy), valid = Boolean(this.plan && !this.invalidEditors.size), exportable = valid && !this.previewOutdated;
        for (const input of this.$('studioForm').querySelectorAll('input,textarea,select,button')) input.disabled = locked;
        const ai = this.$('studioForm').querySelector('[name=mode][value=ai]');
        ai.disabled = locked || !this.signedIn() || !this.serviceStatus.aiAvailable;
        if ((!this.signedIn() || !this.serviceStatus.aiAvailable) && ai.checked) this.$('studioForm').querySelector('[name=mode][value=catalog]').checked = true;
        this.$('studioDescriptionHint').textContent = ai.checked
            ? 'AI soạn kịch bản theo yêu cầu: tiêu đề, ý chính và lời giảng cho đúng bài. Chỉ gọi AI khi bạn bấm tạo bản xem trước.'
            : 'Hệ thống chọn trọng tâm từ mô tả và sắp xếp bài có sẵn theo phần bạn muốn học. Chọn AI để soạn lời giảng riêng.';
        this.$('studioAiHint').textContent = !this.signedIn() ? 'Đăng nhập để kiểm tra khả năng soạn kịch bản bằng AI.'
            : this.serviceStatus.aiAvailable ? 'Dùng hạn mức AI của tài khoản khi bạn bấm Tạo bản xem trước.' : 'AI soạn kịch bản chưa được bật cho tài khoản. Bạn vẫn chỉnh được bài có sẵn.';
        this.$('studioCreate').textContent = this.busy === 'ai' ? 'Đang soạn kịch bản…' : ai.checked ? 'Nhờ AI soạn bản xem trước →' : 'Tạo bản xem trước →';
        for (const id of ['studioScript', 'studioSubtitles', 'studioProject']) this.$(id).disabled = locked || !exportable;
        for (const id of ['studioPlay', 'studioSeek']) this.$(id).disabled = locked || !valid;
        this.$('studioOrigin').textContent = `${this.plan?.origin === 'ai' ? 'Kịch bản AI' : 'Bài có sẵn'}${this.planEdited ? ' · đã chỉnh sửa' : ''}${this.previewOutdated ? ' · Bản trước chưa cập nhật' : ''}`;
        this.$('studioPreviewNote').textContent = this.previewOutdated
            ? `${this.previewIssue} Khung xem trước đang giữ bản trước: ${this.plan?.title || 'Bài học'}.`
            : 'Bản xem trước có hình chuyển động và phụ đề. MP4 có giọng đọc được tạo ở bước xuất video.';
        for (const textarea of this.$('studioScenes').querySelectorAll('textarea')) textarea.disabled = locked;
        const canWebm = Boolean(silentWebmType() && typeof HTMLCanvasElement.prototype.captureStream === 'function');
        this.$('studioWebm').disabled = locked || !exportable || !canWebm || this.plan.durationSeconds > 90;
        this.$('studioWebmHint').textContent = !canWebm ? 'Trình duyệt chưa hỗ trợ ghi WebM. Dùng Chrome hoặc Edge trên máy tính.'
            : this.plan?.durationSeconds > 90 ? 'Video trên 90 giây cần xuất bằng MP4.' : 'Ghi theo thời gian thật; video 60 giây cần khoảng 60 giây để xuất.';
        this.$('studioRender').disabled = locked || !exportable || !this.signedIn() || !this.serviceStatus.renderAvailable || this.hasPendingJob();
        this.$('studioRenderHint').textContent = this.previewOutdated ? 'Yêu cầu đã thay đổi hoặc chưa tạo được kịch bản mới. Tạo lại bản xem trước trước khi xuất MP4.' : !this.signedIn() ? 'Đăng nhập để tạo MP4 và lưu theo tài khoản.'
            : !this.serviceStatus.renderAvailable ? 'Xuất MP4 có giọng đọc chưa được bật. Bạn vẫn có thể xem trước, tải WebM và kịch bản.'
                : this.hasPendingJob() ? 'Bạn có video đang xử lý. Bấm Tải lại ở danh sách để theo dõi tiếp; có thể xem trước trong lúc chờ.' : 'Giọng đọc tiếng Việt. Video được dựng ở nền và lưu trong danh sách của bạn; không cần khóa API giọng nói riêng.';
        const admin = this.account.user?.isEmailVerified && this.account.user?.permissions?.includes('ai:manage')
            && this.account.user?.roles?.some(role => role.group === 'MANAGER' && role.scopeType === 'SYSTEM');
        this.$('studioSetupLink').hidden = !this.signedIn() || !admin || this.serviceStatus.renderAvailable;
        this.$('studioRefreshJobs').disabled = locked || !this.signedIn();
        this.$('studioImport').disabled = locked;
        this.$('studioCancelExport').textContent = this.busy === 'mp4-download' ? 'Hủy tải' : 'Hủy xuất';
    }
    setPlan(value, edited = false, { restoreInput = false } = {}) {
        this.plan = validateVideoPlan(value); this.planRevision++; this.invalidEditors.clear(); this.pause(); this.position = 0;
        this.previewOutdated = false; this.previewIssue = ''; this.planEdited = edited;
        this.$('studioDescription').value = this.plan.description || '';
        this.$('studioTopic').value = this.plan.topicId; this.$('studioLevel').value = this.plan.level; this.$('studioStyle').value = this.plan.style;
        if (edited || restoreInput) this.$('studioFocus').value = this.plan.focus || 'overview';
        if (restoreInput) this.$('studioForm').querySelector(`[name=mode][value=${this.plan.origin === 'ai' ? 'ai' : 'catalog'}]`).checked = true;
        if ([30, 60, 90].includes(this.plan.durationSeconds)) this.$('studioDuration').value = String(this.plan.durationSeconds);
        this.$('studioOrigin').textContent = `${this.plan.origin === 'ai' ? 'Kịch bản AI' : 'Bài có sẵn'}${edited ? ' · đã chỉnh sửa' : ''}`;
        this.$('studioPlanTitle').textContent = this.plan.title;
        this.$('studioPlanSummary').textContent = `${this.plan.scenes.length} cảnh · ${Math.round(this.plan.durationSeconds)} giây · ${focusName(this.plan.focus)}. Mở từng cảnh để chỉnh lời giảng.`;
        this.$('studioSeek').max = String(getVideoDuration(this.plan));
        this.$('studioScenes').replaceChildren();
        for (const [index, scene] of this.plan.scenes.entries()) {
            const details = node('details', undefined, 'studio-scene');
            const summary = node('summary'), title = node('span', undefined, 'studio-scene-summary');
            title.append(node('span', String(index + 1).padStart(2, '0'), 'studio-scene-index'), node('span', scene.title, 'studio-scene-title'));
            summary.append(title, node('span', `${Math.round(scene.durationSeconds)} giây`, 'studio-scene-duration')); details.append(summary);
            const body = node('div', undefined, 'studio-scene-body'), label = node('label', 'Lời giảng và phụ đề');
            const text = node('textarea'); text.id = 'studioNarration' + index; text.rows = 4; text.maxLength = 1200; text.value = scene.narration; label.htmlFor = text.id;
            const hint = node('p', 'Giữ nội dung đúng chủ đề. Bản MP4 có giọng đọc có thể dài hơn khi lời giảng được bổ sung.', 'studio-hint');
            text.addEventListener('input', () => {
                const candidate = copy(this.plan); candidate.scenes[index].narration = text.value;
                delete candidate.scenes[index].narrationSeconds;
                try {
                    this.plan = validateVideoPlan(candidate); this.planEdited = true; this.planRevision++; this.invalidEditors.delete(index); text.removeAttribute('aria-invalid');
                    this.$('studioOrigin').textContent = `${this.plan.origin === 'ai' ? 'Kịch bản AI' : 'Bài có sẵn'} · đã chỉnh sửa`;
                    hint.textContent = 'Đã cập nhật lời giảng trong bản xem trước.'; this.draw();
                } catch (error) { this.invalidEditors.add(index); text.setAttribute('aria-invalid', 'true'); hint.textContent = error.message; }
                this.controls();
            });
            body.append(label, text, hint);
            const bullets = node('ul'); for (const bullet of scene.bullets) bullets.append(node('li', bullet)); body.append(bullets);
            details.append(body); this.$('studioScenes').append(details);
        }
        this.$('studioReferences').replaceChildren();
        for (const reference of this.plan.references) {
            const item = node('li'), link = node('a', reference.title); link.href = reference.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; item.append(link); this.$('studioReferences').append(item);
        }
        this.$('studioEmpty').hidden = true; this.draw(); this.controls();
    }
    draw() {
        if (!this.plan || !this.context) return;
        const duration = getVideoDuration(this.plan); this.position = Math.min(duration, Math.max(0, this.position));
        renderVideoFrame(this.context, this.plan, this.position, { width: 960, height: 540 });
        this.$('studioSeek').value = String(this.position); this.$('studioTime').textContent = `${clock(this.position)} / ${clock(duration)}`;
    }
    play() {
        if (!this.plan || this.busy) return;
        if (this.position >= this.plan.durationSeconds) this.position = 0;
        this.playing = true; const began = performance.now(), offset = this.position;
        this.$('studioPlay').textContent = 'Ⅱ Dừng'; this.$('studioPlay').setAttribute('aria-label', 'Dừng bản xem trước');
        const update = time => {
            if (!this.playing) return;
            this.position = Math.min(this.plan.durationSeconds, offset + (time - began) / 1000); this.draw();
            if (this.position >= this.plan.durationSeconds) this.pause(); else this.frame = requestAnimationFrame(update);
        };
        this.frame = requestAnimationFrame(update);
    }
    pause() {
        this.playing = false; if (this.frame !== null) cancelAnimationFrame(this.frame); this.frame = null;
        if (this.$('studioPlay')) { this.$('studioPlay').textContent = '▶ Phát'; this.$('studioPlay').setAttribute('aria-label', 'Phát bản xem trước'); }
    }
    async create() {
        if (this.busy) return;
        const input = this.readInput(), mode = this.$('studioForm').querySelector('[name=mode]:checked').value;
        const ticket = this.scope, controller = new AbortController(); this.operation = controller;
        this.markPreviewOutdated('Đang tạo kịch bản cho yêu cầu hiện tại.');
        try {
            if (mode === 'ai') {
                const resolved = resolveVideoRequest({ ...input, mode: 'ai' });
                this.busy = 'ai'; this.controls(); this.message(`AI đang soạn kịch bản theo yêu cầu · ${focusName(resolved.focus)}…`);
                const result = await this.client.createAiPlan(input, controller.signal);
                if (!this.current(ticket, controller.signal)) return;
                const generated = validateVideoPlan(result.plan);
                if (generated.origin !== 'ai' || (!generated.custom && (generated.topicId !== resolved.topicId || generated.focus !== resolved.focus)))
                    throw Object.assign(new Error('Máy chủ chưa trả kịch bản AI đúng bài và trọng tâm vừa yêu cầu. Cần cập nhật backend cùng phiên bản giao diện trước khi tạo lại.'), { code: 'VIDEO_PLAN_REQUEST_MISMATCH' });
                this.setPlan(generated); this.previewCreated = true;
                this.message(`Đã tạo kịch bản AI: ${this.plan.title} · ${focusName(this.plan.focus)}. Xem lại từng cảnh trước khi xuất.`);
            } else {
                const catalogPlan = createCatalogPlan(input);
                this.setPlan(catalogPlan); this.previewCreated = true; this.message('Đã tạo bản xem trước từ bài có sẵn. Bạn có thể sửa lời giảng ở từng cảnh rồi xuất video.');
            }
        } catch (error) {
            if (this.current(ticket)) {
                this.markPreviewOutdated('Yêu cầu mới chưa tạo được kịch bản. Bản xem trước cũ được giữ lại để đối chiếu; chưa thể xuất cho yêu cầu này.');
                this.message(videoStudioErrorMessage(error) + ' Bản xem trước cũ được giữ lại. Tạo lại bản xem trước trước khi xuất video.', true);
            }
        }
        finally { if (this.current(ticket)) { this.busy = ''; this.operation = null; this.controls(); } }
    }
    exportText(extension, content, mime) { if (!this.plan || this.previewOutdated || this.invalidEditors.size || this.busy) return; this.downloadBlob(new Blob(['\ufeff', content], { type: mime }), `${this.plan.topicId}.${extension}`); }
    downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob); this.urls.add(url);
        const anchor = node('a'); anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
        setTimeout(() => { if (this.urls.delete(url)) URL.revokeObjectURL(url); }, 1500);
    }
    revokeUrls() {
        for (const url of this.urls) URL.revokeObjectURL(url); this.urls.clear();
        for (const video of this.$('studioJobs').querySelectorAll('video')) { video.pause(); video.removeAttribute('src'); video.load(); }
    }
    async importProject() {
        const file = this.$('studioImport').files?.[0]; this.$('studioImport').value = '';
        if (!file || this.busy) return;
        const ticket = this.scope;
        try {
            if (file.size > 64 * 1024) throw new Error('Hồ sơ video tối đa 64 KB.');
            const value = JSON.parse(await file.text());
            if (!this.current(ticket)) return;
            if (value.format !== 'strobot-video-plan' || value.version !== 1) throw new Error('Chọn hồ sơ video .json xuất từ ST-Robot.');
            this.setPlan(value.plan, false, { restoreInput: true }); this.previewCreated = true; this.message('Đã mở hồ sơ video. Nội dung chưa được gửi lên máy chủ.');
        } catch (error) { if (this.current(ticket)) this.message(error.message || 'Chưa đọc được hồ sơ video.', true); }
    }
    progress(label, percent = null) {
        this.$('studioExportProgress').hidden = false; this.$('studioExportLabel').textContent = label;
        if (percent === null) this.$('studioProgress').removeAttribute('value'); else this.$('studioProgress').value = percent;
    }
    async exportWebm() {
        if (!this.plan || this.previewOutdated || this.invalidEditors.size || this.busy) return;
        this.pause(); this.busy = 'webm'; const controller = new AbortController(); this.operation = controller;
        const ticket = this.scope, plan = this.plan; this.controls();
        this.progress('Đang ghi WebM không giọng…', 0);
        try {
            const blob = await recordSilentVideo(plan, { signal: controller.signal,
                onProgress: value => { if (this.current(ticket, controller.signal)) this.progress(`Đang ghi WebM không giọng · ${clock(value.elapsed)} / ${clock(value.total)}`, value.percent); } });
            if (!this.current(ticket, controller.signal)) return;
            this.downloadBlob(blob, plan.topicId + '-khong-giong.webm');
            this.$('studioExportStatus').textContent = 'Đã ghi đủ video WebM có hình chuyển động và phụ đề, không có giọng đọc.';
        } catch (error) { if (this.current(ticket)) this.$('studioExportStatus').textContent = error.name === 'AbortError' ? 'Đã hủy ghi WebM. Hãy giữ tab hiển thị khi xuất lại.' : error.message; }
        finally { if (this.current(ticket)) { this.busy = ''; this.operation = null; this.$('studioExportProgress').hidden = Boolean(!this.activeJob); this.controls(); } }
    }
    async renderMp4() {
        if (!this.plan || this.previewOutdated || this.invalidEditors.size || this.busy || this.hasPendingJob() || !this.serviceStatus.renderAvailable) return;
        const controller = new AbortController(), ticket = this.scope; this.operation = controller; this.busy = 'mp4-submit'; this.controls();
        this.progress('Đang chuẩn bị dịch vụ xuất MP4 có giọng đọc…');
        try {
            const job = await this.client.render(this.plan, randomId(), controller.signal);
            if (!this.current(ticket, controller.signal)) return;
            this.putJob(job); this.$('studioExportStatus').textContent = 'Đã nhận yêu cầu tạo video. Bạn không cần bấm tạo lại trong lúc chờ.';
            void this.pollJob(job.id);
        } catch (error) { if (this.current(ticket)) { this.$('studioExportProgress').hidden = true; this.$('studioExportStatus').textContent = videoStudioErrorMessage(error); } }
        finally { if (this.current(ticket)) { this.busy = ''; this.operation = null; this.controls(); } }
    }
    putJob(job) {
        this.jobs = [job, ...this.jobs.filter(item => item.id !== job.id)].slice(0, 30); this.renderJobs();
    }
    async refreshJobs() {
        if (!this.signedIn()) return;
        const ticket = this.scope, signal = this.scopeAbort.signal;
        try {
            const jobs = await this.client.jobs(signal);
            if (!this.current(ticket, signal)) return;
            this.jobs = jobs; this.renderJobs(); this.controls();
            const active = jobs.find(job => ['submitting', 'queued', 'rendering'].includes(job.status));
            if (active && !this.activeJob && !this.busy) void this.pollJob(active.id);
        } catch (error) { if (this.current(ticket, signal)) this.$('studioLibraryHint').textContent = videoStudioErrorMessage(error); }
    }
    renderJobs() {
        const host = this.$('studioJobs');
        for (const video of host.querySelectorAll('video')) { video.pause(); video.removeAttribute('src'); }
        host.replaceChildren(); this.$('studioLibraryHint').textContent = this.jobs.length
            ? 'Các video riêng của tài khoản đang đăng nhập. Tải bản cần giữ trước thời hạn lưu của dịch vụ.' : 'Bạn chưa có video MP4 trong danh sách. Tạo video ở bước xuất để lưu tại đây.';
        for (const job of this.jobs) {
            const row = node('article', undefined, 'studio-job'), info = node('div'), actions = node('div', undefined, 'studio-job-actions');
            info.append(node('h3', job.title));
            const expiry = job.expiresAt && Number.isFinite(Date.parse(job.expiresAt)) ? ` · Lưu đến ${new Date(job.expiresAt).toLocaleString('vi-VN')}` : '';
            info.append(node('p', `${job.mode === 'ai' ? 'Kịch bản AI' : 'Bài có sẵn'} · ` + jobPhase(job) + (job.status === 'rendering' ? ` · ${Math.round(job.progress)}%` : '')
                + (job.status === 'ready' && job.durationSeconds ? ` · ${Math.round(job.durationSeconds)} giây` : '') + expiry));
            if (job.status === 'failed') info.append(node('p', ({
                VIDEO_STUDIO_JOB_EXPIRED: 'Tệp hoặc phiên dựng đã hết hạn. Mở lại kịch bản để xuất một lượt mới.',
                VIDEO_STUDIO_NARRATION_TOO_LONG: 'Lời giảng dài hơn giới hạn dựng video. Rút gọn lời giảng ở từng cảnh rồi xuất lại.',
                VIDEO_STUDIO_RENDER_TIMEOUT: 'Dịch vụ chưa dựng xong trong thời hạn. Kịch bản vẫn được giữ để xuất lại.',
                VIDEO_STUDIO_MEDIA_INVALID: 'Tệp chưa vượt qua kiểm tra hình và tiếng. Chưa có video hoàn chỉnh để tải.',
                VIDEO_STUDIO_VOICE_UNAVAILABLE: 'Bộ giọng đọc chưa sẵn sàng. Người quản trị cần triển khai lại dịch vụ video bản mới.',
                VIDEO_STUDIO_VOICE_TIMEOUT: 'Chưa tạo giọng đọc kịp thời hạn. Rút gọn lời giảng hoặc chọn thời lượng ngắn hơn rồi xuất lại.',
                VIDEO_STUDIO_NARRATION_INVALID: 'Lời giảng chưa phù hợp để đọc. Kiểm tra từng cảnh rồi xuất lại.',
            })[job.errorCode] || 'Video chưa hoàn tất. Bản xem trước vẫn dùng được; kiểm tra kết nối rồi tạo lại khi sẵn sàng.'));
            if (['ready', 'failed', 'cancelled'].includes(job.status)) {
                const open = node('button', 'Mở kịch bản', 'studio-text-button'); open.type = 'button';
                open.addEventListener('click', () => void this.openJobPlan(job)); actions.append(open);
            }
            if (job.status === 'ready') {
                const download = node('button', 'Tải MP4', 'studio-text-button'); download.type = 'button';
                download.addEventListener('click', () => void this.downloadJob(job)); actions.append(download);
            } else if (['submitting', 'queued', 'rendering'].includes(job.status)) {
                const cancel = node('button', 'Hủy', 'studio-text-button'); cancel.type = 'button';
                cancel.addEventListener('click', () => void this.cancelJob(job.id)); actions.append(cancel);
            }
            row.append(info, actions); host.append(row);
        }
    }
    async pollJob(id) {
        this.pollAbort?.abort(); const controller = new AbortController(); this.pollAbort = controller;
        const ticket = this.scope; this.activeJob = id; this.controls();
        try {
            const job = await followVideoJob(this.client, id, {
                signal: controller.signal, isCurrent: () => this.current(ticket), isHidden: () => document.hidden,
                onJob: (job, timing) => {
                    this.putJob(job);
                    if (this.busy === 'mp4-download') return;
                    const elapsed = job.elapsedSeconds ?? timing.elapsedSeconds;
                    const waiting = job.status === 'queued' && job.queuePosition > 0 ? ` · Vị trí chờ ${job.queuePosition}` : '';
                    this.progress(`${jobPhase(job)}${job.status === 'rendering' ? ' · ' + Math.round(job.progress) + '%' : ''}${waiting} · Đã chờ ${clock(elapsed)}`, job.progress);
                    this.$('studioExportStatus').textContent = job.status === 'rendering'
                        ? 'Đây là tiến độ dựng video trên máy chủ. Khi hoàn tất, nút Tải MP4 sẽ xuất hiện trong danh sách.' : 'Đã nhận yêu cầu. Không cần tạo lại hoặc gọi lại AI trong lúc chờ.';
                },
                onRetry: ({ delayMs, elapsedSeconds }) => {
                    if (this.busy === 'mp4-download') return;
                    this.progress(`Đang kết nối lại để đọc tiến độ · Đã chờ ${clock(elapsedSeconds)}`);
                    this.$('studioExportStatus').textContent = `Mạng hoặc dịch vụ đang chậm. Kiểm tra trạng thái lại sau ${Math.ceil(delayMs / 1000)} giây; không gửi lại yêu cầu dựng video.`;
                },
            });
            if (!this.current(ticket, controller.signal)) return;
            this.$('studioExportStatus').textContent = job.status === 'ready' ? 'Video MP4 có giọng đọc đã sẵn sàng. Bấm Tải MP4 trong danh sách bên dưới.'
                : job.status === 'cancelled' ? 'Đã hủy yêu cầu dựng video.' : 'Video chưa tạo được. Xem nguyên nhân trong danh sách; mở lại kịch bản để chỉnh và xuất lại.';
        } catch (error) {
            if (this.current(ticket) && !controller.signal.aborted) this.$('studioExportStatus').textContent = videoStudioErrorMessage(error)
                + (error.code === 'STUDIO_POLL_TIMEOUT' ? '' : ' Bấm Tải lại trong Video đã tạo để tiếp tục kiểm tra; không cần tạo video mới.');
        } finally {
            if (this.current(ticket) && this.pollAbort === controller) {
                this.activeJob = null; this.pollAbort = null;
                if (this.busy !== 'mp4-download') this.$('studioExportProgress').hidden = true;
                this.controls();
            }
        }
    }
    async cancelJob(id) {
        const ticket = this.scope;
        try { const job = await this.client.cancel(id, this.scopeAbort.signal); if (this.current(ticket)) { this.putJob(job); if (this.activeJob === id) { this.pollAbort?.abort(); this.$('studioExportStatus').textContent = 'Đã hủy yêu cầu dựng video.'; } } }
        catch (error) { if (this.current(ticket)) this.$('studioExportStatus').textContent = videoStudioErrorMessage(error); }
    }
    async cancelExport() { if (this.busy === 'mp4-download') this.operation?.abort(); else if (this.activeJob) await this.cancelJob(this.activeJob); else this.operation?.abort(); }
    async openJobPlan(job) {
        if (this.busy) return;
        const ticket = this.scope, revision = this.planRevision;
        try {
            const value = await this.client.jobPlan(job.id, this.scopeAbort.signal);
            if (!this.current(ticket) || this.planRevision !== revision) return;
            this.pause(); this.setPlan(value, false, { restoreInput: true }); this.previewCreated = true;
            this.message('Đã mở kịch bản đã lưu. Với MP4 hoàn tất, phụ đề dùng thời gian giọng đọc thực tế.');
        } catch (error) { if (this.current(ticket)) this.message(videoStudioErrorMessage(error), true); }
    }
    async downloadJob(job) {
        if (this.busy) return;
        const ticket = this.scope, controller = new AbortController(); this.operation = controller; this.busy = 'mp4-download'; this.controls();
        this.$('studioExportStatus').textContent = 'Đang tải MP4 có giọng đọc…';
        this.progress('Đang lấy tệp MP4 từ dịch vụ…');
        try {
            const blob = await this.client.download(job.id, controller.signal, value => {
                if (!this.current(ticket, controller.signal)) return;
                const loaded = Number.isFinite(value?.receivedBytes) ? Math.max(0, value.receivedBytes) : 0;
                const total = Number.isFinite(value?.totalBytes) && value.totalBytes > 0 ? value.totalBytes : null;
                const percent = Number.isFinite(value?.percent) ? Math.max(0, Math.min(100, value.percent)) : null;
                this.progress(`Đang tải tệp MP4 · ${(loaded / 1048576).toFixed(1)} MB${total ? ' / ' + (total / 1048576).toFixed(1) + ' MB' : ''}${percent === null ? '' : ' · ' + Math.floor(percent) + '%'}`, percent);
            });
            if (!this.current(ticket, controller.signal)) return;
            this.downloadBlob(blob, `strobot-${job.id.slice(0, 8)}.mp4`); this.$('studioExportStatus').textContent = 'Đã tải video MP4 có giọng đọc.';
        } catch (error) { if (this.current(ticket)) this.$('studioExportStatus').textContent = videoStudioErrorMessage(error); }
        finally { if (this.current(ticket)) { this.busy = ''; this.operation = null; this.$('studioExportProgress').hidden = !this.activeJob; this.controls(); } }
    }
}
