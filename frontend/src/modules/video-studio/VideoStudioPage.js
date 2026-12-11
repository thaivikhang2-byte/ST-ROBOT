import { accountService } from '../../services/AccountService.js';
import { VideoStudioClient, videoStudioErrorMessage } from './VideoStudioClient.js?v=studio-v17';
import { TOPICS, resolveVideoRequest, createCatalogPlan, estimateNarrationSeconds, validateVideoPlan, getVideoDuration, getVideoTimeline, getCaptionCues, renderVideoFrame } from './core/index.mjs?v=studio-v17';
import { followVideoJob } from './VideoJobPolling.js?v=studio-v11';

const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = String(text);
    if (className) element.className = className;
    return element;
};
const copy = value => JSON.parse(JSON.stringify(value));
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
    return `${plan.title}\n\nThời lượng: ${Math.round(plan.durationSeconds)} giây\n\n`
        + plan.scenes.map((scene, index) => `${index + 1}. ${scene.title}\n${scene.narration}\n${scene.code ? '\nMã mẫu:\n' + scene.code + '\n' : ''}`).join('\n')
        + (plan.references.length ? '\nNguồn tham khảo:\n' + plan.references.map(reference => `${reference.title}: ${reference.url}`).join('\n') + '\n' : '');
}

const jobState = job => ({ submitting: 'Đang kết nối bộ dựng', queued: 'Đang chờ dựng', rendering: 'Đang dựng video', ready: 'Sẵn sàng', failed: 'Chưa tạo được video', cancelled: 'Đã hủy' }[job.status] || 'Chưa rõ trạng thái');
const jobPhase = job => job.status !== 'rendering' ? jobState(job) : ({ speech: 'Đang tạo giọng đọc', frames: 'Đang dựng hình', encoding: 'Đang ghép hình và tiếng', verifying: 'Đang kiểm tra tệp MP4' }[job.phase]
    || (job.progress < 30 ? 'Đang tạo giọng đọc' : job.progress < 90 ? 'Đang dựng hình' : 'Đang hoàn thiện MP4'));
