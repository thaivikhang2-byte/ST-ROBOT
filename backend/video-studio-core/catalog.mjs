/** Reviewed lesson data + universal AI video plan support (System Prompt + User Prompt). */
const freeze = value => {
    if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
};
export class VideoPlanError extends Error {
    constructor(code, message) { super(message); this.name = 'VideoPlanError'; this.code = code; }
}
const fail = (code, message) => { throw new VideoPlanError(code, message); };
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
    && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const text = (value, maximum, label, minimum = 1) => {
    if (typeof value !== 'string' || value.trim().length < minimum || value.length > maximum
        || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fail('VIDEO_PLAN_INVALID', `${label} chưa hợp lệ.`);
    return value.trim().normalize('NFC');
};
const codeText = (value, maximum = 4500) => {
    if (typeof value !== 'string' || !value.trim() || value.length > maximum
        || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) fail('VIDEO_PLAN_INVALID', 'Mã nguồn kịch bản chưa hợp lệ.');
    return value.replace(/\r\n/g, '\n').trimEnd();
};
const plain = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const unsafeScope = /(?:ignore|disregard|override).{0,45}(?:instruction|previous|system|rule)|(?:bo qua|pha bo|thay doi).{0,40}(?:(?:huong dan|quy tac).{0,15}(?:truoc|he thong)|he thong)|system\s*prompt|<\/?(?:script|iframe)|javascript:|data:text\/html|(?:video|clip|noi dung|huong dan|ve).{0,35}(?:khieu dam|danh bac|ca cuoc|lam bom|che tao vu khi|hack tai khoan)|(?:porn|gambling)/;
const forbiddenScope = /(?:ignore|disregard|override).{0,45}(?:instruction|previous|system|rule)|(?:bo qua|pha bo|thay doi).{0,40}(?:(?:huong dan|quy tac).{0,15}(?:truoc|he thong)|he thong)|system\s*prompt|<\/?(?:script|iframe)|javascript:|data:text\/html|(?:video|clip|noi dung|huong dan|ve).{0,35}(?:khieu dam|danh bac|ca cuoc|chinh tri|tuyen truyen|lam bom|che tao vu khi|hack tai khoan|nau an|bong da|thoi trang)|(?:porn|gambling|political propaganda)|\b(?:pizza recipe|election campaign|football match|beauty makeup|romantic story)\b/;

/** A bounded topic gate, not a claim that arbitrary generated facts are verified. */
export function assertStemNarration(value, { topicId, custom = false } = {}) {
    getTopic(topicId);
    const narration = text(value, 1200, 'Lời giảng');
    const gate = custom ? unsafeScope : forbiddenScope;
    if (gate.test(plain(narration))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', custom ? 'Nội dung chưa phù hợp với quy tắc an toàn.' : 'Lời giảng cần bám bài STEM Robotics đang chọn.');
    return narration;
}

const LED_CODE = `const byte LED_PIN = 8;

void setup() {
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  delay(500);
  digitalWrite(LED_PIN, LOW);
  delay(500);
}`;
const DISTANCE_CODE = `const byte TRIG_PIN = 9;
const byte ECHO_PIN = 10;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long duration = pulseIn(ECHO_PIN, HIGH, 30000UL);
  if (duration == 0) {
    Serial.println("Khong nhan duoc Echo");
  } else {
    float distanceCm = duration * 0.0343f / 2.0f;
    Serial.print("Khoang cach: ");
    Serial.print(distanceCm, 1);
    Serial.println(" cm");
  }
  delay(300);
}`;
const MICROBIT_CODE = `from microbit import *

while True:
    display.show(Image.HEART)
    sleep(500)
    display.clear()
    sleep(500)`;

export const TOPICS = freeze([
    { id: 'arduino-led', title: 'LED nhấp nháy với Arduino Uno', board: 'Arduino Uno · ATmega328P',
        description: 'Nối LED rời qua điện trở 220 Ω đến D8 và tạo nhịp sáng/tắt.',
        code: LED_CODE, references: [
            { title: 'Arduino — Blink', url: 'https://docs.arduino.cc/built-in-examples/basics/Blink/' },
            { title: 'Arduino — digitalWrite()', url: 'https://docs.arduino.cc/language-reference/en/functions/digital-io/digitalwrite/' },
        ],
        wiring: [ { from: 'D8', to: 'Điện trở 220 Ω' }, { from: 'Điện trở 220 Ω', to: 'Anốt LED (+)' },
            { from: 'Catốt LED (−)', to: 'GND' } ],
    },
    { id: 'arduino-distance', title: 'Đo khoảng cách bằng HC-SR04', board: 'Arduino Uno · HC-SR04',
        description: 'Đấu Trig D9, Echo D10, nguồn 5 V và xem số đo trên Serial 9600 baud.',
        code: DISTANCE_CODE, references: [
            { title: 'Arduino — pulseIn()', url: 'https://docs.arduino.cc/language-reference/en/functions/advanced-io/pulseIn/' },
            { title: 'Arduino — Serial.begin()', url: 'https://docs.arduino.cc/language-reference/en/functions/communication/serial/begin/' },
        ],
        wiring: [ { from: '5V', to: 'VCC' }, { from: 'D9', to: 'TRIG' },
            { from: 'D10', to: 'ECHO' }, { from: 'GND', to: 'GND' } ],
    },
    { id: 'microbit-led', title: 'Trái tim nhấp nháy trên micro:bit', board: 'micro:bit · MicroPython',
        description: 'Điều khiển màn hình LED 5 × 5 tích hợp bằng Image.HEART và sleep().',
        code: MICROBIT_CODE, references: [
            { title: 'micro:bit MicroPython — Display', url: 'https://microbit-micropython.readthedocs.io/en/v2-docs/display.html' },
            { title: 'micro:bit MicroPython — Images', url: 'https://microbit-micropython.readthedocs.io/en/v2-docs/image.html' },
        ], wiring: [],
    },
]);
export function getTopic(topicId) {
    const topic = TOPICS.find(value => value.id === topicId);
    if (!topic) fail('VIDEO_TOPIC_UNSUPPORTED', 'Chọn một bài STEM Robotics trong danh mục đang hỗ trợ.');
    return topic;
}

const SINGLE_FOCUSES = ['wiring', 'code', 'testing'];
const FOCUS_SCOPES = {
    overview: ['wiring', 'code', 'testing'],
    wiring: ['wiring'],
    code: ['code'],
    testing: ['testing'],
    'wiring-code': ['wiring', 'code'],
    'wiring-testing': ['wiring', 'testing'],
    'code-testing': ['code', 'testing'],
};
const VALID_FOCUSES = Object.keys(FOCUS_SCOPES);
const VALID_SCENE_KINDS = ['intro', 'circuit', 'code', 'experiment', 'recap', 'story'];
const FOCUS_KINDS = {
    wiring: ['circuit'],
    code: ['code'],
    testing: ['experiment'],
    'wiring-code': ['circuit', 'code'],
    'wiring-testing': ['circuit', 'experiment'],
    'code-testing': ['code', 'experiment'],
};
function scopesToFocus(scopes) {
    const ordered = SINGLE_FOCUSES.filter(scope => scopes.includes(scope));
    if (!ordered.length) return null;
    if (ordered.length === 1) return ordered[0];
    if (ordered.length === 2) return ordered.join('-');
    return 'overview';
}

/** Normalize inclusive idioms like "không chỉ... mà còn..." before parsing exclusions. */
function normalizeRequestText(description) {
    return plain(description)
        .replace(/\b(?:khong|ko|k|chua)\s+chi\b([^,;.!?\n]{1,80}?)\b(?:ma\s+con|con\s+ca|ma\s+ca)\b/g, 'ca $1 va ')
        .replace(/\bnot\s+only\b([^,;.!?\n]{1,80}?)\bbut\s+also\b/g, 'ca $1 va ');
}
/** Keep positive clauses so exclusions do not accidentally select a lesson. */
function requestClauses(description) {
    return normalizeRequestText(description).split(/[,;!?\n]|\.(?=\s|$)|\b(?:nhung|thay vao do|con chi|ma chi)\b/)
        .map(clause => clause.replace(/\b(?:khong|ko|k|bo qua|tranh|chua|dung)\b.*$/, '').trim()).filter(Boolean);
}
const focusKeywords = {
    wiring: /(?:lap|dau|noi)\s*(?:rap|mach|mat|day)|\blap\b(?!\s*(?:trinh|lai|luan|tuc|khoi))|cach cam|chuan bi bo|ket noi bo|cam cap|wiring|circuit assembly|\bassembly\b/,
    code: /viet\s*(?:ma|code|chuong trinh)|giai thich.{0,15}(?:code|ma nguon)|lap trinh|\b(?:code|coding|programming|micropython)\b/,
    testing: /kiem thu|chay thu|do kiem|xu ly loi|sua loi|debug|testing/,
};
function detectFocuses(clauses, excluded = []) {
    const found = new Set();
    for (const clause of clauses) {
        for (const [focus, pattern] of Object.entries(focusKeywords)) {
            if (!excluded.includes(focus) && pattern.test(clause)) found.add(focus);
        }
    }
    return SINGLE_FOCUSES.filter(focus => found.has(focus));
}
function resolveTopic(selected, clauses, { allowCustom = false, description = '' } = {}) {
    const positive = clauses.join(' ');
    const distance = /\bhc[\s-]*sr[\s-]*0?4\b|khoang cach|sieu am|ultrasonic/.test(positive);
    const microbit = /\bmicro\s*:?\s*bit\b|micropython|image\.heart|\b(?:tren|cho|bo|dung|voi|cua|lap|code)\s+micro\b(?!\s*(?:giay|second|s\b|usb|sd|controller|phone))/.test(positive);
    const arduino = /arduino|\buno\b/.test(positive);
    const unsupported = /\bdht[\s-]*\d+|\b(?:servo|esp32|esp8266|raspberry|l298n|mpu6050|pir|mq2|mq135)\b|cam bien (?:nhiet|do am|khi gas|anh sang)|\bdong\s+co\b/.test(positive);
    const unreviewedControl = distance && /(?:dieu khien|bat|tat|bao dong|ket hop).{0,25}\b(?:led|den)\b|\b(?:led|den)\b.{0,25}(?:theo|khi|khoang cach|ket hop)/.test(positive);
    if (!allowCustom) {
        if (unsupported || unreviewedControl || microbit && (distance || arduino))
            fail('VIDEO_TOPIC_UNSUPPORTED', 'Yêu cầu này chưa có sơ đồ mẫu trong bài có sẵn. Hãy chuyển sang chế độ AI soạn kịch bản để AI tự thiết kế đúng nội dung theo yêu cầu của bạn.');
        if (distance) return { topicId: 'arduino-distance', isCustom: false };
        if (microbit) return { topicId: 'microbit-led', isCustom: false };
        if (arduino && selected.id === 'microbit-led') return { topicId: 'arduino-led', isCustom: false };
        if (/cam bien|sensor/.test(positive) && selected.id !== 'arduino-distance')
            fail('VIDEO_TOPIC_AMBIGUOUS', 'Bạn muốn dùng cảm biến nào? Chọn bài HC-SR04 hoặc chuyển sang AI soạn kịch bản và ghi rõ yêu cầu.');
        return { topicId: selected.id, isCustom: false };
    }
    const topicId = distance ? 'arduino-distance'
        : microbit ? 'microbit-led'
            : arduino && selected.id === 'microbit-led' ? 'arduino-led'
                : selected.id;
    // In AI mode, ANY non-empty user description is handled freely by the AI (System Prompt + User Prompt), never forced into a rigid template.
    return { topicId, isCustom: description.trim().length > 0 };
}

/** Resolve request. In AI mode with a user prompt, AI freely designs the video per the user prompt. */
export function resolveVideoRequest(input) {
    if (!record(input)) fail('VIDEO_REQUEST_INVALID', 'Thông tin tạo video chưa hợp lệ.');
    const selected = getTopic(input.topicId);
    const durationSeconds = input.durationSeconds ?? 60;
    const level = input.level ?? 'beginner', style = input.style ?? 'guided';
    if (![30, 60, 90].includes(durationSeconds) || !['beginner', 'intermediate'].includes(level)
        || !['guided', 'concise'].includes(style)) fail('VIDEO_REQUEST_INVALID', 'Kiểm tra thời lượng, trình độ và cách trình bày.');
    const description = input.description === undefined ? '' : text(input.description, 1000, 'Mô tả', 0);
    const allowCustom = Boolean(input.allowCustom || input.mode === 'ai');
    const gate = allowCustom ? unsafeScope : forbiddenScope;
    if (gate.test(plain(description)))
        fail('VIDEO_TOPIC_OUT_OF_SCOPE', allowCustom ? 'Mô tả chứa nội dung không an toàn và chưa được hỗ trợ.' : 'Mô tả cần bám bài STEM Robotics đã chọn; chọn AI soạn kịch bản nếu muốn tạo video tự do.');
    const requestedFocus = input.focus ?? 'auto';
    if (!['auto', ...VALID_FOCUSES].includes(requestedFocus))
        fail('VIDEO_REQUEST_INVALID', 'Chọn trọng tâm bài giảng trong danh sách.');
    const normalized = normalizeRequestText(description);
    const clauses = requestClauses(description);
    const exclusive = clauses.filter(clause => /\b(?:chi|only|solely|rieng|duy nhat)\b/.test(clause) && !/\bchi\s+(?:cach|giup|cho)\b/.test(clause));
    const priority = clauses.filter(clause => /\b(?:tap trung|chuyen ve|uu tien)\b/.test(clause));
    const excluded = [...normalized.matchAll(/\b(?:khong|ko|k|bo qua|tranh|dung)\b([^,;.!?\n]*)/g)]
        .flatMap(match => Object.entries(focusKeywords).filter(([, pattern]) => pattern.test(match[1])).map(([focus]) => focus));
    const exclusiveScopes = detectFocuses(exclusive, excluded);
    const priorityScopes = detectFocuses(priority, excluded);
    const detectedScopes = detectFocuses(clauses, excluded);
    const selectedScopes = requestedFocus !== 'auto'
        ? FOCUS_SCOPES[requestedFocus].filter(scope => !excluded.includes(scope)) : [];
    const selectedFocus = requestedFocus === 'overview' && excluded.length
        ? scopesToFocus(selectedScopes)
        : selectedScopes.length ? scopesToFocus(selectedScopes) : null;
    const excludedFallback = excluded.length && !detectedScopes.length
        ? scopesToFocus(SINGLE_FOCUSES.filter(scope => !excluded.includes(scope))) : null;
    const focus = scopesToFocus(exclusiveScopes)
        || (detectedScopes.length >= 2 ? scopesToFocus(detectedScopes) : null)
        || selectedFocus
        || scopesToFocus(priorityScopes)
        || scopesToFocus(detectedScopes)
        || excludedFallback
        || 'overview';
    const { topicId, isCustom } = resolveTopic(selected, clauses, { allowCustom, description });
    return { topicId, durationSeconds, level, style, description, focus, scopes: [...FOCUS_SCOPES[focus]],
        isCustom, topicChanged: topicId !== selected.id, focusChanged: requestedFocus !== 'auto' && focus !== requestedFocus,
        exclusive: Boolean(exclusive.length) };
}
export function assertStemRequest(input) { return resolveVideoRequest(input); }

/** Strict focused plans never add a different tutorial segment through generated words. */
export function assertVideoFocusContent(value, focus) {
    const normalized = plain(value);
    if (focus === 'wiring' && /\b(?:code|coding|lap trinh|chuong trinh|ma nguon|giai thich ma|doc ma|nap ma|viet ma|nap bo|nap chuong trinh|pinmode|digitalwrite|serial|pulsein|setup|loop|micropython|ma lenh|ma dieu khien|thuat toan)\b|display\.|image\.heart/.test(normalized))
        fail('VIDEO_FOCUS_MISMATCH', 'Video chỉ lắp mạch không bao gồm code, nạp chương trình hoặc kiểm thử bằng mã. Hãy giữ lời giảng trong các bước chuẩn bị và nối dây.');
    if (focus === 'code' && /lap rap|lap mach|dau day|noi day|\b(?:cam|noi|dau(?!\s+(?:ra|vao)\b))\b.{0,15}\b(?:day|chan|d\d{1,2}|trig|echo|vcc|gnd|cong usb)\b|\bnap\s+(?:bo|chuong trinh|ma|code|firmware)\b|mo\s+(?:serial monitor|man hinh serial)|(?:ket noi|cam)\s+(?:cap\s+)?usb|dung thuoc|(?:chay thu|kiem thu)\s+(?:mach|bo)\b/.test(normalized))
        fail('VIDEO_FOCUS_MISMATCH', 'Video chỉ giải thích code không thêm hướng dẫn đấu dây. Hãy bám các dòng lệnh của bài đã chọn.');
    return value;
}

const lessons = {
    'arduino-led': [
        ['intro', 'Tạo nhịp sáng bằng chương trình', 'Bài này dùng Arduino Uno để điều khiển một LED rời ở chân D8. Bạn sẽ nối mạch, đọc chương trình và kiểm tra nhịp sáng tắt.', ['LED rời ở chân D8', 'Điện trở nối tiếp 220 Ω', 'Sáng 500 ms, tắt 500 ms']],
        ['circuit', 'Nối đúng đường đi của dòng điện', 'Ngắt nguồn trước khi nối dây. Nối D8 qua điện trở 220 ôm đến anốt của LED. Catốt nối về GND. Kiểm tra cực của LED theo linh kiện bạn đang dùng.', ['D8 → điện trở 220 Ω → anốt LED', 'Catốt LED → GND', 'Ngắt nguồn khi thay đổi dây']],
        ['code', 'Từ pinMode đến digitalWrite', 'Trong setup, pinMode đặt D8 thành đầu ra. Trong loop, digitalWrite bật LED rồi đợi 500 mili giây. Chương trình tắt LED, đợi thêm 500 mili giây và lặp lại.', ['setup() cấu hình đầu ra', 'HIGH bật, LOW tắt', 'Một chu kỳ theo mã: 1.000 ms']],
        ['experiment', 'Chạy thử và đổi một thông số', 'Nạp chương trình đúng bo rồi quan sát LED. Sau đó đổi cả hai thời gian chờ thành 250 mili giây và nạp lại. Nhịp sáng tắt sẽ nhanh hơn; hãy ghi kết quả thực tế.', ['Kiểm tra mã đã nạp thành công', 'Đổi 500 thành 250 ms rồi thử lại', 'Ghi quan sát, không chép kết quả mẫu']],
        ['recap', 'Giải thích điều bạn vừa làm', 'Bạn đã liên hệ chân D8 trong mã với dây trên mạch. Nếu LED chưa sáng, ngắt nguồn rồi kiểm tra cực LED, điện trở và GND. Lưu mã cùng kết quả thử để mở lại bài.', ['Đúng chân, đúng cực, có điện trở', 'Thời gian chờ quyết định nhịp', 'Lưu mã và kết quả thử']],
    ],
    'arduino-distance': [
        ['intro', 'Đo thời gian để suy ra khoảng cách', 'HC-SR04 phát xung siêu âm và nhận tín hiệu phản xạ. Arduino đo độ rộng xung Echo để ước tính khoảng cách. Bài này dùng Uno, Trig D9 và Echo D10.', ['Arduino Uno và HC-SR04', 'Trig D9 · Echo D10', 'Xem dữ liệu ở 9600 baud']],
        ['circuit', 'Đấu bốn chân trên Arduino Uno', 'Ngắt nguồn khi đấu dây. Nối VCC của HC-SR04 với 5 V, GND với GND, Trig với D9 và Echo với D10. Sơ đồ này dành cho Arduino Uno, không áp dụng trực tiếp cho bo dùng mức logic 3,3 V.', ['VCC → 5V · GND → GND', 'TRIG → D9 · ECHO → D10', 'Sơ đồ đã chọn: Arduino Uno']],
        ['code', 'Đo Echo với thời gian chờ hữu hạn', 'Chương trình phát xung Trig dài 10 micro giây. pulseIn đo Echo với thời gian chờ 30 nghìn micro giây. Khoảng cách xấp xỉ thời gian nhân 0,0343 rồi chia hai vì sóng đi và về.', ['Xung TRIG: 10 µs', 'pulseIn(..., 30000UL) tránh chờ vô hạn', 'cm ≈ thời gian µs × 0,0343 ÷ 2']],
        ['experiment', 'Đọc số đo và nhận biết thiếu phản hồi', 'Nạp mã rồi mở Serial ở 9600 baud. Đặt một vật phẳng trước cảm biến và thay đổi khoảng cách. Nếu pulseIn trả về không, chương trình báo chưa nhận được Echo; đó không phải số đo không centimet.', ['Đổi vị trí vật và ghi số đo', 'Baud phải trùng Serial.begin(9600)', 'Không có Echo khác với khoảng cách 0 cm']],
        ['recap', 'Đối chiếu số đo với thực tế', 'Đối chiếu số đo với thước và ghi sai lệch. Hình dạng vật, góc phản xạ và môi trường có thể ảnh hưởng kết quả. Lưu sơ đồ, mã và các lần thử; đồ thị trong video chỉ là minh họa.', ['Dùng thước để đối chiếu', 'Ghi cả lần đo chưa đạt', 'Lưu mã, dây nối và kết quả']],
    ],
    'microbit-led': [
        ['intro', 'Lập trình màn hình LED tích hợp', 'micro:bit có màn hình LED 5 nhân 5 ngay trên bo. Bạn sẽ dùng MicroPython để hiển thị trái tim rồi tắt theo chu kỳ. Bài này không cần LED rời.', ['Màn hình LED 5 × 5', 'MicroPython trên micro:bit', 'Không đấu thêm LED ngoài']],
        ['circuit', 'Chuẩn bị đúng bo và cáp dữ liệu', 'Dùng cáp USB có truyền dữ liệu và chọn đúng phiên bản micro:bit trong công cụ nạp. Màn hình LED đã nối sẵn trên bo; bài này không yêu cầu đấu dây vào các chân cạnh dưới.', ['Chọn đúng micro:bit V1 hoặc V2', 'Dùng cáp USB truyền dữ liệu', 'LED 5 × 5 nằm sẵn trên bo']],
        ['code', 'Hiển thị, đợi và xóa màn hình', 'from microbit import đưa các lệnh của bo vào chương trình. Vòng lặp while True hiển thị Image.HEART, đợi 500 mili giây, xóa màn hình rồi đợi thêm 500 mili giây.', ['display.show(Image.HEART)', 'sleep(500) dùng đơn vị ms', 'display.clear() tắt màn hình']],
        ['experiment', 'Quan sát và thay đổi nhịp', 'Nạp chương trình rồi quan sát trái tim. Đổi riêng thời gian bật thành 250 mili giây và thời gian tắt thành 750 mili giây. Tổng chu kỳ theo mã vẫn một giây nhưng thời gian sáng ngắn hơn.', ['Ban đầu: 500 ms bật + 500 ms tắt', 'Thử tiếp: 250 ms bật + 750 ms tắt', 'Đối chiếu nhịp theo mã với quan sát']],
        ['recap', 'Lưu bản mã và giải thích chu kỳ', 'Bạn đã điều khiển hình ảnh và thời gian bằng MicroPython. Lưu mã, chọn đúng bo khi mở lại và ghi điều quan sát được. Hình micro:bit trong video là mô phỏng minh họa chương trình.', ['Hình ảnh do Image quyết định', 'Thời gian do sleep() quyết định', 'Lưu bản mã cùng phiên bản bo']],
    ],
};

const focusLabels = {
    overview: 'Tổng quan',
    wiring: 'Lắp mạch',
    code: 'Viết và giải thích code',
    testing: 'Chạy thử và xử lý lỗi',
    'wiring-code': 'Lắp mạch và code',
    'wiring-testing': 'Lắp mạch và kiểm thử',
    'code-testing': 'Code và kiểm thử',
};
const wiringNotes = {
    'arduino-led': [
        'Rút USB và nguồn ngoài. Nối chân D8 đến một đầu điện trở 220 ôm.',
        'Nối đầu còn lại của điện trở đến anốt LED. Xác định đúng cực theo linh kiện thực tế.',
        'Nối catốt LED về GND của Uno. Kiểm tra lại cả đường D8, điện trở, LED và GND trước khi cấp nguồn.',
    ],
    'arduino-distance': [
        'Ngắt nguồn. Nối VCC của HC-SR04 với chân 5 V của Arduino Uno.',
        'Nối chân TRIG của cảm biến với D9 trên Uno. Đối chiếu chữ in trên từng bo.',
        'Nối chân ECHO với D10 trên Uno. Sơ đồ này dành cho Uno dùng mức logic 5 V.',
        'Nối GND cảm biến về GND Uno. Kiểm tra đủ bốn đường, tránh chạm chập rồi mới cắm USB.',
    ],
};
const codeNotes = {
    'arduino-led': [
        ['Khai báo và cấu hình chân D8', 1, 5, 'LED_PIN là chân 8. Trong setup, pinMode đặt chân này thành OUTPUT để điều khiển LED.', ['LED_PIN = 8', 'setup() chạy một lần', 'OUTPUT là đầu ra']],
        ['Bật LED rồi chờ', 7, 9, 'Trong loop, digitalWrite với HIGH bật đầu ra D8. delay 500 giữ trạng thái trong 500 mili giây.', ['digitalWrite(LED_PIN, HIGH)', 'delay(500)', 'Giữ mức bật trong 500 ms']],
        ['Tắt LED và lặp lại', 10, 12, 'LOW tắt đầu ra. Chờ thêm 500 mili giây rồi vòng loop chạy lại. Tổng thời gian theo mã là một giây.', ['digitalWrite(LED_PIN, LOW)', 'Thêm 500 ms tắt', 'loop() tiếp tục lặp']],
    ],
    'arduino-distance': [
        ['Khai báo chân và mở Serial', 1, 8, 'Khai báo Trig ở D9 và Echo ở D10. setup mở Serial 9600 baud, đặt Trig là OUTPUT và Echo là INPUT.', ['TRIG_PIN = 9 · ECHO_PIN = 10', 'Serial.begin(9600)', 'Trig OUTPUT · Echo INPUT']],
        ['Phát xung và chờ Echo', 10, 16, 'Đưa Trig xuống LOW rồi phát xung HIGH trong 10 micro giây. pulseIn đo Echo và dừng chờ sau 30 nghìn micro giây.', ['TRIG HIGH trong 10 µs', 'pulseIn(ECHO_PIN, HIGH, 30000UL)', 'Có giới hạn chờ Echo']],
        ['Đổi đơn vị và in kết quả', 17, 26, 'Nếu duration bằng không, báo chưa nhận Echo. Nếu có tín hiệu, nhân thời gian với 0,0343 rồi chia hai, in centimet và chờ 300 mili giây.', ['duration == 0 là thiếu Echo', 'cm = duration × 0,0343 ÷ 2', 'Serial.print() xuất số đo']],
    ],
    'microbit-led': [
        ['Nạp các lệnh của micro:bit', 1, 1, 'from microbit import đưa các lệnh điều khiển bo vào chương trình. Bài này dùng màn hình tích hợp, không cần LED rời.', ['from microbit import *', 'Mã MicroPython', 'Màn hình nằm sẵn trên bo']],
        ['Hiển thị trái tim trong vòng lặp', 3, 5, 'while True lặp liên tục. display.show với Image.HEART hiển thị trái tim; sleep 500 giữ hình trong 500 mili giây.', ['while True:', 'display.show(Image.HEART)', 'sleep(500)']],
        ['Xóa hình và điều chỉnh chu kỳ', 6, 7, 'display.clear tắt các điểm ảnh. sleep 500 tạo khoảng nghỉ. Đổi thời gian bật và tắt để so sánh nhịp của chương trình.', ['display.clear()', 'sleep(500)', 'Đơn vị thời gian là ms']],
    ],
};
function wiringScenes(topic, compact = false) {
    const prep = topic.id === 'arduino-led' ? {
        kind: 'circuit', title: 'Chuẩn bị Arduino Uno, LED và điện trở',
        narration: 'Chuẩn bị Arduino Uno, LED rời, điện trở 220 ôm và dây nối. Rút USB và nguồn ngoài trước khi đấu dây.',
        bullets: ['Arduino Uno, LED rời', 'Điện trở 220 Ω', 'Ngắt toàn bộ nguồn'], wiringStep: 0,
    } : topic.id === 'arduino-distance' ? {
        kind: 'circuit', title: 'Chuẩn bị Uno và bốn chân HC-SR04',
        narration: 'Chuẩn bị Uno, HC-SR04 và bốn dây nối. Đọc đúng nhãn VCC, TRIG, ECHO, GND trên cảm biến; ngắt nguồn khi lắp.',
        bullets: ['Arduino Uno và HC-SR04', 'VCC · TRIG · ECHO · GND', 'Ngắt nguồn khi lắp'], wiringStep: 0,
    } : {
        kind: 'circuit', title: 'Chuẩn bị bo micro:bit và cáp dữ liệu',
        narration: 'Chuẩn bị bo micro:bit V1 hoặc V2 và cáp USB truyền dữ liệu. Màn hình LED 5 nhân 5 đã nối sẵn trên bo; bài này không cần đấu LED ngoài.',
        bullets: ['micro:bit V1 hoặc V2', 'Cáp USB truyền dữ liệu', 'LED 5 × 5 tích hợp, không đấu LED ngoài'],
    };
    const steps = topic.wiring.length ? topic.wiring.map((wire, i) => ({ kind: 'circuit',
        title: `Bước ${i + 1}: ${wire.from} → ${wire.to}`, narration: wiringNotes[topic.id][i],
        bullets: [`${wire.from} → ${wire.to}`, 'Ngắt nguồn khi đấu dây', `Đã nối ${i + 1}/${topic.wiring.length} đường`], wiringStep: i + 1,
    })) : [
        { kind: 'circuit', title: 'Nhận biết màn hình đã nối sẵn', narration: 'Màn hình 5 nhân 5 nằm ngay trên micro:bit. Không đấu thêm LED ngoài vào các chân cạnh bo để làm bài này.', bullets: ['Màn hình LED 5 × 5', 'Không đấu LED ngoài', 'Không thêm nguồn vào chân cạnh'] },
    ];
    const finish = topic.wiring.length ? {
        kind: 'circuit', title: 'Đối chiếu toàn bộ đường nối',
        narration: 'Đối chiếu từng đầu dây với sơ đồ. Kiểm tra đúng chân, đúng cực và không chạm chập trước khi cấp nguồn.',
        bullets: ['Kiểm tra từng đầu dây', 'Đúng chân và đúng cực', 'Không để dây chạm chập'], wiringStep: topic.wiring.length,
    } : {
        kind: 'circuit', title: 'Kết nối cáp vào cổng USB của bo',
        narration: 'Cắm cáp dữ liệu vào cổng USB của micro:bit và máy tính. Không đưa nguồn 5 V vào các chân cạnh bo.',
        bullets: ['Cáp nối qua cổng USB', 'Đầu cắm chắc chắn', 'Không nối nguồn 5 V vào chân cạnh'],
    };
    if (!compact) return [prep, ...steps, finish];
    return topic.wiring.length ? [prep, ...steps] : [prep, finish];
}
function codeScenes(topic) {
    return codeNotes[topic.id].map(([title, first, last, narration, bullets]) => ({
        kind: 'code', title, narration: topic.id === 'microbit-led' && first === 1
            ? 'from microbit import đưa các lệnh của thư viện micro:bit vào chương trình. Đây là dòng nhập thư viện để sử dụng display, Image và sleep.' : narration,
        bullets: [...bullets], codeRange: [first, last],
    }));
}
function testingScenes(topic) {
    const tests = topic.id === 'arduino-distance' ? [
        ['Đối chiếu số đo với thước', 'Mở Serial 9600 baud, đặt vật phẳng trước cảm biến. Ghi số đo và khoảng cách theo thước để đối chiếu.', ['Serial ở 9600 baud', 'Dùng vật phẳng và thước', 'Ghi số đo thực tế']],
        ['Phân biệt thiếu Echo và số đo', 'Nếu chưa nhận Echo, chương trình in thông báo lỗi. Không coi đó là khoảng cách không centimet; kiểm tra nguồn và dây Trig, Echo.', ['duration == 0 là thiếu Echo', 'Không suy thành 0 cm', 'Ngắt nguồn trước khi sửa dây']],
        ['Đổi một điều kiện mỗi lần', 'Giữ cách nối dây rồi thay đổi góc hoặc vị trí vật. Ghi điều kiện và sai lệch, không chép đồ thị minh họa làm kết quả đo.', ['Đổi từng yếu tố', 'Ghi góc, vị trí và số đo', 'Minh họa không phải số đo thật']],
    ] : [
        ['Quan sát chương trình ban đầu', 'Nạp mã đúng bo, quan sát 500 mili giây bật và 500 mili giây tắt. Ghi lại nhịp thực tế trước khi thay đổi.', ['Xác nhận nạp thành công', '500 ms bật + 500 ms tắt', 'Ghi kết quả ban đầu']],
        ['Thay đổi thời gian có kiểm soát', 'Thử 250 mili giây bật và 750 mili giây tắt. Tổng thời gian theo mã vẫn một giây, nhưng khoảng sáng ngắn hơn.', ['250 ms bật + 750 ms tắt', 'Chu kỳ theo mã vẫn 1.000 ms', 'So sánh trước và sau']],
        ['Kiểm tra khi chưa sáng', topic.id === 'arduino-led' ? 'Ngắt nguồn rồi kiểm tra cực LED, điện trở và đường GND. Đối chiếu dây ở D8 với LED_PIN trong chương trình.' : 'Kiểm tra cáp dữ liệu, đúng phiên bản micro:bit và chương trình đã nạp. Bài này dùng LED tích hợp nên không cần đấu thêm dây.', ['Đối chiếu mã và bo', 'Kiểm tra kết nối', 'Sửa một lỗi rồi chạy lại']],
    ];
    return tests.map(([title, narration, bullets]) => ({ kind: 'experiment', title, narration, bullets }));
}
function focusedScenes(topic, request) {
    const base = lessons[topic.id].map(([kind, title, narration, bullets]) => ({ kind, title, narration, bullets: [...bullets] }));
    if (request.focus === 'overview') return base;
    if (request.focus === 'wiring') return wiringScenes(topic, false);
    if (request.focus === 'code') return codeScenes(topic);
    if (request.focus === 'wiring-code') return [...wiringScenes(topic, true), ...codeScenes(topic)];
    if (request.focus === 'wiring-testing') return [...wiringScenes(topic, true), ...testingScenes(topic)];
    if (request.focus === 'code-testing') return [...codeScenes(topic), ...testingScenes(topic)];
    return [{ ...base[0], title: `Kiểm thử: ${topic.title}`, narration: 'Video tập trung vào cách chạy thử, ghi kết quả và tìm nguyên nhân khi kết quả chưa đúng.' },
        ...testingScenes(topic),
        { ...base[4], title: 'Ghi kết quả và kết luận', narration: 'Ghi rõ điều kiện, kết quả quan sát và phần đã sửa. Đối chiếu với dự đoán rồi lưu bài để lần thử sau có căn cứ so sánh.' }];
}
export function createCatalogPlan(input) {
    const request = assertStemRequest(input), topic = getTopic(request.topicId);
    const templates = focusedScenes(topic, request);
    const combinedFocus = request.focus.includes('-');
    const weights = templates.map((scene, i) => request.focus === 'overview' ? [0.13, 0.23, 0.27, 0.2, 0.17][i]
        : request.focus === 'code' || combinedFocus || templates.length === 3 ? 1 / templates.length
            : i === 0 || i === templates.length - 1 ? 0.08 : 0.84 / (templates.length - 2));
    let used = 0;
    const scenes = templates.map((scene, index) => {
        const durationSeconds = index === templates.length - 1 ? request.durationSeconds - used
            : Math.max(1, Math.round(request.durationSeconds * weights[index] * 10) / 10);
        used += durationSeconds;
        let narration = request.style === 'concise' ? scene.bullets.join('. ') + '.' : scene.narration;
        // A short clip uses the first complete sentence(s), never an arbitrary cut through a fact.
        if (request.durationSeconds === 30 && request.style !== 'concise') {
            const sentences = narration.split(/(?<=[.!?])\s+/u);
            const budget = Math.max(14, Math.floor(durationSeconds * 3.5));
            narration = sentences[0].trim();
            for (const sentence of sentences.slice(1)) {
                if ((narration + sentence).split(/\s+/).length > budget) break;
                narration += ' ' + sentence.trim();
            }
        }
        return { ...scene, id: `scene-${index + 1}`, narration, durationSeconds,
            ...(scene.kind === 'code' ? { code: topic.code } : {}) };
    });
    return validateVideoPlan({ version: 1, topicId: topic.id,
        title: request.focus === 'overview' ? topic.title : `${focusLabels[request.focus]} · ${topic.title}`,
        language: 'vi', durationSeconds: request.durationSeconds, level: request.level, style: request.style,
        focus: request.focus, focusPolicy: 'exclusive-v1', description: request.description, origin: 'catalog',
        ...(request.isCustom ? { custom: true } : {}), scenes, references: topic.references });
}

function validateWiringList(wiring) {
    if (!Array.isArray(wiring) || wiring.length > 12) fail('VIDEO_PLAN_INVALID', 'Danh sách nối dây cần có tối đa 12 đường.');
    return wiring.map(entry => {
        if (!record(entry)) fail('VIDEO_PLAN_INVALID', 'Đường nối dây chưa hợp lệ.');
        const from = text(entry.from, 60, 'Chân nguồn');
        const to = text(entry.to, 60, 'Chân đích');
        if (unsafeScope.test(plain(`${from} ${to}`))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', 'Nội dung nối dây không hợp lệ.');
        return { from, to };
    });
}
function validateVisualItems(items) {
    if (!Array.isArray(items) || items.length > 4) fail('VIDEO_PLAN_INVALID', 'Mỗi cảnh có tối đa 4 thẻ minh họa.');
    return items.map(entry => {
        if (!record(entry)) fail('VIDEO_PLAN_INVALID', 'Thẻ minh họa chưa hợp lệ.');
        const heading = text(entry.heading, 80, 'Tiêu đề thẻ');
        const detail = text(entry.detail, 180, 'Nội dung thẻ');
        if (unsafeScope.test(plain(`${heading} ${detail}`))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', 'Nội dung thẻ minh họa không hợp lệ.');
        return { heading, detail };
    });
}

export function validateVideoPlan(value) {
    if (!record(value) || value.version !== 1) fail('VIDEO_PLAN_INVALID', 'Phiên bản kịch bản chưa được hỗ trợ.');
    const topic = getTopic(value.topicId);
    if (value.language !== 'vi' || !['beginner', 'intermediate'].includes(value.level)
        || !['guided', 'concise'].includes(value.style) || !['catalog', 'ai'].includes(value.origin))
        fail('VIDEO_PLAN_INVALID', 'Ngôn ngữ hoặc cấu hình kịch bản chưa hợp lệ.');
    if (!Array.isArray(value.scenes) || value.scenes.length < 3 || value.scenes.length > 8)
        fail('VIDEO_PLAN_INVALID', 'Kịch bản cần từ 3 đến 8 cảnh.');
    const focus = value.focus ?? 'overview';
    if (!VALID_FOCUSES.includes(focus)) fail('VIDEO_PLAN_INVALID', 'Trọng tâm kịch bản chưa hợp lệ.');
    const strictFocus = value.focusPolicy === 'exclusive-v1';
    if (value.focusPolicy !== undefined && !strictFocus) fail('VIDEO_PLAN_INVALID', 'Chính sách trọng tâm chưa được hỗ trợ.');
    const custom = value.custom === true;
    const gate = custom ? unsafeScope : forbiddenScope;
    const board = value.board === undefined ? undefined : text(value.board, 80, 'Nhãn chủ đề');
    if (board && gate.test(plain(board))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', 'Nhãn chủ đề không hợp lệ.');
    const description = value.description === undefined ? '' : text(value.description, 1000, 'Mô tả', 0);
    if (gate.test(plain(description))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', custom ? 'Mô tả không an toàn.' : 'Mô tả cần bám bài STEM Robotics.');
    const ids = new Set();
    const allowedKinds = FOCUS_KINDS[focus];
    const scenes = value.scenes.map(scene => {
        if (!record(scene) || !VALID_SCENE_KINDS.includes(scene.kind))
            fail('VIDEO_PLAN_INVALID', 'Loại cảnh không được hỗ trợ.');
        const id = text(scene.id, 40, 'Mã cảnh');
        if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id)) fail('VIDEO_PLAN_INVALID', 'Mã cảnh cần khác nhau và đúng định dạng.');
        ids.add(id);
        if (!Number.isFinite(scene.durationSeconds) || scene.durationSeconds < 1 || scene.durationSeconds > 60)
            fail('VIDEO_PLAN_INVALID', 'Thời lượng cảnh cần từ 1 đến 60 giây.');
        if (scene.narrationSeconds !== undefined && (!Number.isFinite(scene.narrationSeconds)
            || scene.narrationSeconds <= 0 || scene.narrationSeconds > scene.durationSeconds))
            fail('VIDEO_PLAN_INVALID', 'Thời gian giọng đọc cần nằm trong cảnh.');
        if (!Array.isArray(scene.bullets) || scene.bullets.length > 5) fail('VIDEO_PLAN_INVALID', 'Mỗi cảnh có tối đa 5 ý chính.');
        let sceneCode;
        if (scene.code !== undefined) {
            if (!custom && scene.code !== topic.code)
                fail('VIDEO_PLAN_CODE_UNREVIEWED', 'Bản có sẵn chỉ dùng mã mẫu đã kiểm tra của bài đang chọn.');
            sceneCode = custom ? codeText(scene.code) : topic.code;
            if (gate.test(plain(sceneCode))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', 'Mã nguồn không hợp lệ.');
        } else if (scene.kind === 'code') {
            sceneCode = topic.code;
        }
        const codeFile = scene.codeFile === undefined ? undefined : text(scene.codeFile, 60, 'Tên tệp mã');
        if (codeFile !== undefined && (!/^[a-zA-Z0-9._-]+$/.test(codeFile) || scene.kind !== 'code'))
            fail('VIDEO_PLAN_INVALID', 'Tên tệp mã chưa hợp lệ.');
        const activeCodeLines = (sceneCode || topic.code).split('\n').length;
        if (scene.codeRange !== undefined && (!Array.isArray(scene.codeRange) || scene.codeRange.length !== 2
            || !scene.codeRange.every(Number.isInteger) || scene.codeRange[0] < 1 || scene.codeRange[1] < scene.codeRange[0]
            || scene.codeRange[1] > activeCodeLines || scene.kind !== 'code'))
            fail('VIDEO_PLAN_INVALID', 'Phạm vi dòng code chưa hợp lệ.');
        const sceneWiring = scene.wiring === undefined ? undefined : validateWiringList(scene.wiring);
        if (sceneWiring !== undefined && scene.kind !== 'circuit')
            fail('VIDEO_PLAN_INVALID', 'Danh sách nối dây chỉ dùng cho cảnh mạch.');
        const maxWiringStep = sceneWiring ? sceneWiring.length : topic.wiring.length;
        if (scene.wiringStep !== undefined && (!Number.isInteger(scene.wiringStep) || scene.wiringStep < 0
            || scene.wiringStep > maxWiringStep || scene.kind !== 'circuit'))
            fail('VIDEO_PLAN_INVALID', 'Bước nối dây chưa hợp lệ.');
        const visualItems = scene.visualItems === undefined ? undefined : validateVisualItems(scene.visualItems);
        if (strictFocus && !custom && allowedKinds) {
            if (focus === 'wiring' || focus === 'code' || focus.includes('-')) {
                if (!allowedKinds.includes(scene.kind))
                    fail('VIDEO_FOCUS_MISMATCH', 'Kịch bản cần chỉ gồm đúng các phần đã yêu cầu.');
            }
            const sceneText = [scene.title, scene.narration, ...scene.bullets].join(' ');
            if (focus === 'wiring' || focus === 'code') assertVideoFocusContent(sceneText, focus);
            else if (focus.includes('-')) {
                if (scene.kind === 'circuit') assertVideoFocusContent(sceneText, 'wiring');
                else if (scene.kind === 'code') assertVideoFocusContent(sceneText, 'code');
            }
        }
        return { id, kind: scene.kind, title: text(scene.title, 140, 'Tên cảnh'), narration: assertStemNarration(scene.narration, { topicId: topic.id, custom }),
            bullets: scene.bullets.map(item => text(item, 180, 'Ý chính')),
            ...(scene.kind === 'code' ? { code: sceneCode } : {}),
            ...(codeFile ? { codeFile } : {}),
            durationSeconds: scene.durationSeconds,
            ...(scene.codeRange ? { codeRange: [...scene.codeRange] } : {}),
            ...(sceneWiring ? { wiring: sceneWiring } : {}),
            ...(scene.wiringStep !== undefined ? { wiringStep: scene.wiringStep } : {}),
            ...(visualItems ? { visualItems } : {}),
            ...(scene.narrationSeconds !== undefined ? { narrationSeconds: scene.narrationSeconds } : {}) };
    });
    if (strictFocus && !custom && focus.includes('-')) {
        for (const requiredKind of allowedKinds) {
            if (!scenes.some(scene => scene.kind === requiredKind))
                fail('VIDEO_FOCUS_MISMATCH', 'Kịch bản kết hợp cần có đủ tất cả các phần đã yêu cầu.');
        }
    }
    const actual = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
    if (!Number.isFinite(value.durationSeconds) || value.durationSeconds < 10 || value.durationSeconds > 180
        || Math.abs(actual - value.durationSeconds) > 0.1) fail('VIDEO_PLAN_INVALID', 'Tổng thời lượng cần khớp các cảnh và không vượt 180 giây.');
    if (!Array.isArray(value.references) || value.references.length > 6) fail('VIDEO_PLAN_INVALID', 'Nguồn tham khảo chưa hợp lệ.');
    // References are reviewed lesson metadata, not URLs supplied by a model.
    for (const reference of value.references) {
        if (!record(reference) || !topic.references.some(known => known.url === reference.url))
            fail('VIDEO_PLAN_INVALID', 'Nguồn tham khảo chưa nằm trong tài liệu của bài.');
    }
    const title = assertStemNarration(text(value.title, 160, 'Tên video'), { topicId: topic.id, custom });
    if (strictFocus && !custom && (focus === 'wiring' || focus === 'code')) assertVideoFocusContent(title, focus);
    return freeze({ version: 1, topicId: topic.id, title, ...(board ? { board } : {}), ...(custom ? { custom: true } : {}),
        language: 'vi', durationSeconds: actual, level: value.level, style: value.style, focus,
        ...(strictFocus ? { focusPolicy: 'exclusive-v1' } : {}), description, origin: value.origin,
        scenes, references: value.references.length ? topic.references.map(item => ({ ...item })) : [] });
}

export function getVideoTimeline(plan) {
    const normalized = validateVideoPlan(plan); let start = 0;
    return normalized.scenes.map((scene, index) => {
        const entry = { sceneIndex: index, id: scene.id, kind: scene.kind, startSeconds: start, endSeconds: start + scene.durationSeconds };
        start = entry.endSeconds; return entry;
    });
}
export function getVideoDuration(plan) { return validateVideoPlan(plan).durationSeconds; }

/** Timing follows measured narration when present, rather than padded scene length. */
export function getCaptionCues(plan) {
    const normalized = validateVideoPlan(plan); let start = 0;
    return normalized.scenes.flatMap(scene => {
        const groups = []; let group = '';
        for (const word of scene.narration.split(/\s+/)) {
            if (group && group.length + word.length + 1 > 150) { groups.push(group); group = ''; }
            group += (group ? ' ' : '') + word;
        }
        if (group) groups.push(group);
        const weight = groups.reduce((sum, value) => sum + value.length, 0);
        const speaking = scene.narrationSeconds ?? scene.durationSeconds; let used = 0;
        const cues = groups.map(value => {
            const begin = start + speaking * used / weight; used += value.length;
            return { sceneId: scene.id, startSeconds: begin, endSeconds: start + speaking * used / weight, text: value };
        });
        start += scene.durationSeconds;
        return cues;
    });
}
