import { accountService } from '../../services/AccountService.js';

const API = '/v1/video-studio';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const states = new Set(['submitting', 'queued', 'rendering', 'ready', 'failed', 'cancelled']);
const cancelled = () => new DOMException('Phiên làm việc đã thay đổi hoặc thao tác đã bị hủy.', 'AbortError');
const studioError = (code, message) => Object.assign(new Error(message), { code });

export function videoStudioErrorMessage(error) {
    if (error?.name === 'AbortError' || error?.code === 'REQUEST_ABORTED') return 'Đã dừng thao tác. Bạn có thể tiếp tục từ bản xem trước.';
    if (error?.code === 'STUDIO_LOGIN_REQUIRED' || error?.status === 401) return 'Đăng nhập lại để tạo hoặc tải video theo tài khoản.';
    if (error?.status === 403) return 'Tài khoản chưa có quyền sử dụng chức năng này. Kiểm tra xác nhận tài khoản hoặc báo người quản trị.';
    if (error?.code?.startsWith('VIDEO_STUDIO_') || error?.code?.startsWith('FILE_'))
        return typeof error?.message === 'string' && error.message.trim() ? error.message.slice(0, 400) : 'Chưa tải được tệp video. Kịch bản vẫn được giữ trong tài khoản.';
    if (error?.status === 429) {
        if (error?.code === 'AI_UPSTREAM_RATE_LIMIT')
            return 'Nhà cung cấp AI bên ngoài (Gemini/Woku) đang quá tải hoặc hết hạn mức key. Chờ 30–60 giây rồi thử lại.';
        if (typeof error?.message === 'string' && /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i.test(error.message))
            return error.message.slice(0, 300);
        return 'Đang đạt giới hạn tạo video hoặc gọi AI. Chờ một lúc rồi thử lại.';
    }
    if (error?.status === 404) return 'Máy chủ chưa có phiên bản xưởng video mới. Bạn vẫn có thể xem trước và xuất nội dung trên thiết bị.';
    if (error?.status === 503 || error?.code === 'VIDEO_STUDIO_UNAVAILABLE') return 'Chức năng xuất MP4 chưa sẵn sàng. Bản xem trước và nội dung của bạn vẫn được giữ.';
    if (error?.status === 400 || error?.code?.startsWith('VIDEO_') || error?.code?.startsWith('STEM_'))
        return typeof error?.message === 'string' ? error.message.slice(0, 400) : 'Nội dung chưa phù hợp với bài STEM đã chọn. Kiểm tra yêu cầu và thử lại.';
    if (error?.code === 'STUDIO_POLL_TIMEOUT') return 'Video vẫn đang xử lý. Mở Video đã tạo và bấm Tải lại để kiểm tra tiếp; không cần gửi lại yêu cầu tạo.';
    return 'Chưa hoàn tất được thao tác. Bản xem trước được giữ lại; hãy kiểm tra kết nối rồi thử lại.';
}

function checkedJob(value) {
    if (!value || !UUID.test(value.id || '') || !states.has(value.status))
        throw studioError('STUDIO_RESPONSE_INVALID', 'Máy chủ trả về trạng thái video chưa hợp lệ.');
    return {
        id: value.id, status: value.status,
        progress: Number.isFinite(value.progress) ? Math.max(0, Math.min(100, value.progress)) : 0,
        title: typeof value.title === 'string' ? value.title.slice(0, 180) : 'Video bài học',
        mode: value.mode === 'ai' ? 'ai' : 'catalog',
        phase: ['queued', 'speech', 'frames', 'encoding', 'verifying'].includes(value.phase) ? value.phase : null,
        elapsedSeconds: Number.isFinite(value.elapsedSeconds) ? Math.max(0, Math.min(3600, value.elapsedSeconds)) : null,
        queuePosition: Number.isInteger(value.queuePosition) ? Math.max(0, Math.min(100, value.queuePosition)) : null,
        durationSeconds: Number.isFinite(value.durationSeconds) ? Math.max(0, Math.min(600, value.durationSeconds)) : null,
        createdAt: typeof value.createdAt === 'string' ? value.createdAt : null,
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : null,
        expiresAt: typeof value.expiresAt === 'string' ? value.expiresAt : null,
        ...(typeof value.errorCode === 'string' && /^[A-Z0-9_]{1,90}$/.test(value.errorCode) ? { errorCode: value.errorCode } : {}),
    };
}

