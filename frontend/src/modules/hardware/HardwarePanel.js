const SOURCE_LIMIT = 32768;
const encoder = new TextEncoder();
const BOARDS = Object.freeze({
    'arduino-uno-r3': { name: 'Arduino Uno · ATmega328P', extension: 'ino', transport: 'serial' },
    'microbit-v1': { name: 'micro:bit V1', extension: 'py', transport: 'usb' },
    'microbit-v2': { name: 'micro:bit V2', extension: 'py', transport: 'usb' },
});
const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
};
const contextKey = value => [value?.ownerId || '@guest', value?.courseId, value?.lessonId, value?.platformKey].join('|');
const aborted = () => Object.assign(new Error('Đã hủy yêu cầu.'), { name: 'AbortError' });

/** User-operated hardware tool. Controller implementations own every device operation. */
export class HardwarePanel {
    constructor(host, { controller, getSource, getSavedSource, onSave, isCurrent } = {}) {
        Object.assign(this, { host, controller, getSource, getSavedSource, onSave, isCurrent: isCurrent || (() => false) });
        this.context = null; this.epoch = 0; this.drafts = new Map(); this.ready = false;
        this.firmware = null; this.connection = null; this.busy = false; this.dirty = false;
        this.monitoring = false; this.statusLoaded = false; this.statusLoading = false; this.unoCompilerAvailable = null;
        this.build();
    }
    build() {
        this.details = element('details', undefined, 'hardware-panel'); this.details.id = 'hardwarePanel';
        this.details.append(element('summary', 'Nạp vào bộ kit thật'));
        const body = element('div', undefined, 'hardware-panel-body');
        body.append(element('p', 'Đưa chương trình từ bài học lên Arduino Uno hoặc micro:bit bằng cáp USB.', 'hardware-intro'));
        const step = (number, title, description, className) => {
            const section = element('section', undefined, `hardware-step ${className}`);
            const heading = element('div', undefined, 'hardware-step-head');
            const index = element('span', number, 'hardware-step-number'); index.setAttribute('aria-hidden', 'true');
            const content = element('div'); content.append(element('h3', title), element('p', description, 'hardware-note'));
            heading.append(index, content); section.append(heading); return section;
        };
        const sourceStep = step('1', 'Chọn và lưu mã', 'Dùng mã của bài, mở tệp hoặc dán chương trình của bạn.', 'hardware-step-source');
        const prepareStep = step('2', 'Chuẩn bị chương trình', 'Tạo tệp chương trình phù hợp với bo đã chọn.', 'hardware-step-prepare');
        const deviceStep = step('3', 'Kết nối và nạp', 'Cắm cáp truyền dữ liệu, chọn thiết bị rồi bắt đầu nạp.', 'hardware-step-device');
        this.scope = element('p', '', 'hardware-note'); this.scope.id = 'hardwareScope';
        this.signIn = element('p', 'Đăng nhập để chuẩn bị, lưu mã và nạp vào bộ kit của bạn.', 'hardware-note'); this.signIn.id = 'hardwareSignIn';
        const boardLabel = element('label', 'Bo mạch của bạn', 'hardware-board-label'); boardLabel.htmlFor = 'hardwareBoard';
        this.board = element('select'); this.board.id = 'hardwareBoard'; boardLabel.append(this.board);
        this.support = element('p', '', 'hardware-note'); this.support.id = 'hardwareSupport';
        this.compilerNotice = element('div', undefined, 'hardware-compiler-notice'); this.compilerNotice.hidden = true;
        this.compilerMessage = element('span');
        const refresh = this.button('Kiểm tra lại', 'hardwareRefreshStatus', () => void this.loadStatus(true));
        this.readExisting = this.button('Đọc chương trình đang có', 'hardwareReadExisting', () => {
            this.monitor.open = true;
            this.monitor.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            this.monitorStart.focus({ preventScroll: true });
        });
        this.compilerNotice.append(this.compilerMessage, refresh, this.readExisting);
        const sourceLabel = element('label', 'Nội dung mã', 'hardware-source-label'); sourceLabel.htmlFor = 'hardwareSource';
        this.source = element('textarea'); this.source.id = 'hardwareSource'; this.source.rows = 8; this.source.maxLength = SOURCE_LIMIT; this.source.spellcheck = false;
        this.source.setAttribute('translate', 'no'); this.source.setAttribute('aria-describedby', 'hardwareSourceSize');
        this.source.placeholder = 'Dán mã Arduino C++ hoặc MicroPython phù hợp với bo đã chọn.';
        this.sourceSize = element('p', '', 'hardware-note'); this.sourceSize.id = 'hardwareSourceSize';
        const sourceActions = element('div', undefined, 'hardware-actions');
        this.sample = this.button('Dùng mã của bài', 'hardwareUseSample', () => void this.loadSource(false));
        this.saved = this.button('Lấy mã đã lưu', 'hardwareUseSaved', () => void this.loadSource(true));
        this.save = this.button('Lưu mã vào bài', 'hardwareSaveSource', () => void this.saveSource());
        const importLabel = element('label', 'Mở tệp mã', 'hardware-file-label'); importLabel.htmlFor = 'hardwareSourceFile';
        this.sourceFile = element('input'); this.sourceFile.type = 'file'; this.sourceFile.id = 'hardwareSourceFile'; importLabel.append(this.sourceFile);
        sourceActions.append(this.sample, this.saved, importLabel);
        const sourceFooter = element('div', undefined, 'hardware-source-footer'); sourceFooter.append(this.sourceSize, this.save);
        const preparation = element('div', undefined, 'hardware-actions');
        this.prepare = this.button('Chuẩn bị chương trình', 'hardwarePrepare', () => void this.prepareSource(), 'btn--primary');
        const hexLabel = this.hexLabel = element('label', 'Mở tệp HEX', 'hardware-file-label'); hexLabel.htmlFor = 'hardwareHexFile';
        this.hexFile = element('input'); this.hexFile.type = 'file'; this.hexFile.id = 'hardwareHexFile'; this.hexFile.accept = '.hex'; hexLabel.append(this.hexFile);
        this.download = this.button('Tải tệp HEX', 'hardwareDownloadHex', () => this.downloadHex());
        preparation.append(this.prepare);
        const hexTools = element('div', undefined, 'hardware-hex-tools');
        hexTools.append(element('p', 'Tệp chương trình', 'hardware-tools-title'), element('p', 'Mở HEX đã có hoặc tải bản vừa chuẩn bị.', 'hardware-note'));
        const hexActions = element('div', undefined, 'hardware-actions'); hexActions.append(hexLabel, this.download); hexTools.append(hexActions);
        this.firmwareLabel = element('p', 'Chưa có chương trình đã chuẩn bị.', 'hardware-note'); this.firmwareLabel.id = 'hardwareFirmware';
        const deviceActions = element('div', undefined, 'hardware-actions');
        this.connect = this.button('Kết nối USB', 'hardwareConnect', () => void this.connectDevice());
        this.flash = this.button('Nạp vào bo', 'hardwareFlash', () => void this.flashDevice(), 'btn--primary');
        this.disconnect = this.button('Ngắt kết nối', 'hardwareDisconnect', () => void this.disconnectDevice());
        this.cancel = this.button('Hủy thao tác', 'hardwareCancel', () => this.cancelOperation()); this.cancel.hidden = true;
        deviceActions.append(this.connect, this.flash);
        const deviceSecondary = element('div', undefined, 'hardware-actions hardware-device-secondary'); deviceSecondary.append(this.disconnect, this.cancel);
        this.progress = element('progress'); this.progress.id = 'hardwareProgress'; this.progress.max = 100; this.progress.hidden = true; this.progress.setAttribute('aria-label', 'Tiến trình chuẩn bị và nạp chương trình');
        this.status = element('p', '', 'hardware-status'); this.status.id = 'hardwareStatus'; this.status.setAttribute('role', 'status'); this.status.setAttribute('aria-live', 'polite');
        this.diagnostics = element('details'); this.diagnostics.id = 'hardwareDiagnostics'; this.diagnostics.hidden = true; this.diagnostics.append(element('summary', 'Chi tiết lỗi'));
        this.diagnosticText = element('pre'); this.diagnostics.append(this.diagnosticText);
        this.monitor = element('details', undefined, 'hardware-monitor'); this.monitor.id = 'hardwareMonitor'; this.monitor.append(element('summary', 'Serial Monitor · Arduino'));
        const monitorActions = element('div', undefined, 'hardware-actions'); const baudLabel = element('label', 'Tốc độ'); baudLabel.htmlFor = 'hardwareBaud';
        this.baud = element('select'); this.baud.id = 'hardwareBaud';
        for (const value of [9600, 19200, 38400, 57600, 115200]) { const option = element('option', `${value} baud`); option.value = String(value); this.baud.append(option); }
        baudLabel.append(this.baud); this.monitorStart = this.button('Đọc Serial', 'hardwareMonitorStart', () => void this.startMonitor());
        this.monitorStop = this.button('Dừng đọc', 'hardwareMonitorStop', () => this.stopMonitor());
        const clear = this.button('Xóa màn hình', 'hardwareMonitorClear', () => { this.serialOutput.textContent = ''; });
        monitorActions.append(baudLabel, this.monitorStart, this.monitorStop, clear);
        this.serialOutput = element('pre'); this.serialOutput.id = 'hardwareSerialOutput'; this.serialOutput.setAttribute('aria-label', 'Dữ liệu Serial từ bo Arduino');
        this.monitor.append(element('p', 'Chương trình đã nạp vẫn nằm trên bo sau khi rút USB. Khi cắm lại hoặc mở lại trang, chọn Kết nối và đọc Serial để xem dữ liệu; không cần nạp lại.', 'hardware-note'),
            element('p', 'Chọn tốc độ trùng với Serial.begin(...) trong chương trình. Đóng Serial Monitor ở Arduino IDE hoặc tab khác. Khi mở Serial, bo có thể chạy lại chương trình từ đầu.', 'hardware-note'), monitorActions, this.serialOutput);
        const guide = element('details'); guide.append(element('summary', 'Cách kết nối bộ kit'));
        const steps = element('ol');
        for (const text of ['Chọn đúng loại bo và kiểm tra sơ đồ nối dây của bài. Dùng cáp USB có truyền dữ liệu.', 'Ưu tiên Chrome hoặc Edge trên máy tính, mở website bằng HTTPS. Khi bấm Kết nối USB, chọn đúng thiết bị trong hộp thoại của trình duyệt.', 'Chọn Arduino Uno cho Uno R1/R2/R3 hoặc bo tương thích dùng ATmega328P và bootloader Uno Optiboot; trên bo có thể chỉ in chữ UNO. Uno R4, Mega, Nano và ESP cần bộ nạp riêng.', 'Chuẩn bị chương trình trước khi nạp. Arduino Uno dùng mã Arduino C++; micro:bit dùng MicroPython và cần chọn đúng V1 hoặc V2.', 'Trong khi nạp, giữ cáp USB và trang này. Nếu lượt nạp bị ngắt, hãy nạp lại toàn bộ chương trình.', 'Sau khi bo xác nhận nhận chương trình, kiểm tra hành vi trên bộ kit. Tệp HEX có thể tải về để nạp bằng công cụ phù hợp khi trình duyệt không hỗ trợ kết nối.']) steps.append(element('li', text));
        guide.append(steps);
        const boardBar = element('div', undefined, 'hardware-board-bar'); boardBar.append(boardLabel, this.support);
        sourceStep.append(sourceActions, sourceLabel, this.source, sourceFooter);
        prepareStep.append(this.compilerNotice, preparation, this.firmwareLabel, hexTools);
        deviceStep.append(deviceActions, deviceSecondary);
        const workspace = element('div', undefined, 'hardware-step-grid'); workspace.append(sourceStep, prepareStep, deviceStep);
        const feedback = element('div', undefined, 'hardware-feedback'); feedback.append(this.progress, this.status, this.diagnostics);
        const supportTools = element('div', undefined, 'hardware-support-tools'); supportTools.append(this.monitor, guide);
        body.append(this.scope, this.signIn, boardBar, workspace, feedback, supportTools);
        this.details.append(body); this.host.replaceChildren(this.details);
        this.details.addEventListener('toggle', () => {
            if (this.details.open && this.canUse()) { void this.loadStatus(); this.startWarmup(); }
            else this.stopWarmup();
        });
        this.board.addEventListener('change', () => this.changeBoard());
        this.source.addEventListener('input', () => this.sourceChanged());
        this.sourceFile.addEventListener('change', () => void this.importSource());
        this.hexFile.addEventListener('change', () => void this.importHex());
    }
    button(text, id, handler, className) {
        const button = element('button', text, className); button.type = 'button'; button.id = id; button.addEventListener('click', handler); return button;
    }
    setContext(context, options = {}) {
        const supported = ['arduino', 'microbit'].includes(context?.courseId);
        const key = contextKey(context), changed = key !== contextKey(this.context) || Boolean(context?.ready) !== Boolean(this.context?.ready);
        if (!changed && this.context) { this.context = { ...context }; this.options = options; this.updateControls(); return; }
        if (this.context?.ownerId && this.dirty) this.drafts.set(contextKey(this.context), { board: this.board.value, source: this.source.value });
        const ownerChanged = this.context?.ownerId !== context?.ownerId;
        if (ownerChanged) this.drafts.clear();
        const previousTask = this.task, previousMonitor = this.monitorTask, previousConnection = this.connection;
        this.clearConnectionWatcher();
        this.abortController?.abort(); this.monitorAbort?.abort(); this.stopWarmup(); this.epoch++;
        if (ownerChanged) this.controller?.clearPrivateData?.();
        const epoch = this.epoch; this.connection = null; this.task = null; this.monitorTask = null; this.monitoring = false;
        this.context = { ...context }; this.options = options; this.ready = Boolean(supported && context?.ready && context.ownerId);
        this.host.hidden = !supported; this.details.open = false; this.firmware = null; this.compiledSource = null; this.dirty = false;
        this.source.value = ''; this.serialOutput.textContent = ''; this.diagnostics.hidden = true; this.diagnosticText.textContent = '';
        this.progress.hidden = true; this.sourceFile.value = ''; this.hexFile.value = '';
        const choices = context?.courseId === 'microbit' ? ['microbit-v2', 'microbit-v1'] : ['arduino-uno-r3'];
        this.board.replaceChildren(...choices.map(value => { const option = element('option', BOARDS[value].name); option.value = value; return option; }));
        const draft = this.ready ? this.drafts.get(key) : null;
        this.board.value = choices.includes(draft?.board) ? draft.board : choices.includes(options.suggestedBoard) ? options.suggestedBoard : choices[0];
        if (draft) { this.source.value = draft.source; this.dirty = true; }
        this.statusLoaded = false; this.statusLoading = false; this.unoCompilerAvailable = null; this.firmwareOrigin = '';
        this.firmwareLabel.textContent = 'Chưa có chương trình đã chuẩn bị.';
        this.scope.textContent = this.ready ? `Bài ${context.lessonId} · tài khoản ${context.accountLabel || 'đang đăng nhập'}` : 'Mã và kết nối thiết bị được giữ riêng theo tài khoản đang đăng nhập.';
        this.setStatus(this.ready ? 'Dán mã hoặc chọn mã của bài để bắt đầu.' : 'Đăng nhập để chuẩn bị và nạp chương trình.', 'ready');
        this.busy = Boolean(previousTask || previousMonitor || previousConnection);
        this.updateControls();
        if (this.busy) {
            this.setStatus('Đang đóng kết nối USB của phiên trước…', 'working');
            Promise.allSettled([previousTask, previousMonitor].filter(Boolean)).then(async () => {
                if (previousConnection) await this.release(previousConnection);
            }).finally(() => { if (epoch === this.epoch) { this.busy = false; this.setStatus(this.ready ? 'Dán mã hoặc chọn mã của bài để bắt đầu.' : 'Đăng nhập để chuẩn bị và nạp chương trình.', 'ready'); this.updateControls(); } });
        }
    }
    canUse() { return Boolean(this.ready && this.context?.ownerId && this.isCurrent(this.context)); }
    stopWarmup() { this.warmupAbort?.abort(); this.warmupAbort = null; }
    startWarmup() {
        if (!this.details.open || !this.canUse() || this.board.value !== 'arduino-uno-r3' || !this.controller?.warmup || this.warmupAbort) return;
        const controller = new AbortController(); this.warmupAbort = controller;
        // Metadata only: no source, device permission or compiler job. A later
        // explicit Prepare shares this bounded request. Failures do not replace
        // editing/USB feedback; the explicit action can retry normally.
        Promise.resolve().then(() => this.controller.warmup({ signal: controller.signal })).catch(() => {});
    }
    capabilities() {
        try { return this.controller?.capabilities?.() || {}; } catch { return {}; }
    }
    current(epoch, signal) { return epoch === this.epoch && this.canUse() && !signal?.aborted; }
    sourceLimit() { return this.board.value === 'arduino-uno-r3' ? SOURCE_LIMIT : 20 * 1024; }
    validateSource() {
        const source = this.source.value;
        if (!source.trim()) throw new Error('Dán mã hoặc mở tệp mã trước khi chuẩn bị chương trình.');
        if (source.includes('\0') || encoder.encode(source).length > this.sourceLimit()) throw new Error(`Mã nguồn cần là văn bản UTF-8 không quá ${this.sourceLimit() / 1024} KiB.`);
        return source;
    }
    invalidateFirmware() {
        this.firmware = null; this.compiledSource = null; this.firmwareOrigin = ''; this.firmwareLabel.textContent = 'Mã đã đổi; chuẩn bị lại chương trình trước khi nạp.';
    }
    sourceChanged() {
        this.abortController?.abort(); this.invalidateFirmware(); this.dirty = Boolean(this.source.value);
        this.setStatus('Mã đã thay đổi. Chuẩn bị lại chương trình để nạp đúng phiên bản.', 'ready'); this.updateControls();
    }
    changeBoard() {
        if (!this.canUse() || this.busy || this.monitoring) return;
        this.stopWarmup(); this.startWarmup();
        this.invalidateFirmware(); this.stopMonitor();
        this.dirty = Boolean(this.source.value);
        const previous = this.connection; this.connection = null;
        if (previous) void this.release(previous);
        this.setStatus('Đã đổi loại bo. Kiểm tra mã phù hợp rồi chuẩn bị chương trình.', 'ready'); this.updateControls();
    }
    updateControls() {
        const usable = this.canUse(), busy = this.busy || this.monitoring;
        const board = BOARDS[this.board.value]; const capabilities = this.capabilities();
        const transport = Boolean(capabilities.secureContext && capabilities[board?.transport]);
        this.signIn.hidden = usable;
        this.board.disabled = !usable || busy; this.source.disabled = !usable || this.busy;
        this.sourceFile.disabled = !usable || busy; this.hexFile.disabled = !usable || busy;
        for (const control of [this.sample, this.saved, this.save]) control.disabled = !usable || busy;
        this.sample.disabled ||= this.options?.hasSample === false;
        this.saved.disabled ||= this.options?.hasSaved === false || !(this.options?.savedSource || this.getSavedSource);
        this.prepare.textContent = 'Chuẩn bị chương trình';
        this.prepare.disabled = !usable || busy || !this.source.value.trim();
        this.connect.disabled = !usable || busy || !transport || Boolean(this.connection);
        this.flash.disabled = !usable || busy || !transport || !this.connection || !this.firmware;
        this.disconnect.disabled = !usable || busy || !this.connection;
        this.download.disabled = !usable || this.busy || !this.firmware;
        this.hexLabel.hidden = typeof this.controller?.loadHex !== 'function';
        this.cancel.hidden = !this.busy; this.cancel.disabled = !this.abortController || this.abortController.signal.aborted;
        this.monitor.hidden = this.board.value !== 'arduino-uno-r3' || typeof this.controller?.monitor !== 'function';
        this.monitorStart.disabled = !usable || busy || !transport;
        this.monitorStart.textContent = this.connection ? 'Đọc Serial' : 'Kết nối và đọc Serial';
        this.readExisting.disabled = !usable || busy || !transport;
        this.monitorStop.disabled = !this.monitoring; this.baud.disabled = busy;
        this.sourceFile.accept = this.board.value === 'arduino-uno-r3' ? '.ino,.cpp,.h,.txt' : '.py,.txt';
        this.source.maxLength = this.sourceLimit();
        const bytes = encoder.encode(this.source.value).length;
        this.sourceSize.textContent = `${bytes.toLocaleString('vi-VN')} / ${this.sourceLimit().toLocaleString('vi-VN')} byte UTF-8`;
        if (!capabilities.secureContext) this.support.textContent = 'Kết nối USB cần website HTTPS hoặc localhost. Bạn vẫn có thể chuẩn bị và tải tệp HEX.';
        else if (!transport) this.support.textContent = 'Trình duyệt này chưa hỗ trợ kết nối USB cho bo đã chọn. Dùng Chrome/Edge trên máy tính hoặc tải tệp HEX để nạp bằng công cụ phù hợp.';
        else this.support.textContent = 'Dùng cáp USB truyền dữ liệu. Trình duyệt chỉ kết nối khi bạn bấm nút và chọn thiết bị.';
        this.compilerNotice.hidden = this.board.value !== 'arduino-uno-r3' || this.unoCompilerAvailable !== false;
        this.compilerMessage.textContent = 'Máy chủ chưa bật biên dịch mã Arduino tự nhập. Quản trị viên cần kết nối dịch vụ một lần; sau đó mọi người dán mã, chuẩn bị và nạp ngay trên web, không cần tải HEX. Mã mẫu nguyên bản có thể nạp ngay. Serial vẫn đọc được chương trình đã có trên bo. ';
        if (this.firmware) this.firmwareLabel.textContent = this.firmwareOrigin || `Chương trình cho ${board.name} đã sẵn sàng để tải hoặc nạp.`;
        else if (!this.compiledSource && !this.source.value) this.firmwareLabel.textContent = 'Chưa có chương trình đã chuẩn bị.';
    }
    setStatus(message, state = 'ready') {
        if (this.status.textContent !== message) this.status.textContent = message;
        this.status.dataset.state = state;
    }
    showError(error) {
        if (error?.name === 'AbortError' || error?.code === 'REQUEST_ABORTED') { this.setStatus('Đã hủy thao tác.', 'cancelled'); return; }
        if (error?.code === 'HARDWARE_COMPILER_UNAVAILABLE' && error?.details?.setupRequired === true) {
            this.unoCompilerAvailable = false; this.statusLoaded = true;
        }
        const message = error?.name === 'NotFoundError' ? 'Bạn chưa chọn thiết bị USB. Bấm Kết nối USB để chọn lại.'
            : error?.name === 'NotAllowedError' || error?.name === 'SecurityError' ? 'Trình duyệt chưa cho phép truy cập thiết bị. Kiểm tra quyền USB và dùng website HTTPS.'
                : error?.message || 'Thao tác chưa hoàn tất. Kiểm tra bộ kit và thử lại.';
        this.setStatus(message, 'error');
        const raw = error?.diagnostics ?? error?.details?.diagnostics;
        const diagnostics = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map(item => {
            if (typeof item === 'string') return item;
            if (!item || typeof item.message !== 'string') return '';
            const line = Number.isInteger(item.line) && item.line > 0 ? `Dòng ${item.line}` : '';
            const column = line && Number.isInteger(item.column) && item.column > 0 ? `, cột ${item.column}` : '';
            return (line ? `${line}${column}: ` : '') + item.message;
        }).filter(Boolean).join('\n') : '';
        this.diagnostics.hidden = !diagnostics; this.diagnostics.open = Boolean(diagnostics); this.diagnosticText.textContent = diagnostics.slice(0, 16000);
    }
    progressEvent(value, epoch, signal) {
        if (!this.current(epoch, signal)) return;
        let percent = typeof value === 'number' ? value : value?.percent;
        if (!Number.isFinite(percent) && Number.isFinite(value?.progress)) percent = value.progress * 100;
        if (!Number.isFinite(percent) && value?.total > 0) percent = (value.loaded ?? value.current ?? 0) * 100 / value.total;
        this.progress.hidden = false;
        if (Number.isFinite(percent)) this.progress.value = Math.max(0, Math.min(100, percent)); else this.progress.removeAttribute('value');
        if (typeof value?.message === 'string') this.setStatus(value.message.slice(0, 250), 'working');
    }
    async perform(kind, message, action) {
        if (!this.canUse() || this.busy || this.monitoring) return;
        const epoch = this.epoch, controller = new AbortController(); this.abortController = controller; this.busy = true;
        this.diagnostics.hidden = true; this.progress.hidden = false; this.progress.removeAttribute('value');
        this.setStatus(message, 'working'); this.updateControls();
        const task = (async () => {
            try { await action({ epoch, signal: controller.signal, onProgress: value => this.progressEvent(value, epoch, controller.signal) }); }
            catch (error) { if (epoch === this.epoch && this.canUse()) this.showError(controller.signal.aborted ? aborted() : error); }
            finally {
                if (controller.signal.aborted && epoch === this.epoch && this.connection) { const connection = this.connection; this.connection = null; await this.release(connection); }
                if (epoch === this.epoch) { this.busy = false; this.abortController = null; this.task = null; this.progress.hidden = true; this.updateControls(); }
            }
        })();
        this.task = task; await task;
    }
    async loadStatus(force = false) {
        if (this.board.value !== 'arduino-uno-r3' || !this.canUse() || !this.controller?.status || this.statusLoading || this.statusLoaded && !force) return;
        const epoch = this.epoch; this.statusLoading = true;
        try {
            const value = await this.controller.status();
            if (epoch !== this.epoch || !this.canUse()) return;
            this.unoCompilerAvailable = value?.unoCompilerAvailable === true; this.statusLoaded = true;
        } catch { if (epoch === this.epoch) {
            this.unoCompilerAvailable = null; this.statusLoaded = false;
            if (force && this.canUse()) this.setStatus('Chưa đọc được trạng thái bộ biên dịch. Kiểm tra kết nối rồi thử lại; mã đang nhập vẫn được giữ.', 'error');
        } }
        finally { if (epoch === this.epoch) { this.statusLoading = false; this.updateControls(); } }
    }
    async loadSource(saved) {
        if (!this.canUse() || this.busy || this.monitoring) return;
        const epoch = this.epoch, context = { ...this.context }, board = this.board.value, previousSource = this.source.value;
        try {
            const value = saved ? await (this.getSavedSource?.(context, board) ?? this.options?.savedSource)
                : await (this.getSource?.(context, board) ?? this.options?.sampleSource);
            if (epoch !== this.epoch || !this.canUse() || board !== this.board.value) return;
            if (this.source.value !== previousSource) throw new Error('Mã đang nhập đã thay đổi. Bấm lại nút lấy mã nếu bạn muốn thay thế bản đang nhập.');
            if (typeof value !== 'string' || !value.trim()) throw new Error(saved ? 'Bài này chưa có bản mã đã lưu phù hợp với bo đang chọn.' : 'Chưa có mã phù hợp cho bo này. Dán mã hoặc mở tệp của bạn.');
            if (encoder.encode(value).length > this.sourceLimit() || value.includes('\0')) throw new Error(`Bản mã vượt ${this.sourceLimit() / 1024} KiB hoặc không phải văn bản hợp lệ.`);
            this.source.value = value; this.sourceChanged();
        } catch (error) { if (epoch === this.epoch) this.showError(error); }
    }
    async importSource() {
        const file = this.sourceFile.files?.[0]; this.sourceFile.value = '';
        if (!file || !this.canUse() || this.busy) return;
        const epoch = this.epoch, board = this.board.value, previousSource = this.source.value;
        try {
            if (file.size > this.sourceLimit()) throw new Error(`Tệp mã tối đa ${this.sourceLimit() / 1024} KiB.`);
            if (!(this.board.value === 'arduino-uno-r3' ? /\.(ino|cpp|h|txt)$/i : /\.(py|txt)$/i).test(file.name)) throw new Error('Chọn tệp mã phù hợp với loại bo đang dùng.');
            const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
            if (epoch !== this.epoch || board !== this.board.value || !this.canUse()) return;
            if (this.source.value !== previousSource) throw new Error('Mã đang nhập đã thay đổi trong lúc đọc tệp. Giữ bản đang nhập hoặc chọn lại tệp để thay thế.');
            if (source.includes('\0')) throw new Error('Tệp mã không phải văn bản hợp lệ.');
            this.source.value = source; this.sourceChanged();
        } catch (error) { if (epoch === this.epoch) this.showError(error); }
    }
    async importHex() {
        const file = this.hexFile.files?.[0]; this.hexFile.value = '';
        if (!file || !this.canUse() || this.busy) return;
        await this.perform('hex', 'Đang kiểm tra tệp HEX…', async ({ epoch, signal }) => {
            const maximum = this.board.value === 'arduino-uno-r3' ? 256 * 1024 : 2 * 1024 * 1024;
            if (!/\.hex$/i.test(file.name) || file.size > maximum) throw new Error(`Chọn tệp HEX không quá ${this.board.value === 'arduino-uno-r3' ? '256 KiB' : '2 MiB'}, đúng loại bo đang dùng.`);
            const hex = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
            if (!this.current(epoch, signal)) throw aborted();
            const board = this.board.value; const firmware = await this.controller.loadHex({ board, hex }, { signal });
            if (!this.current(epoch, signal)) throw aborted();
            this.acceptFirmware(firmware, this.source.value, `Tệp HEX: ${file.name}. Tệp này không chứa bản mã nguồn đã nhập.`);
            this.setStatus('Đã kiểm tra tệp HEX. Kết nối đúng bo để nạp.', 'ready');
        });
    }
    acceptFirmware(firmware, source, origin) {
        if (!firmware || firmware.board !== this.board.value || typeof firmware.hex !== 'string' || !firmware.hex.trim()) throw new Error('Chương trình trả về không khớp loại bo đang chọn.');
        this.firmware = firmware; this.compiledSource = source; this.firmwareOrigin = origin || `${firmware.origin === 'sample' ? 'Mã mẫu' : 'Chương trình'} cho ${BOARDS[this.board.value].name} đã sẵn sàng.`;
    }
    async prepareSource() {
        if (!this.canUse() || this.busy) return;
        let source; try { source = this.validateSource(); } catch (error) { this.showError(error); return; }
        const board = this.board.value; this.invalidateFirmware();
        await this.perform('compile', board === 'arduino-uno-r3' ? 'Đang chuẩn bị chương trình cho Arduino Uno…' : 'Đang tạo chương trình cho micro:bit…', async ({ epoch, signal, onProgress }) => {
            const firmware = await this.controller.compile({ board, source }, { signal, onProgress });
            if (!this.current(epoch, signal) || source !== this.source.value || board !== this.board.value) throw aborted();
            this.acceptFirmware(firmware, source);
            if (board === 'arduino-uno-r3' && firmware.origin === 'source') {
                this.unoCompilerAvailable = true; this.statusLoaded = true;
            }
            this.setStatus('Đã chuẩn bị chương trình. Kết nối USB rồi bấm Nạp vào bo.', 'ready');
        });
    }
    async connectDevice() {
        if (!this.canUse() || this.busy || this.monitoring || this.connection) return;
        const board = this.board.value;
        // Invoke the picker in the original user click, before any await.
        let request;
        try { request = this.controller.connect(board); } catch (error) { this.showError(error); return; }
        await this.perform('connect', 'Chọn đúng thiết bị trong hộp thoại USB…', async ({ epoch, signal }) => {
            // Browser pickers cannot be dismissed by script. Leave this account
            // scope promptly on abort and close any device granted afterwards.
            const connection = await new Promise((resolve, reject) => {
                const cancel = () => reject(aborted());
                if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true });
                Promise.resolve(request).then(value => {
                    signal.removeEventListener('abort', cancel);
                    if (signal.aborted) { void this.release(value); return; }
                    resolve(value);
                }, error => { signal.removeEventListener('abort', cancel); reject(error); });
            });
            if (!this.current(epoch, signal) || board !== this.board.value) { await this.release(connection); throw aborted(); }
            if (!connection || connection.board !== board) { await this.release(connection); throw new Error('Thiết bị trả về không khớp loại bo đã chọn.'); }
            this.connection = connection;
            this.clearConnectionWatcher();
            const dispose = this.controller?.watchConnection?.(connection, () => { void this.connectionLost(connection); });
            if (typeof dispose === 'function') this.connectionWatcher = { connection, dispose };
            this.setStatus(board === 'arduino-uno-r3'
                ? 'Đã chọn Arduino Uno. Mở Serial Monitor để đọc chương trình đang chạy; chỉ bấm Nạp khi muốn thay chương trình.'
                : `Đã chọn ${BOARDS[board].name}. Chỉ bấm Nạp khi sơ đồ và chương trình đã sẵn sàng.`, 'ready');
        });
    }
    async flashDevice() {
        if (!this.canUse() || this.busy || this.monitoring || !this.connection || !this.firmware) return;
        if (this.compiledSource !== this.source.value || this.firmware.board !== this.board.value || this.connection.board !== this.board.value) {
            this.invalidateFirmware(); this.setStatus('Mã hoặc loại bo đã đổi. Chuẩn bị lại chương trình trước khi nạp.', 'error'); this.updateControls(); return;
        }
        const connection = this.connection, firmware = this.firmware;
        await this.perform('flash', 'Đang nạp chương trình; giữ cáp USB trong suốt thao tác…', async ({ epoch, signal, onProgress }) => {
            const result = await this.controller.flash(connection, firmware, { signal, onProgress });
            if (!this.current(epoch, signal)) throw aborted();
            if (this.board.value === 'arduino-uno-r3' && result?.verified === true) this.setStatus('Đã nạp và đọc đối chiếu chương trình trên Arduino. Kiểm tra hoạt động của bộ kit.', 'success');
            else if (this.board.value.startsWith('microbit-') && result?.transportAcknowledged === true) this.setStatus('Bo micro:bit đã xác nhận nhận chương trình. Kiểm tra chương trình trên bộ kit.', 'success');
            else throw new Error('Chưa nhận được xác nhận nạp từ bo. Không thể kết luận chương trình đã được nạp.');
        });
    }
    cancelOperation() {
        if (!this.busy || !this.abortController || this.abortController.signal.aborted) return;
        this.abortController.abort(); this.setStatus('Đang hủy thao tác. Đóng hộp thoại chọn thiết bị nếu đang mở.', 'working'); this.updateControls();
    }
    clearConnectionWatcher(connection) {
        const watcher = this.connectionWatcher;
        if (!watcher || connection && watcher.connection !== connection) return;
        this.connectionWatcher = null;
        try { watcher.dispose(); } catch { /* A device may already be detached. */ }
    }
    async connectionLost(connection) {
        if (this.connection !== connection) return;
        const epoch = this.epoch, tasks = [this.task, this.monitorTask].filter(Boolean);
        this.connection = null; this.clearConnectionWatcher(connection);
        this.abortController?.abort(); this.monitorAbort?.abort();
        await Promise.allSettled(tasks); await this.release(connection);
        if (epoch !== this.epoch || !this.canUse()) return;
        this.setStatus('USB đã ngắt kết nối. Cắm lại cáp, mở Serial Monitor và bấm Kết nối và đọc Serial. Chương trình đã nạp vẫn ở trên bo.', 'error');
        this.updateControls();
    }
    async release(connection) { if (connection) { this.clearConnectionWatcher(connection); try { await this.controller?.disconnect?.(connection); } catch { /* Device may already have disconnected; no stale handle is retained. */ } } }
    async disconnectDevice() {
        if (this.busy || !this.connection || !this.canUse()) return;
        await this.stopMonitor(); const connection = this.connection;
        await this.perform('disconnect', 'Đang đóng kết nối USB…', async ({ epoch, signal }) => {
            await this.controller.disconnect(connection);
            if (!this.current(epoch, signal)) return;
            this.connection = null; this.setStatus('Đã đóng kết nối USB của công cụ.', 'ready');
        });
    }
    async saveSource() {
        if (!this.canUse() || this.busy || this.monitoring) return;
        const epoch = this.epoch, context = { ...this.context }, board = this.board.value;
        try {
            const source = this.validateSource();
            if (await this.onSave?.(context, { source, board, extension: BOARDS[board].extension }) !== true) throw new Error('Chưa lưu được mã vào bài. Bản đang nhập vẫn được giữ.');
            if (epoch !== this.epoch || !this.canUse()) return;
            this.dirty = false; this.drafts.delete(contextKey(context)); this.setStatus('Đã giữ mã trong bài thực hành của tài khoản. Xem trạng thái đồng bộ ở phần Lưu bài.', 'ready');
        } catch (error) { if (epoch === this.epoch) this.showError(error); }
    }
    downloadHex() {
        if (!this.canUse() || !this.firmware || this.busy) return;
        if (this.compiledSource !== this.source.value) { this.invalidateFirmware(); this.updateControls(); return; }
        const url = URL.createObjectURL(new Blob([this.firmware.hex], { type: 'text/plain;charset=utf-8' }));
        const name = this.board.value === 'arduino-uno-r3' ? 'arduino-uno' : this.board.value;
        const link = element('a'); link.href = url; link.download = `${this.context.courseId}-${this.context.lessonId}-${name}.hex`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    async startMonitor() {
        if (!this.canUse() || this.busy || this.monitoring || this.board.value !== 'arduino-uno-r3' || typeof this.controller?.monitor !== 'function') return;
        const epoch = this.epoch;
        // connectDevice invokes the browser picker synchronously in this click.
        // Reading an already programmed kit never prepares or flashes firmware.
        if (!this.connection) await this.connectDevice();
        if (epoch !== this.epoch || !this.canUse() || !this.connection || this.busy || this.monitoring) return;
        const connection = this.connection, baud = Number(this.baud.value), controller = this.monitorAbort = new AbortController();
        this.monitoring = true; this.updateControls();
        const idleMessage = `Chưa nhận dữ liệu Serial trong 8 giây ở ${baud} baud. Kiểm tra tốc độ trùng Serial.begin(...), mã có Serial.print/println và đúng cổng USB. Có thể bấm RESET trên bo để chạy lại; chưa cần nạp lại chương trình.`;
        let idleTimer;
        const waitForData = () => {
            clearTimeout(idleTimer);
            idleTimer = setTimeout(() => { if (this.current(epoch, controller.signal)) this.setStatus(idleMessage, 'waiting'); }, 8000);
        };
        this.setStatus(`Đang mở Serial ở ${baud} baud. Chờ dữ liệu từ chương trình trên bo…`, 'working'); waitForData();
        const task = Promise.resolve().then(() => this.controller.monitor(connection, { baudRate: baud, signal: controller.signal,
            onData: value => { if (this.current(epoch, controller.signal) && value) {
                this.serialOutput.textContent = (this.serialOutput.textContent + String(value)).slice(-16384);
                this.setStatus(`Đang nhận dữ liệu Serial ở ${baud} baud. Dừng đọc trước khi nạp chương trình khác.`, 'working'); waitForData();
            } } }))
            .catch(async error => {
                if (epoch !== this.epoch || controller.signal.aborted) return;
                if (error?.code !== 'HARDWARE_DEVICE_BUSY' && this.connection === connection) {
                    this.connection = null; await this.release(connection);
                }
                if (epoch === this.epoch && this.canUse()) this.showError(error);
            })
            .finally(() => { clearTimeout(idleTimer); if (epoch === this.epoch) { this.monitoring = false; this.monitorTask = null; this.updateControls(); if (controller.signal.aborted) this.setStatus('Đã dừng đọc Serial.', 'ready'); } });
        this.monitorTask = task; await task;
    }
    async stopMonitor() { this.monitorAbort?.abort(); if (this.monitorTask) await this.monitorTask; }
    hasDraft() { return this.dirty || this.drafts.size > 0 || this.busy; }
    destroy() {
        this.clearConnectionWatcher();
        this.abortController?.abort(); this.monitorAbort?.abort(); this.epoch++;
        this.controller?.clearPrivateData?.();
        const connection = this.connection, tasks = [this.task, this.monitorTask].filter(Boolean);
        this.connection = null; this.ready = false; this.context = null; this.firmware = null; this.compiledSource = null;
        this.busy = false; this.monitoring = false; this.task = null; this.monitorTask = null;
        this.source.value = ''; this.serialOutput.textContent = ''; this.diagnosticText.textContent = ''; this.drafts.clear(); this.dirty = false;
        this.host.replaceChildren(); this.host.hidden = true;
        void Promise.allSettled(tasks).then(() => this.release(connection));
    }
}