const focusName = focus => ({
    overview: 'Toàn bộ bài học', wiring: 'Lắp mạch', code: 'Viết và giải thích code', testing: 'Chạy thử và sửa lỗi',
    'wiring-code': 'Lắp mạch và viết code', 'wiring-testing': 'Lắp mạch và chạy thử', 'code-testing': 'Viết code và chạy thử',
}[focus] || 'Toàn bộ bài học');
const randomId = () => {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16)); bytes[6] = bytes[6] & 15 | 64; bytes[8] = bytes[8] & 63 | 128;
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const plainText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Smart auto-routing: reuse built-in catalog ONLY when description is empty or a simple built-in focus phrase; EVERY custom prompt goes to AI. */
function needsAiGeneration(input) {
    const desc = (input.description || '').trim();
    if (!desc) return false;
    const p = plainText(desc).replace(/[.,!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
    const simpleFocusOnly = /^(?:chi\s+)?(?:lap mach|dau day|viet code|giai thich code|code|chay thu|kiem thu|toan bo bai hoc|tong quan|lap mach va code|lap mach va viet code|code va chay thu)$/.test(p);
    if (simpleFocusOnly) return false;
    return true;
}

export class VideoStudioPage {
    constructor(root = document, { account = accountService, client = new VideoStudioClient(account) } = {}) {
        Object.assign(this, { root, account, client });
        this.plan = null; this.planRevision = 0; this.position = 0; this.playing = false; this.frame = null;
        this.busy = ''; this.scope = ''; this.jobs = []; this.urls = new Set(); this.invalidEditors = new Set();
        this.serviceStatus = { aiAvailable: false, renderAvailable: false }; this.operation = null; this.pollAbort = null;
        this.previewOutdated = false; this.previewIssue = ''; this.planEdited = false;
        this.voiceEnabled = true; this.spokenScene = -1; this.sceneAudioState = 'idle'; this.sceneAudioEndedAt = 0; this.sceneStartedAt = 0; this.sceneStartOffset = 0; this.autoDownloadJobId = null; this.previewAudio = null; this.ttsCache = new Map(); this.ttsInFlight = new Map(); this.ttsAbort = null; this.loadingFallbackTimer = null;
    }
    $(id) { return this.root.querySelector('#' + id); }
    init() {
        if (!this.$('studioForm')) return;
        this.context = this.$('studioCanvas').getContext('2d');
        for (const topic of TOPICS) { const option = node('option', topic.title); option.value = topic.id; this.$('studioTopic').append(option); }
        this.$('studioForm').addEventListener('submit', event => { event.preventDefault(); void this.create(); });
        const requestChanged = event => {
            if (!event.target.matches('input,textarea,select')) return;
            this.markPreviewOutdated('Bạn đã đổi yêu cầu. Bấm Tạo video để cập nhật bản xem trước.');
        };
        this.$('studioForm').addEventListener('input', requestChanged);
        this.$('studioForm').addEventListener('change', requestChanged);
        this.$('studioPlay').addEventListener('click', () => this.playing ? this.pause() : this.play());
        this.$('studioVoiceToggle')?.addEventListener('click', () => this.toggleVoice());
        this.$('studioSeek').addEventListener('input', event => { this.pause(); this.position = Number(event.target.value); this.draw(); });
        this.$('studioRender').addEventListener('click', () => void this.renderMp4());
        this.$('studioCancelExport').addEventListener('click', () => void this.cancelExport());
        this.$('studioScript')?.addEventListener('click', () => this.exportText('txt', planScript(this.plan), 'text/plain;charset=utf-8'));
        this.$('studioSubtitles')?.addEventListener('click', () => this.exportText('srt', planSubtitles(this.plan), 'text/plain;charset=utf-8'));
        this.$('studioProject')?.addEventListener('click', () => this.exportText('json', JSON.stringify({ format: 'strobot-video-plan', version: 1, plan: this.plan }, null, 2), 'application/json'));
        this.$('studioImport')?.addEventListener('change', () => void this.importProject());
        this.$('studioRefreshJobs')?.addEventListener('click', () => void this.refreshJobs());
        document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
        window.addEventListener('pagehide', () => { this.pause(); this.operation?.abort(); this.scopeAbort?.abort(); this.pollAbort?.abort(); this.revokeUrls(); });
        this.setPlan(createCatalogPlan(this.readInput()), false);
        this.renderAccount();
        this.unsubscribe = this.account.subscribe(() => this.renderAccount());
        void this.account.ready().then(() => this.renderAccount()).catch(() => this.renderAccount());
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) { try { window.speechSynthesis.getVoices(); } catch {} }
        window.STROBOT_VIDEO_STUDIO = this;
    }
    message(text, error = false) { const host = this.$('studioGlobalStatus'); if (!host) return; host.textContent = text; host.dataset.kind = error ? 'error' : 'info'; }
    markPreviewOutdated(reason) {
        this.previewOutdated = true; this.previewIssue = reason; this.pause(); this.controls();
    }
    readInput() {
        return {
            topicId: this.$('studioTopic')?.value || 'arduino-led',
            description: (this.$('studioDescription')?.value || '').trim(),
            focus: this.$('studioFocus')?.value || 'auto',
            level: this.$('studioLevel')?.value || 'beginner',
            style: this.$('studioStyle')?.value || 'guided',
        };
    }
    current(ticket, signal) { return ticket === this.scope && !signal?.aborted; }
    signedIn() { return Boolean(this.account.user?.id && !this.account.sessionOffline); }
    hasPendingJob() { return Boolean(this.activeJob || this.jobs.some(job => ['submitting', 'queued', 'rendering'].includes(job.status))); }
    stopVoice() {
        this.spokenScene = -1;
        this.sceneAudioState = 'idle';
        this.sceneAudioEndedAt = 0;
        if (this.loadingFallbackTimer) { clearTimeout(this.loadingFallbackTimer); this.loadingFallbackTimer = null; }
        this.ttsAbort?.abort();
        this.ttsAbort = null;
        if (this.previewAudio) {
            try { this.previewAudio.pause(); this.previewAudio.currentTime = 0; } catch {}
            this.previewAudio = null;
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try { window.speechSynthesis.cancel(); } catch { /* Ignore synthesis cancel error. */ }
        }
    }
    pickVietnameseVoice() {
        const voices = window.speechSynthesis?.getVoices ? window.speechSynthesis.getVoices() : [];
        const viVoices = voices.filter(v => /^vi\b|vietnam/i.test(`${v.lang} ${v.name}`));
        if (!viVoices.length) return null;
        const score = v => {
            const n = `${v.name} ${v.voiceURI}`.toLowerCase();
            if (/hoaimy.*natural|namminh.*natural|online.*natural/.test(n)) return 100;
            if (/google.*ti[eế]ng vi[eệ]t|google.*vietnam/.test(n)) return 90;
            if (/hoaimy|namminh|linh/.test(n)) return 80;
            if (/natural|neural|online/.test(n)) return 70;
            return v.localService ? 30 : 50;
        };
        return viVoices.sort((a, b) => score(b) - score(a))[0];
    }
    cleanSpeechForPreview(text) {
        return String(text || '')
            .replace(/\bHC[\s\-]*SR0?4\b/gi, 'cảm biến siêu âm HC SR 04')
            .replace(/\bL298N\b/gi, 'mạch cầu hát L 2 9 8 N')
            .replace(/\bDHT\s*(\d+)\b/gi, 'cảm biến D H T $1')
            .replace(/\bmicro\s*:?\s*bit\b/gi, 'mai crô bít')
            .replace(/\bGND\b/g, 'chân nối đất')
            .replace(/\bVCC\b/g, 'chân nguồn')
            .replace(/\bPWM\b/g, 'xung điều khiển')
            .replace(/(\d+)\s*Ω/g, '$1 ôm')
            .replace(/(\d+(?:[.,]\d+)?)\s*V\b/g, '$1 vôn')
            .replace(/(\d+)\s*ms\b/g, '$1 mi li giây')
            .replace(/→/g, ' nối tới ')
            .replace(/·/g, ', ')
            .replace(/\s+/g, ' ')
            .trim();
    }
    startScene(sceneIndex, withinSceneOffset = 0) {
        if (!this.plan) return;
        const scene = this.plan.scenes[sceneIndex];
        this.stopVoice();
        this.spokenScene = sceneIndex;
        this.sceneStartedAt = performance.now();
        this.sceneStartOffset = Math.max(0, withinSceneOffset);
        this.sceneAudioEndedAt = 0;
        if (!this.voiceEnabled || !scene?.narration || typeof window === 'undefined') {
            this.sceneAudioState = 'silent';
            return;
        }
        this.speakScene(sceneIndex, withinSceneOffset);
    }
    speakScene(sceneIndex, withinSceneOffset = 0) {
        if (!this.voiceEnabled || !this.plan || typeof window === 'undefined') {
            this.sceneAudioState = 'silent';
            return;
        }
        const scene = this.plan.scenes[sceneIndex];
        if (!scene?.narration) {
            this.sceneAudioState = 'silent';
            return;
        }
        this.sceneAudioState = 'loading';
        this.spokenScene = sceneIndex;
        const text = String(scene.narration || '').trim();
        const markSilent = () => {
            if (this.spokenScene !== sceneIndex) return;
            this.sceneStartedAt = performance.now();
            this.sceneAudioState = 'silent';
        };
        const markEnded = () => {
            if (this.spokenScene !== sceneIndex) return;
            this.sceneAudioEndedAt = performance.now();
            this.sceneAudioState = 'ended';
        };
        const fallbackBrowserVoice = () => {
            if (!this.playing || !this.voiceEnabled || this.spokenScene !== sceneIndex) return;
            // Always unlock timeline immediately so Chrome speechSynthesis can NEVER freeze preview at 0:00
            markSilent();
            if (!('speechSynthesis' in window)) return;
            try {
                window.speechSynthesis.cancel();
                const viVoice = this.pickVietnameseVoice();
                if (!viVoice) return; // NEVER read Vietnamese using a non-Vietnamese/English system voice
                const utterance = new SpeechSynthesisUtterance(this.cleanSpeechForPreview(scene.narration));
                utterance.voice = viVoice;
                utterance.lang = viVoice.lang || 'vi-VN';
                utterance.rate = 0.96;
                utterance.pitch = 1.0;
                utterance.onstart = () => {
                    if (this.spokenScene !== sceneIndex) return;
                    this.sceneStartedAt = performance.now();
                    this.sceneAudioState = 'playing';
                };
                utterance.onend = () => markEnded();
                utterance.onerror = () => markSilent();
                window.speechSynthesis.speak(utterance);
            } catch { /* already unlocked via markSilent */ }
        };
        const playUrl = url => {
            if (!this.playing || !this.voiceEnabled || this.spokenScene !== sceneIndex) return;
            try {
                const audio = new Audio(url);
                audio.playbackRate = 1.0; // Natural Vietnamese speed — timeline adapts to voice, never rushes or cuts off!
                this.previewAudio = audio;
                audio.addEventListener('loadedmetadata', () => {
                    if (this.previewAudio !== audio || this.spokenScene !== sceneIndex) return;
                    if (withinSceneOffset > 0.2 && Number.isFinite(audio.duration) && audio.duration > 0.5) {
                        const frac = Math.min(0.95, withinSceneOffset / Math.max(1, scene.durationSeconds));
                        try { audio.currentTime = frac * audio.duration; } catch {}
                    }
                }, { once: true });
                audio.addEventListener('playing', () => {
                    if (this.previewAudio !== audio || this.spokenScene !== sceneIndex) return;
                    this.sceneAudioState = 'playing';
                }, { once: true });
                audio.addEventListener('ended', () => {
                    if (this.previewAudio !== audio || this.spokenScene !== sceneIndex) return;
                    markEnded();
                }, { once: true });
                audio.addEventListener('error', () => {
                    if (this.previewAudio !== audio || this.spokenScene !== sceneIndex) return;
                    fallbackBrowserVoice();
                }, { once: true });
                audio.play().catch(() => fallbackBrowserVoice());
                this.prefetchSceneVoice(sceneIndex + 1);
                this.prefetchSceneVoice(sceneIndex + 2);
            } catch { fallbackBrowserVoice(); }
        };
        if (this.ttsCache.has(text)) {
            playUrl(this.ttsCache.get(text));
            return;
        }
        if (this.signedIn() && typeof this.client.tts === 'function') {
            if (this.loadingFallbackTimer) clearTimeout(this.loadingFallbackTimer);
            this.loadingFallbackTimer = setTimeout(() => {
                this.loadingFallbackTimer = null;
                if (this.playing && this.spokenScene === sceneIndex && this.sceneAudioState === 'loading') {
                    fallbackBrowserVoice();
                }
            }, 3500);
            void this.fetchTtsUrl(text).then(url => {
                if (this.loadingFallbackTimer) { clearTimeout(this.loadingFallbackTimer); this.loadingFallbackTimer = null; }
                if (!this.playing || !this.voiceEnabled || this.spokenScene !== sceneIndex) return;
                if (url) playUrl(url);
                else fallbackBrowserVoice();
            }).catch(() => {
                if (this.loadingFallbackTimer) { clearTimeout(this.loadingFallbackTimer); this.loadingFallbackTimer = null; }
                if (this.playing && this.spokenScene === sceneIndex) fallbackBrowserVoice();
            });
            return;
        }
        fallbackBrowserVoice();
    }
    fetchTtsUrl(text) {
        if (!text) return Promise.resolve(null);
        if (this.ttsCache.has(text)) return Promise.resolve(this.ttsCache.get(text));
        if (this.ttsInFlight.has(text)) return this.ttsInFlight.get(text);
        if (!this.signedIn() || typeof this.client.tts !== 'function') return Promise.resolve(null);
        const promise = this.client.tts(text, this.scopeAbort?.signal).then(blob => {
            if (!blob) return null;
            if (this.ttsCache.has(text)) return this.ttsCache.get(text);
            const url = URL.createObjectURL(blob);
            this.urls.add(url);
            this.ttsCache.set(text, url);
            return url;
        }).catch(() => null).finally(() => {
            this.ttsInFlight.delete(text);
        });
        this.ttsInFlight.set(text, promise);
        return promise;
    }
    prefetchSceneVoice(sceneIndex) {
        if (!this.voiceEnabled || !this.plan || !this.signedIn() || typeof this.client.tts !== 'function') return;
        const scene = this.plan.scenes[sceneIndex];
        if (!scene?.narration) return;
        const text = String(scene.narration || '').trim();
        if (!text || this.ttsCache.has(text) || this.ttsInFlight.has(text)) return;
        void this.fetchTtsUrl(text);
    }
    currentSceneIndex(timeSeconds) {
        if (!this.plan) return 0;
        const timeline = getVideoTimeline(this.plan);
        const found = timeline.findIndex(entry => timeSeconds >= entry.startSeconds && timeSeconds < entry.endSeconds);
        return found >= 0 ? found : timeline.length - 1;
    }
    toggleVoice() {
        this.voiceEnabled = !this.voiceEnabled;
        const btn = this.$('studioVoiceToggle');
        if (btn) {
            btn.setAttribute('aria-pressed', String(this.voiceEnabled));
            btn.textContent = this.voiceEnabled ? '🔊 Có tiếng' : '🔇 Tắt tiếng';
        }
        if (!this.voiceEnabled) {
            const idx = this.spokenScene >= 0 ? this.spokenScene : this.currentSceneIndex(this.position);
            const entry = this.plan ? getVideoTimeline(this.plan)[idx] : null;
            const within = entry ? Math.max(0, this.position - entry.startSeconds) : 0;
            this.stopVoice();
            if (this.playing) { this.spokenScene = idx; this.sceneStartOffset = within; this.sceneStartedAt = performance.now(); this.sceneAudioState = 'silent'; }
        } else if (this.playing) {
            const idx = this.currentSceneIndex(this.position);
            const entry = getVideoTimeline(this.plan)[idx];
            this.startScene(idx, entry ? Math.max(0, this.position - entry.startSeconds) : 0);
        }
    }
    renderAccount() {
        const next = JSON.stringify([this.account.user?.id || null, this.account.sessionVersion, Boolean(this.account.sessionOffline)]);
        if (this.scope === next) { this.controls(); return; }
        const previous = this.scope; this.scope = next;
        this.operation?.abort(); this.scopeAbort?.abort(); this.pollAbort?.abort(); this.pause(); this.revokeUrls();
        this.operation = null; this.pollAbort = null; this.activeJob = null; this.autoDownloadJobId = null; this.busy = ''; this.jobs = [];
        this.scopeAbort = new AbortController(); this.serviceStatus = { aiAvailable: false, renderAvailable: false };
        this.$('studioJobs')?.replaceChildren(); this.$('studioExportProgress').hidden = true;
        this.$('studioExportStatus').textContent = ''; this.$('studioDescription').value = '';
        if (previous) { this.setPlan(createCatalogPlan(this.readInput()), false); this.message('Đã đổi phiên làm việc.'); }
        const drawer = this.$('studioLibraryDrawer');
        if (drawer) drawer.hidden = !this.signedIn();
        this.controls();
        if (!this.signedIn()) return;
        const ticket = this.scope, signal = this.scopeAbort.signal;
        void this.client.status(signal).then(status => {
            if (!this.current(ticket, signal)) return;
            this.serviceStatus = status;
            this.controls();
        })
            .catch(() => { if (this.current(ticket, signal)) { this.serviceStatus = { aiAvailable: false, renderAvailable: false }; this.controls(); } });
        void this.refreshJobs();
    }
    controls() {
        const locked = Boolean(this.busy), valid = Boolean(this.plan && !this.invalidEditors.size), exportable = valid && !this.previewOutdated;
        for (const input of this.$('studioForm').querySelectorAll('input,textarea,select,button')) input.disabled = locked;
        this.$('studioCreate').textContent = this.busy === 'ai' ? 'Đang tạo video…' : 'Tạo video →';
        for (const id of ['studioScript', 'studioSubtitles', 'studioProject']) { const el = this.$(id); if (el) el.disabled = locked || !exportable; }
        for (const id of ['studioPlay', 'studioSeek']) { const el = this.$(id); if (el) el.disabled = locked || !valid; }
        const voiceBtn = this.$('studioVoiceToggle');
        if (voiceBtn) voiceBtn.disabled = locked || !valid;
        this.$('studioOrigin').textContent = this.previewOutdated ? 'Chưa cập nhật' : this.planEdited ? 'Đã chỉnh sửa' : 'Sẵn sàng';
        for (const textarea of this.$('studioScenes').querySelectorAll('textarea')) textarea.disabled = locked;
        const renderBtn = this.$('studioRender');
        renderBtn.disabled = locked || !exportable || !this.signedIn() || !this.serviceStatus.renderAvailable || this.hasPendingJob();
        renderBtn.title = !this.signedIn() ? 'Đăng nhập để tải video MP4 có giọng đọc'
            : !this.serviceStatus.renderAvailable ? 'Dịch vụ xuất MP4 chưa được bật trên máy chủ' : 'Tải video MP4 có giọng đọc tiếng Việt';

        const refreshBtn = this.$('studioRefreshJobs');
        if (refreshBtn) refreshBtn.disabled = locked || !this.signedIn();
        const importInput = this.$('studioImport');
        if (importInput) importInput.disabled = locked;
        this.$('studioCancelExport').textContent = this.busy === 'mp4-download' ? 'Hủy tải' : 'Hủy';
    }
    setPlan(value, edited = false, { restoreInput = false } = {}) {
        this.plan = validateVideoPlan(value); this.planRevision++; this.invalidEditors.clear(); this.pause(); this.position = 0;
        this.previewOutdated = false; this.previewIssue = ''; this.planEdited = edited;
        this.$('studioDescription').value = this.plan.description || '';
        this.$('studioTopic').value = this.plan.topicId; this.$('studioLevel').value = this.plan.level; this.$('studioStyle').value = this.plan.style;
        if (edited || restoreInput) this.$('studioFocus').value = this.plan.focus || 'overview';
        this.$('studioPlanTitle').textContent = this.plan.title;
        this.$('studioPlanSummary').textContent = `${this.plan.scenes.length} cảnh · ${clock(this.plan.durationSeconds)} (tự cân đối theo lời giảng) · Bấm Phát để xem có giọng đọc`;
        this.$('studioSeek').max = String(getVideoDuration(this.plan));
        this.$('studioScenes').replaceChildren();
        for (const [index, scene] of this.plan.scenes.entries()) {
            const details = node('details', undefined, 'studio-scene');
            const summary = node('summary'), title = node('span', undefined, 'studio-scene-summary');
            title.append(node('span', String(index + 1).padStart(2, '0'), 'studio-scene-index'), node('span', scene.title, 'studio-scene-title'));
            summary.append(title, node('span', `${Math.round(scene.durationSeconds)} giây`, 'studio-scene-duration')); details.append(summary);
            const body = node('div', undefined, 'studio-scene-body'), label = node('label', 'Lời giảng và phụ đề');
            const text = node('textarea'); text.id = 'studioNarration' + index; text.rows = 3; text.maxLength = 1200; text.value = scene.narration; label.htmlFor = text.id;
            const hint = node('p', 'Chỉnh lời giảng trực tiếp tại đây, bản xem trước và MP4 sẽ cập nhật theo.', 'studio-hint');
            text.addEventListener('input', () => {
                const candidate = copy(this.plan); candidate.scenes[index].narration = text.value;
                candidate.scenes[index].durationSeconds = estimateNarrationSeconds(text.value, 6);
                candidate.durationSeconds = Math.round(candidate.scenes.reduce((sum, s) => sum + s.durationSeconds, 0) * 10) / 10;
                delete candidate.scenes[index].narrationSeconds;
                try {
                    this.plan = validateVideoPlan(candidate); this.planEdited = true; this.planRevision++; this.invalidEditors.delete(index); text.removeAttribute('aria-invalid');
                    this.$('studioSeek').max = String(getVideoDuration(this.plan));
                    this.$('studioPlanSummary').textContent = `${this.plan.scenes.length} cảnh · ${clock(this.plan.durationSeconds)} (tự cân đối theo lời giảng) · Bấm Phát để xem có giọng đọc`;
                    const durBadge = summary.querySelector('.studio-scene-duration');
                    if (durBadge) durBadge.textContent = `${Math.round(this.plan.scenes[index].durationSeconds)} giây`;
                    hint.textContent = 'Đã cập nhật lời giảng và tự cân đối thời lượng cảnh.'; this.draw();
                } catch (error) { this.invalidEditors.add(index); text.setAttribute('aria-invalid', 'true'); hint.textContent = error.message; }
                this.controls();
            });
            body.append(label, text, hint);
            const bullets = node('ul'); for (const bullet of scene.bullets) bullets.append(node('li', bullet)); body.append(bullets);
            details.append(body); this.$('studioScenes').append(details);
        }
        this.$('studioReferences')?.replaceChildren();
        for (const reference of this.plan.references) {
            const item = node('li'), link = node('a', reference.title); link.href = reference.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; item.append(link); this.$('studioReferences')?.append(item);
        }
        this.$('studioEmpty').hidden = true; this.draw(); this.controls(); this.prefetchSceneVoice(0);
    }
    draw() {
        if (!this.plan || !this.context) return;
        const duration = getVideoDuration(this.plan); this.position = Math.min(duration, Math.max(0, this.position));
        renderVideoFrame(this.context, this.plan, this.position, { width: 960, height: 540 });
        this.$('studioSeek').value = String(this.position); this.$('studioTime').textContent = `${clock(this.position)} / ${clock(duration)}`;
    }
    play() {
        if (!this.plan || this.busy) return;
        const totalDuration = getVideoDuration(this.plan);
        if (this.position >= totalDuration - 0.05) this.position = 0;
        this.playing = true;
        this.$('studioPlay').textContent = 'Ⅱ Dừng'; this.$('studioPlay').setAttribute('aria-label', 'Dừng bản xem trước');
        const initialTimeline = getVideoTimeline(this.plan);
        const initialScene = this.currentSceneIndex(this.position);
        const initialEntry = initialTimeline[initialScene];
        this.startScene(initialScene, initialEntry ? Math.max(0, this.position - initialEntry.startSeconds) : 0);
        let lastDrawAt = 0;
        let lastDrawnPos = -1;
        const update = now => {
            if (!this.playing || !this.plan) return;
            const timeline = getVideoTimeline(this.plan);
            const idx = Math.max(0, Math.min(timeline.length - 1, this.spokenScene >= 0 ? this.spokenScene : 0));
            const entry = timeline[idx];
            const sceneDur = Math.max(0.5, entry.endSeconds - entry.startSeconds);
            const advanceNext = () => {
                if (idx + 1 < timeline.length) {
                    this.position = timeline[idx + 1].startSeconds;
                    this.startScene(idx + 1, 0);
                    lastDrawAt = now; lastDrawnPos = this.position;
                    this.draw();
                    this.frame = requestAnimationFrame(update);
                } else {
                    this.position = getVideoDuration(this.plan);
                    this.draw();
                    this.pause();
                }
            };
            if (this.sceneAudioState === 'loading') {
                // Hold cleanly at scene start while voice loads — avoid redrawing 60fps while static!
                this.position = entry.startSeconds + Math.min(sceneDur * 0.15, this.sceneStartOffset);
            } else if (this.sceneAudioState === 'playing') {
                const audio = this.previewAudio;
                if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
                    const frac = Math.min(0.985, audio.currentTime / audio.duration);
                    this.position = entry.startSeconds + frac * sceneDur;
                } else {
                    const elapsed = this.sceneStartOffset + (now - this.sceneStartedAt) / 1000;
                    this.position = entry.startSeconds + Math.min(sceneDur * 0.96, elapsed);
                }
            } else if (this.sceneAudioState === 'ended') {
                this.position = Math.max(entry.startSeconds, entry.endSeconds - 0.01);
                if (now - this.sceneAudioEndedAt >= 350) { advanceNext(); return; }
            } else {
                const elapsed = this.sceneStartOffset + (now - this.sceneStartedAt) / 1000;
                if (elapsed >= sceneDur) { advanceNext(); return; }
                this.position = entry.startSeconds + elapsed;
            }
            if (Math.abs(this.position - lastDrawnPos) > 0.02 && now - lastDrawAt >= 66) {
                lastDrawAt = now;
                lastDrawnPos = this.position;
                this.draw();
            }
            this.frame = requestAnimationFrame(update);
        };
        this.frame = requestAnimationFrame(update);
    }
    pause() {
        this.playing = false; if (this.frame !== null) cancelAnimationFrame(this.frame); this.frame = null;
        this.stopVoice();
        if (this.$('studioPlay')) { this.$('studioPlay').textContent = '▶ Phát'; this.$('studioPlay').setAttribute('aria-label', 'Phát bản xem trước'); }
    }
    async create() {
        if (this.busy) return;
        const input = this.readInput();
        const useAi = needsAiGeneration(input);
        if (useAi && !this.signedIn()) {
            this.message('Đăng nhập tài khoản để tạo video cho yêu cầu tùy chỉnh này.', true);
            return;
        }
        const ticket = this.scope, controller = new AbortController(); this.operation = controller;
        this.markPreviewOutdated('Đang tạo video…');
        try {
            if (useAi) {
                const resolved = resolveVideoRequest({ ...input, mode: 'ai' });
                this.busy = 'ai'; this.controls(); this.message(`Đang tạo video theo yêu cầu…`);
                const result = await this.client.createAiPlan(input, controller.signal);
                if (!this.current(ticket, controller.signal)) return;
                const generated = validateVideoPlan(result.plan);
                if (generated.origin !== 'ai' || (!generated.custom && (generated.topicId !== resolved.topicId || generated.focus !== resolved.focus)))
                    throw Object.assign(new Error('Máy chủ chưa trả kịch bản đúng yêu cầu. Hãy thử lại.'), { code: 'VIDEO_PLAN_REQUEST_MISMATCH' });
                this.setPlan(generated);
                this.prefetchSceneVoice(0);
                this.prefetchSceneVoice(1);
                this.message(`Video đã sẵn sàng: ${this.plan.title}. Bấm ▶ Phát để xem có giọng đọc hoặc bấm Tải video MP4.`);
            } else {
                const catalogPlan = createCatalogPlan(input);
                this.setPlan(catalogPlan);
                this.message(`Video đã sẵn sàng: ${this.plan.title}. Bấm ▶ Phát để xem có giọng đọc hoặc bấm Tải video MP4.`);
            }
        } catch (error) {
            if (this.current(ticket)) {
                this.markPreviewOutdated('Chưa tạo được video cho yêu cầu mới.');
                this.message(videoStudioErrorMessage(error), true);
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
        for (const url of this.urls) URL.revokeObjectURL(url); this.urls.clear(); this.ttsCache.clear(); this.ttsInFlight.clear();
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
            this.setPlan(value.plan, false, { restoreInput: true }); this.message('Đã mở hồ sơ video.');
        } catch (error) { if (this.current(ticket)) this.message(error.message || 'Chưa đọc được hồ sơ video.', true); }
    }
    progress(label, percent = null) {
        this.$('studioExportProgress').hidden = false; this.$('studioExportLabel').textContent = label;
        if (percent === null) this.$('studioProgress').removeAttribute('value'); else this.$('studioProgress').value = percent;
    }
    async renderMp4() {
        if (!this.plan || this.previewOutdated || this.invalidEditors.size || this.busy || this.hasPendingJob() || !this.serviceStatus.renderAvailable) return;
        const controller = new AbortController(), ticket = this.scope; this.operation = controller; this.busy = 'mp4-submit'; this.controls();
        this.progress('Đang chuẩn bị tạo video MP4 có giọng đọc…');
        this.$('studioExportStatus').textContent = 'Đang gửi yêu cầu dựng MP4 có giọng đọc và lưu vào tài khoản…';
        try {
            const job = await this.client.render(this.plan, randomId(), controller.signal);
            if (!this.current(ticket, controller.signal)) return;
            this.autoDownloadJobId = job.id;
            this.putJob(job);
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
        } catch (error) { if (this.current(ticket, signal) && this.$('studioLibraryHint')) this.$('studioLibraryHint').textContent = videoStudioErrorMessage(error); }
    }
    renderJobs() {
        const host = this.$('studioJobs');
        if (!host) return;
        host.replaceChildren();
        const hint = this.$('studioLibraryHint');
        if (hint) hint.textContent = this.jobs.length ? `Đã lưu ${this.jobs.length} video trong cơ sở dữ liệu tài khoản.` : 'Chưa có video nào được lưu.';
        for (const job of this.jobs) {
            const row = node('article', undefined, 'studio-job'), info = node('div'), actions = node('div', undefined, 'studio-job-actions');
            info.append(node('h3', job.title));
            info.append(node('p', jobPhase(job) + (job.status === 'rendering' ? ` · ${Math.round(job.progress)}%` : '')
                + (job.status === 'ready' && job.durationSeconds ? ` · ${Math.round(job.durationSeconds)} giây` : '')));
            if (['ready', 'failed', 'cancelled'].includes(job.status)) {
                const open = node('button', 'Mở lại', 'studio-text-button'); open.type = 'button';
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
                    this.progress(`${jobPhase(job)}${job.status === 'rendering' ? ' · ' + Math.round(job.progress) + '%' : ''}${waiting} · ${clock(elapsed)}`, job.progress);
                    this.$('studioExportStatus').textContent = 'Đang dựng video MP4 có giọng đọc tiếng Việt; khi xong sẽ tự động tải về máy.';
                },
                onRetry: ({ delayMs, elapsedSeconds }) => {
                    if (this.busy === 'mp4-download') return;
                    this.progress(`Đang kết nối lại · ${clock(elapsedSeconds)}`);
                    this.$('studioExportStatus').textContent = `Mạng đang chậm, tự kiểm tra lại sau ${Math.ceil(delayMs / 1000)} giây…`;
                },
            });
            if (!this.current(ticket, controller.signal)) return;
            if (job.status === 'ready') {
                const shouldAuto = this.autoDownloadJobId === job.id;
                this.autoDownloadJobId = null;
                this.activeJob = null; this.pollAbort = null;
                if (shouldAuto) {
                    await this.downloadJob(job);
                } else {
                    this.$('studioExportStatus').textContent = 'Video MP4 có giọng đọc đã sẵn sàng.';
                }
            } else {
                this.autoDownloadJobId = null;
                this.$('studioExportStatus').textContent = job.status === 'cancelled' ? 'Đã hủy tạo video.' : 'Chưa tạo được video MP4. Hãy thử lại.';
            }
        } catch (error) {
            if (this.current(ticket) && !controller.signal.aborted) this.$('studioExportStatus').textContent = videoStudioErrorMessage(error);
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
        try { const job = await this.client.cancel(id, this.scopeAbort.signal); if (this.current(ticket)) { this.putJob(job); if (this.activeJob === id) { this.pollAbort?.abort(); this.$('studioExportStatus').textContent = 'Đã hủy tạo video.'; } } }
        catch (error) { if (this.current(ticket)) this.$('studioExportStatus').textContent = videoStudioErrorMessage(error); }
    }
    async cancelExport() { if (this.busy === 'mp4-download') this.operation?.abort(); else if (this.activeJob) await this.cancelJob(this.activeJob); else this.operation?.abort(); }
    async openJobPlan(job) {
        if (this.busy) return;
        const ticket = this.scope, revision = this.planRevision;
        try {
            const value = await this.client.jobPlan(job.id, this.scopeAbort.signal);
            if (!this.current(ticket) || this.planRevision !== revision) return;
            this.pause(); this.setPlan(value, false, { restoreInput: true });
            this.message('Đã mở lại video đã lưu.');
        } catch (error) { if (this.current(ticket)) this.message(videoStudioErrorMessage(error), true); }
    }
    async downloadJob(job) {
        if (this.busy) return;
        const ticket = this.scope, controller = new AbortController(); this.operation = controller; this.busy = 'mp4-download'; this.controls();
        this.$('studioExportStatus').textContent = 'Đang tải video MP4 có giọng đọc…';
        this.progress('Đang tải tệp MP4…');
        try {
            const blob = await this.client.download(job.id, controller.signal, value => {
                if (!this.current(ticket, controller.signal)) return;
                const loaded = Number.isFinite(value?.receivedBytes) ? Math.max(0, value.receivedBytes) : 0;
                const total = Number.isFinite(value?.totalBytes) && value.totalBytes > 0 ? value.totalBytes : null;
                const percent = Number.isFinite(value?.percent) ? Math.max(0, Math.min(100, value.percent)) : null;
                this.progress(`Đang tải MP4 · ${(loaded / 1048576).toFixed(1)} MB${total ? ' / ' + (total / 1048576).toFixed(1) + ' MB' : ''}${percent === null ? '' : ' · ' + Math.floor(percent) + '%'}`, percent);
            });
            if (!this.current(ticket, controller.signal)) return;
            this.downloadBlob(blob, `strobot-${job.id.slice(0, 8)}.mp4`);
            this.$('studioExportStatus').textContent = 'Đã tải xong video MP4 có giọng đọc và lưu vào tài khoản.';
        } catch (error) { if (this.current(ticket)) this.$('studioExportStatus').textContent = videoStudioErrorMessage(error); }
        finally { if (this.current(ticket)) { this.busy = ''; this.operation = null; this.$('studioExportProgress').hidden = !this.activeJob; this.controls(); } }
    }
}
