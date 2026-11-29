import { getLabLearningPath, getLabProject } from './LabLearningPaths.js?v=lab-paths-v1';
import { normalizeLabPractice } from './LabPracticeProgress.js?v=lab-paths-v1';

const node = (tag, text, className) => {
    const value = document.createElement(tag);
    if (text !== undefined) value.textContent = text;
    if (className) value.className = className;
    return value;
};
const list = values => { const ul = node('ul'); ul.append(...values.map(value => node('li', value))); return ul; };
const scopeKey = context => [context?.ownerId || '@guest', context?.courseId, context?.lessonId, context?.platformKey].join('|');

/** Renders public instructions and writes only the host's current learner scope. */
export class LabLearningPanel {
    constructor({ routeHost, instructionsHost, reviewHost, isCurrent, onWrite, onNavigate, getRecords, hasSavedWork, onGoSave }) {
        Object.assign(this, { routeHost, instructionsHost, reviewHost, isCurrent, onWrite, onNavigate, getRecords, hasSavedWork, onGoSave });
        this.drafts = new Map(); this.context = null; this.dirty = false; this.epoch = 0;
    }
    setContext(context, record, ready) {
        if (this.dirty && this.context?.ownerId) this.drafts.set(scopeKey(this.context), structuredClone(this.value));
        if (this.context?.ownerId !== context.ownerId) this.drafts.clear();
        this.context = { ...context }; this.ready = Boolean(ready && context.ownerId); this.epoch++;
        this.path = getLabLearningPath(context.courseId, context.platformKey);
        this.project = getLabProject(context.courseId, context.lessonId, context.platformKey);
        this.dirty = false; this.invalid = false;
        this.value = this.emptyValue();
        if (this.project && this.ready) {
            try {
                const saved = record?.labPractice?.[context.platformKey];
                if (saved) this.value = normalizeLabPractice(saved, context.courseId, context.lessonId, context.platformKey);
                const draft = this.drafts.get(scopeKey(context));
                if (draft) { this.value = draft; this.dirty = true; }
            } catch { this.invalid = true; }
        }
        this.renderRoute(); this.renderInstructions(); this.renderReview();
    }
    emptyValue() {
        return { version: 1, projectId: this.project?.id || 'p1', steps: [], observations: {}, reflection: '', savedAt: new Date().toISOString(), completedAt: null };
    }
    projectComplete(project) {
        if (!this.ready) return false;
        if (project.id === this.project?.id && this.value) return Boolean(this.value.completedAt && !this.dirty);
        try {
            const saved = this.getRecords?.()?.[project.lessonId]?.labPractice?.[this.context.platformKey];
            return Boolean(saved && normalizeLabPractice(saved, this.context.courseId, project.lessonId, this.context.platformKey).completedAt);
        } catch { return false; }
    }
    renderRoute() {
        this.routeHost.replaceChildren(); this.routeHost.hidden = !this.path;
        if (!this.path) return;
        const count = this.path.projects.filter(project => this.projectComplete(project)).length;
        const head = node('div', undefined, 'lab-path-heading');
        head.append(node('h2', this.path.title), node('span', `${count}/5 bài lab`, 'lab-path-count'));
        this.routeHost.append(head);
        const route = node('ol', undefined, 'lab-path-list');
        for (const [index, project] of this.path.projects.entries()) {
            const item = node('li'); const button = node('button'); button.type = 'button'; button.dataset.projectId = project.id;
            button.setAttribute('aria-current', this.project?.id === project.id ? 'step' : 'false');
            button.append(node('span', `Bài ${index + 1} · ${project.difficulty}`, 'small'), node('strong', project.title),
                node('span', this.projectComplete(project) ? 'Đã tự xác nhận hoàn thành' : `${project.minutes} phút gợi ý`, 'small'));
            button.addEventListener('click', () => {
                if (this.project?.id === project.id) return;
                if (this.flush()) this.onNavigate?.({ ...this.context }, project.lessonId);
            });
            item.append(button); route.append(item);
        }
        this.routeHost.append(route);
        const intro = node('details', undefined, 'lab-path-intro');
        intro.append(node('summary', 'Giới thiệu lộ trình'), node('p', this.path.intro));
        this.routeHost.append(intro);
        requestAnimationFrame(() => {
            const current = route.querySelector('[aria-current="step"]');
            if (current && route.scrollWidth > route.clientWidth) route.scrollLeft = Math.max(0, current.offsetLeft - route.offsetLeft - 8);
        });
        if (!this.project) this.routeHost.append(node('p', 'Đây là bài bổ trợ của khóa. Chọn một trong năm bài ở trên để học theo lộ trình thực hành.', 'small'));
    }
    renderInstructions() {
        const epoch = this.epoch;
        this.instructionsHost.replaceChildren(); this.instructionsHost.hidden = !this.project;
        if (!this.project) return;
        const preparation = node('div', undefined, 'lab-project-preparation');
        const before = node('section'); before.append(node('h3', 'Trước khi bắt đầu'), list(this.project.prerequisites));
        const materials = node('section'); materials.append(node('h3', 'Linh kiện và công cụ'), list(this.project.materials));
        preparation.append(before, materials);
        const setup = node('details', undefined, 'lab-project-setup');
        setup.append(node('summary', 'Chuẩn bị · linh kiện và công cụ'), preparation);
        this.instructionsHost.append(setup);
        const controls = node('div', undefined, 'lab-step-controls');
        const label = node('label', 'Bước thực hiện'); label.htmlFor = 'labStepSelect';
        this.stepSelect = node('select'); this.stepSelect.id = 'labStepSelect';
        this.stepSelect.append(...this.project.steps.map(step => { const option = node('option'); option.value = step.id; return option; }));
        label.append(this.stepSelect);
        this.stepPrevious = node('button', '← Trước'); this.stepPrevious.type = 'button'; this.stepPrevious.id = 'labStepPrevious';
        this.stepNext = node('button', 'Sau →'); this.stepNext.type = 'button'; this.stepNext.id = 'labStepNext';
        this.stepCount = node('p', '', 'lab-step-count');
        controls.append(label, this.stepPrevious, this.stepNext, this.stepCount); this.instructionsHost.append(controls);
        const steps = node('div', undefined, 'lab-project-steps');
        const first = this.project.steps.find(step => !this.value.steps.includes(step.id)) || this.project.steps.at(-1);
        this.stepControls = new Map();
        for (const [index, step] of this.project.steps.entries()) {
            const detail = node('section', undefined, 'lab-project-step'); detail.dataset.stepId = step.id; detail.hidden = step.id !== first.id;
            const heading = node('h4'); heading.id = `lab-step-title-${step.id}`;
            heading.append(node('span', String(index + 1), 'lab-step-number'), node('span', step.title));
            detail.setAttribute('aria-labelledby', heading.id);
            const checkLabel = node('label', undefined, 'lab-step-confirm'); const checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.checked = this.value.steps.includes(step.id); checkbox.disabled = !this.ready || this.invalid;
            checkbox.setAttribute('aria-label', `Đã làm bước ${index + 1}: ${step.title}`);
            checkLabel.append(checkbox, node('span', 'Tôi đã thực hiện và kiểm tra bước này'));
            detail.append(heading, node('p', step.instruction), node('p', `Kiểm tra trước khi tiếp tục: ${step.check}`, 'lab-step-check'), checkLabel);
            checkbox.addEventListener('change', () => {
                if (!this.canWrite(epoch)) return;
                this.value.steps = this.project.steps.filter(value => value.id === step.id ? checkbox.checked : this.value.steps.includes(value.id)).map(value => value.id);
                this.changed();
                if (checkbox.checked) {
                    const next = this.project.steps[index + 1];
                    if (next) this.showStep(next.id);
                }
            });
            this.stepControls.set(step.id, { checkbox, detail }); steps.append(detail);
        }
        this.instructionsHost.append(steps);
        this.stepSelect.addEventListener('change', () => { if (epoch === this.epoch) this.showStep(this.stepSelect.value); });
        this.stepPrevious.addEventListener('click', () => { if (epoch === this.epoch) this.moveStep(-1); });
        this.stepNext.addEventListener('click', () => { if (epoch === this.epoch) this.moveStep(1); });
        const faults = node('details'); faults.append(node('summary', 'Nếu kết quả chưa đúng'));
        for (const issue of this.project.troubleshooting) faults.append(node('h4', issue.symptom), node('p', issue.fix));
        const deliverables = node('details'); deliverables.append(node('summary', 'Bài làm cần lưu'), list(this.project.deliverables));
        this.instructionsHost.append(faults, deliverables);
        this.showStep(first.id);
        this.updateStepCount();
    }
    showStep(id) {
        const index = this.project?.steps.findIndex(step => step.id === id) ?? -1;
        if (index < 0) return;
        for (const [key, control] of this.stepControls) control.detail.hidden = key !== id;
        this.stepSelect.value = id;
        this.stepPrevious.disabled = index === 0;
        this.stepNext.disabled = index === this.project.steps.length - 1;
    }
    moveStep(offset) {
        const index = this.project?.steps.findIndex(step => step.id === this.stepSelect.value) ?? -1;
        const next = this.project?.steps[index + offset];
        if (next) this.showStep(next.id);
    }
    renderReview() {
        const epoch = this.epoch;
        this.reviewHost.replaceChildren(); this.reviewHost.hidden = !this.project;
        if (!this.project) return;
        this.reviewHost.append(node('h3', 'Chạy thử và ghi kết quả'), node('p', 'Thực hiện từng ca dưới đây. Ghi kết quả bạn quan sát được, kể cả kết quả chưa đạt; không chép lại cột mong đợi.'));
        this.reviewFields = new Map();
        for (const [index, check] of this.project.checks.entries()) {
            const field = node('section', undefined, 'lab-test-case'); field.dataset.checkId = check.id;
            field.append(node('h4', `Ca ${index + 1}: ${check.action}`), node('p', `Kết quả mong đợi: ${check.expected}`, 'small'));
            const input = node('textarea'); input.rows = 2; input.maxLength = 1000; input.id = `lab-result-${check.id}`; input.value = this.value.observations[check.id] || ''; input.disabled = !this.ready || this.invalid;
            const label = node('label', 'Kết quả quan sát và điều cần sửa'); label.htmlFor = input.id;
            input.addEventListener('input', () => { if (this.canWrite(epoch)) { this.value.observations[check.id] = input.value; this.changed(); } });
            field.append(label, input); this.reviewFields.set(check.id, input); this.reviewHost.append(field);
        }
        const label = node('label', this.project.reflection); this.reflection = node('textarea'); this.reflection.id = 'labProjectReflection'; this.reflection.rows = 3; this.reflection.maxLength = 2000; this.reflection.value = this.value.reflection; this.reflection.disabled = !this.ready || this.invalid; label.htmlFor = this.reflection.id;
        this.reflection.addEventListener('input', () => { if (this.canWrite(epoch)) { this.value.reflection = this.reflection.value; this.changed(); } });
        this.status = node('p', '', 'small'); this.status.id = 'labProjectStatus'; this.status.setAttribute('role', 'status');
        this.missing = node('ul'); this.missing.id = 'labProjectChecklist';
        const actions = node('div', undefined, 'lab-actions');
        const save = node('button', 'Đến phần lưu bài'); save.type = 'button'; save.addEventListener('click', () => this.onGoSave?.());
        this.complete = node('button', 'Xác nhận hoàn thành bài lab', 'btn--primary'); this.complete.type = 'button'; this.complete.id = 'completeLabProject';
        this.complete.addEventListener('click', () => { if (epoch === this.epoch) this.completeProject(); });
        actions.append(save, this.complete);
        this.next = node('button', 'Bài thực hành tiếp theo →', 'btn--primary'); this.next.type = 'button'; this.next.id = 'nextLabProject';
        this.next.addEventListener('click', () => {
            if (epoch !== this.epoch || !this.value.completedAt || !this.flush()) return;
            const next = this.path.projects[this.path.projects.findIndex(project => project.id === this.project.id) + 1];
            if (next) this.onNavigate?.({ ...this.context }, next.lessonId);
        });
        this.nextHint = node('p', '', 'lab-next-project');
        this.reviewHost.append(label, this.reflection, this.missing, actions, this.status, this.nextHint, this.next,
            node('p', 'Hoàn thành do bạn tự xác nhận sau khi thử và lưu bài; đây không phải điểm chấm tự động của mô phỏng.', 'small'));
        this.refreshEligibility();
    }
    canWrite(epoch = this.epoch) { return Boolean(epoch === this.epoch && this.project && this.ready && !this.invalid && this.isCurrent?.(this.context)); }
    changed() {
        const wasComplete = Boolean(this.value.completedAt);
        this.value.completedAt = null; this.dirty = true; this.flush(); this.updateStepCount(); this.refreshEligibility();
        if (wasComplete) this.renderRoute();
    }
    updateStepCount() {
        if (this.stepCount && this.project) {
            this.stepCount.textContent = `Đã kiểm tra ${this.project.steps.filter(step => this.value.steps.includes(step.id)).length}/${this.project.steps.length} bước`;
            for (const [index, step] of this.project.steps.entries()) this.stepSelect.options[index].textContent = `Bước ${index + 1}/${this.project.steps.length}: ${step.title}` + (this.value.steps.includes(step.id) ? ' · Đã làm' : '');
        }
    }
    requirements() {
        if (!this.project) return [];
        const missing = [];
        if (!this.project.steps.every(step => this.value.steps.includes(step.id))) missing.push('Thực hiện và đánh dấu đủ các bước hướng dẫn.');
        if (!this.project.checks.every(check => (this.value.observations[check.id] || '').trim().length >= 12)) missing.push('Ghi kết quả cho từng ca thử, tối thiểu 12 ký tự mỗi ca.');
        if (this.value.reflection.trim().length < 30) missing.push('Giải thích điều rút ra bằng ít nhất 30 ký tự.');
        if (!this.hasSavedWork?.(this.context)) missing.push('Lưu ghi chú, mã, liên kết hoặc tệp bài làm ở bước 3.');
        return missing;
    }
    refreshEligibility() {
        if (!this.project || !this.value || !this.complete) return;
        const missing = this.requirements();
        this.complete.disabled = !this.canWrite() || missing.length > 0 || Boolean(this.value.completedAt);
        this.missing.replaceChildren(...missing.map(text => node('li', text)));
        const index = this.path.projects.findIndex(project => project.id === this.project.id);
        this.next.hidden = !this.value.completedAt || this.dirty || index === this.path.projects.length - 1;
        this.nextHint.textContent = this.value.completedAt ? this.project.next : '';
        if (!this.ready) this.status.textContent = 'Đăng nhập để lưu các bước đã làm và tiếp tục trên thiết bị khác. Hướng dẫn và lab vẫn có thể xem.';
        else if (this.invalid) this.status.textContent = 'Bản tiến độ cũ cần kiểm tra. Hãy tải hồ sơ dự phòng trước khi chỉnh sửa; bài làm được giữ nguyên.';
        else if (this.dirty) this.status.textContent = 'Chưa lưu được tiến độ. Giữ trang này và tải hồ sơ dự phòng trước khi rời bài.';
        else this.status.textContent = this.value.completedAt ? 'Đã ghi nhận bạn tự xác nhận hoàn thành bài lab này.' : 'Các bước và kết quả thử được giữ riêng theo tài khoản, bài học và nền tảng; trạng thái đồng bộ xem ở phần lưu bài.';
    }
    completeProject() {
        if (!this.canWrite() || this.requirements().length) { this.refreshEligibility(); return; }
        this.value.completedAt = new Date().toISOString(); this.dirty = true;
        if (this.flush()) { this.renderRoute(); this.refreshEligibility(); }
    }
    flush() {
        if (!this.dirty) return true;
        if (!this.canWrite()) return false;
        try {
            const value = normalizeLabPractice({ ...this.value, savedAt: new Date().toISOString() }, this.context.courseId, this.context.lessonId, this.context.platformKey);
            if (this.onWrite?.(this.context, value) !== true) throw Error('Chưa lưu được tiến độ.');
            this.value = value; this.dirty = false; this.drafts.delete(scopeKey(this.context)); return true;
        } catch { this.drafts.set(scopeKey(this.context), structuredClone(this.value)); this.refreshEligibility(); return false; }
    }
    hasDraft() { return this.dirty || this.drafts.size > 0; }
    destroy() {
        this.epoch++; this.ready = false; this.context = null; this.value = null; this.project = null; this.complete = null; this.dirty = false; this.drafts.clear();
        for (const host of [this.routeHost, this.instructionsHost, this.reviewHost]) host.replaceChildren();
    }
}