export class VideoStudioClient {
    constructor(account = accountService) { this.account = account; }
    async request(path, options = {}) {
        const account = this.account;
        const initialOwner = account.user?.id, initialVersion = account.sessionVersion;
        if (options.signal?.aborted) throw cancelled();
        await account.ready();
        if (options.signal?.aborted || account.sessionVersion !== initialVersion
            || initialOwner && account.user?.id !== initialOwner) throw cancelled();
        if (!account.user?.id || account.sessionOffline) throw studioError('STUDIO_LOGIN_REQUIRED', 'Đăng nhập để dùng chức năng theo tài khoản.');
        const owner = account.user.id, version = account.sessionVersion;
        const result = await account.request(API + path, options);
        if (options.signal?.aborted || account.user?.id !== owner || account.sessionVersion !== version) throw cancelled();
        return result;
    }
    async status(signal) {
        const value = await this.request('/status', { signal, timeoutMs: 20000 });
        return { catalogAvailable: value?.catalogAvailable === true, aiAvailable: value?.aiAvailable === true,
            renderAvailable: value?.renderAvailable === true };
    }
    async createAiPlan(input, signal) {
        const value = await this.request('/plans', { method: 'POST', signal, timeoutMs: 110000,
            body: { ...input, durationSeconds: input.durationSeconds ?? 60, mode: 'ai' } });
        if (!value?.plan || typeof value.planToken !== 'string') throw studioError('STUDIO_RESPONSE_INVALID', 'Chưa nhận được kịch bản đầy đủ từ máy chủ.');
        return value;
    }
    async render(plan, requestId, signal) {
        if (!UUID.test(requestId)) throw studioError('STUDIO_REQUEST_INVALID', 'Mã yêu cầu tạo video chưa hợp lệ.');
        const owner = this.account.user?.id, version = this.account.sessionVersion;
        const current = () => {
            if (signal?.aborted || this.account.user?.id !== owner || this.account.sessionVersion !== version) throw cancelled();
        };
        if (!owner || this.account.sessionOffline) throw studioError('STUDIO_LOGIN_REQUIRED', 'Đăng nhập để dựng video.');
        const authorized = await this.request('/plans/authorize', { method: 'POST', signal, timeoutMs: 30000, body: { plan } });
        current();
        if (!authorized?.plan || typeof authorized.planToken !== 'string') throw studioError('STUDIO_RESPONSE_INVALID', 'Máy chủ chưa xác nhận được bài giảng.');
        const value = await this.request('/jobs', { method: 'POST', signal, timeoutMs: 110000,
            body: { plan: authorized.plan, requestId, planToken: authorized.planToken } });
        current();
        return checkedJob(value);
    }
    async jobs(signal) {
        const value = await this.request('/jobs', { signal, timeoutMs: 20000 });
        if (!Array.isArray(value)) throw studioError('STUDIO_RESPONSE_INVALID', 'Chưa đọc được danh sách video của tài khoản.');
        return value.slice(0, 30).map(checkedJob);
    }
    async job(id, signal) {
        if (!UUID.test(id)) throw studioError('STUDIO_REQUEST_INVALID', 'Mã video chưa hợp lệ.');
        return checkedJob(await this.request('/jobs/' + id, { signal, timeoutMs: 20000 }));
    }
    async jobPlan(id, signal) {
        if (!UUID.test(id)) throw studioError('STUDIO_REQUEST_INVALID', 'Mã video chưa hợp lệ.');
        return this.request('/jobs/' + id + '/plan', { signal, timeoutMs: 20000 });
    }
    async cancel(id, signal) {
        if (!UUID.test(id)) throw studioError('STUDIO_REQUEST_INVALID', 'Mã video chưa hợp lệ.');
        return checkedJob(await this.request('/jobs/' + id, { method: 'DELETE', signal, timeoutMs: 20000 }));
    }
    async download(id, signal, onProgress) {
        if (!UUID.test(id)) throw studioError('STUDIO_REQUEST_INVALID', 'Mã video chưa hợp lệ.');
        if (typeof this.account.requestBlob !== 'function') throw studioError('VIDEO_STUDIO_UNAVAILABLE', 'Trình tải video chưa được cập nhật. Hãy tải lại trang.');
        const owner = this.account.user?.id, version = this.account.sessionVersion;
        if (!owner || this.account.sessionOffline) throw studioError('STUDIO_LOGIN_REQUIRED', 'Đăng nhập để tải video.');
        const blob = await this.account.requestBlob(API + '/jobs/' + id + '/video', {
            signal, timeoutMs: 180000, maxBytes: 50 * 1024 * 1024, expectedType: 'video/mp4', onProgress,
        });
        if (signal?.aborted || this.account.user?.id !== owner || this.account.sessionVersion !== version) throw cancelled();
        if (!(blob instanceof Blob) || !blob.size) throw studioError('STUDIO_RESPONSE_INVALID', 'Tệp video chưa đầy đủ.');
        return blob;
    }
    async tts(text, signal) {
        if (typeof this.account.requestBlob !== 'function') return null;
        return this.account.requestBlob(API + '/tts', {
            method: 'POST', body: { text }, signal, timeoutMs: 20000, maxBytes: 4 * 1024 * 1024, expectedType: 'audio/mpeg',
        });
    }
}
