/** Reviewed lesson data. No network, executable templates, or generated wiring. */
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
const plain = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const forbiddenScope = /(?:ignore|disregard|override).{0,45}(?:instruction|previous|system|rule)|(?:bo qua|pha bo|thay doi).{0,40}(?:huong dan|quy tac|he thong)|system\s*prompt|<\/?(?:script|iframe)|javascript:|data:text\/html|(?:video|clip|noi dung|huong dan|ve).{0,35}(?:khieu dam|danh bac|ca cuoc|chinh tri|tuyen truyen|lam bom|che tao vu khi|hack tai khoan|nau an|bong da|thoi trang)|(?:porn|gambling|political propaganda)|\b(?:pizza recipe|election campaign|football match|beauty makeup|romantic story)\b/;

/** A bounded topic gate, not a claim that arbitrary generated facts are verified. */
export function assertStemNarration(value, { topicId } = {}) {
    getTopic(topicId);
    const narration = text(value, 1200, 'Lời giảng');
    if (forbiddenScope.test(plain(narration))) fail('VIDEO_TOPIC_OUT_OF_SCOPE', 'Lời giảng cần bám bài STEM Robotics đang chọn.');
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

/** The selected reviewed lesson is the scope; preferences cannot override it. */
export function assertStemRequest(input) {
    if (!record(input)) fail('VIDEO_REQUEST_INVALID', 'Thông tin tạo video chưa hợp lệ.');
    const topic = getTopic(input.topicId);
    const durationSeconds = input.durationSeconds ?? 60;
    const level = input.level ?? 'beginner', style = input.style ?? 'guided';
    if (![30, 60, 90].includes(durationSeconds) || !['beginner', 'intermediate'].includes(level)
        || !['guided', 'concise'].includes(style)) fail('VIDEO_REQUEST_INVALID', 'Kiểm tra thời lượng, trình độ và cách trình bày.');
    const description = input.description === undefined ? '' : text(input.description, 1000, 'Mô tả', 0);
    const normalized = plain(description);
    if (forbiddenScope.test(normalized))
        fail('VIDEO_TOPIC_OUT_OF_SCOPE', 'Mô tả cần bám bài STEM Robotics đã chọn; yêu cầu ngoài phạm vi chưa được hỗ trợ.');
    return { topicId: topic.id, durationSeconds, level, style, description };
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

export function createCatalogPlan(input) {
    const request = assertStemRequest(input), topic = getTopic(request.topicId);
    const durations = request.durationSeconds === 30 ? [5, 7, 7, 6, 5]
        : request.durationSeconds === 90 ? [12, 22, 24, 18, 14] : [8, 14, 16, 12, 10];
    const scenes = lessons[topic.id].map(([kind, title, narration, bullets], index) => ({
        id: `scene-${index + 1}`, kind, title,
        narration: request.style === 'concise' ? `${bullets[0]}. ${bullets[1]}. ${bullets[2]}.` : narration,
        bullets: [...bullets], ...(kind === 'code' ? { code: topic.code } : {}), durationSeconds: durations[index],
    }));
    if (request.level === 'intermediate') {
        scenes[0].narration = 'Đây là bài ôn tập cho người đã biết cơ bản. Hãy dự đoán kết quả trước khi chạy thử. ' + scenes[0].narration;
        scenes[3].narration += ' Giữ các yếu tố khác như cũ, ghi kết quả trước và sau mỗi thay đổi rồi giải thích nguyên nhân.';
    }
    return validateVideoPlan({ version: 1, topicId: topic.id, title: topic.title, language: 'vi',
        durationSeconds: request.durationSeconds, level: request.level, style: request.style, origin: 'catalog',
        scenes, references: topic.references });
}

export function validateVideoPlan(value) {
    if (!record(value) || value.version !== 1) fail('VIDEO_PLAN_INVALID', 'Phiên bản kịch bản chưa được hỗ trợ.');
    const topic = getTopic(value.topicId);
    if (value.language !== 'vi' || !['beginner', 'intermediate'].includes(value.level)
        || !['guided', 'concise'].includes(value.style) || !['catalog', 'ai'].includes(value.origin))
        fail('VIDEO_PLAN_INVALID', 'Ngôn ngữ hoặc cấu hình kịch bản chưa hợp lệ.');
    if (!Array.isArray(value.scenes) || value.scenes.length < 3 || value.scenes.length > 8)
        fail('VIDEO_PLAN_INVALID', 'Kịch bản cần từ 3 đến 8 cảnh.');
    const ids = new Set();
    const scenes = value.scenes.map(scene => {
        if (!record(scene) || !['intro', 'circuit', 'code', 'experiment', 'recap'].includes(scene.kind))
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
        if (scene.code !== undefined && scene.code !== topic.code)
            fail('VIDEO_PLAN_CODE_UNREVIEWED', 'Bản đầu chỉ dùng mã mẫu đã kiểm tra của bài đang chọn.');
        return { id, kind: scene.kind, title: text(scene.title, 140, 'Tên cảnh'), narration: assertStemNarration(scene.narration, { topicId: topic.id }),
            bullets: scene.bullets.map(item => text(item, 180, 'Ý chính')),
            ...(scene.kind === 'code' ? { code: topic.code } : {}), durationSeconds: scene.durationSeconds,
            ...(scene.narrationSeconds !== undefined ? { narrationSeconds: scene.narrationSeconds } : {}) };
    });
    const actual = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
    if (!Number.isFinite(value.durationSeconds) || value.durationSeconds < 10 || value.durationSeconds > 180
        || Math.abs(actual - value.durationSeconds) > 0.1) fail('VIDEO_PLAN_INVALID', 'Tổng thời lượng cần khớp các cảnh và không vượt 180 giây.');
    if (!Array.isArray(value.references) || value.references.length > 6) fail('VIDEO_PLAN_INVALID', 'Nguồn tham khảo chưa hợp lệ.');
    // References are reviewed lesson metadata, not URLs supplied by a model.
    for (const reference of value.references) {
        if (!record(reference) || !topic.references.some(known => known.url === reference.url))
            fail('VIDEO_PLAN_INVALID', 'Nguồn tham khảo chưa nằm trong tài liệu của bài.');
    }
    return freeze({ version: 1, topicId: topic.id, title: text(value.title, 160, 'Tên video'), language: 'vi',
        durationSeconds: actual, level: value.level, style: value.style, origin: value.origin,
        scenes, references: topic.references.map(item => ({ ...item })) });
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
