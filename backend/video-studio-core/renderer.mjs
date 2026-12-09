import { getTopic, validateVideoPlan, getCaptionCues } from './catalog.mjs?v=studio-v8';

const C = { background: '#071523', panel: '#102639', raised: '#18384c', line: '#2a4d61',
    white: '#f1f7fa', muted: '#abc3cf', teal: '#56dfca', blue: '#6fbaff', yellow: '#ffd77e', red: '#ff8292',
    purple: '#c084fc', orange: '#fb923c' };
const WIRE_COLORS = [C.red, C.yellow, C.teal, C.blue, C.orange, C.purple];
const FONT = '"DejaVu Sans", Arial, sans-serif';
function box(ctx, x, y, width, height, fill, radius = 14, stroke) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r); ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height); ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r); ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
function label(ctx, value, x, y, size = 20, color = C.white, weight = '400') {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.fillText(value, x, y);
}
function fitText(ctx, value, maxWidth, size = 15, weight = '600') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    let s = String(value);
    if (ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
    return s + '…';
}
function lines(ctx, value, maximum) {
    const words = String(value).split(/\s+/); const result = []; let current = '';
    for (const word of words) {
        const candidate = current ? current + ' ' + word : word;
        if (ctx.measureText(candidate).width <= maximum || !current) current = candidate;
        else { result.push(current); current = word; }
    }
    if (current) result.push(current);
    return result;
}
function wrap(ctx, value, x, y, maximum, { size = 20, gap = 29, color = C.white, weight = '400', count = 8 } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color;
    const content = lines(ctx, value, maximum);
    if (content.length > count) {
        let tail = content[count - 1];
        while (tail && ctx.measureText(tail + '…').width > maximum) tail = tail.slice(0, -1);
        content[count - 1] = tail + '…';
    }
    content.slice(0, count).forEach((line, index) => ctx.fillText(line, x, y + index * gap));
    return Math.min(content.length, count) * gap;
}
function wire(ctx, points, color, width = 4) {
    ctx.beginPath(); ctx.moveTo(...points[0]); points.slice(1).forEach(point => ctx.lineTo(...point));
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke();
    for (const [x, y] of [points[0], points[points.length - 1]]) {
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    }
}
function uno(ctx, x, y, width = 260, height = 195, pins = ['D8', 'GND']) {
    box(ctx, x, y, width, height, '#176b75', 16, '#64c7c6');
    box(ctx, x - 12, y + 43, 42, 56, '#a8b8c2', 3);
    box(ctx, x + 55, y + 63, 102, 64, '#0b1923', 5);
    label(ctx, 'UNO', x + 53, y + 39, 29, C.white, '700');
    label(ctx, 'ATmega328P', x + 51, y + 155, 15, '#d5eeee');
    const anchors = {};
    pins.forEach((pin, index) => {
        const py = y + 40 + index * 40;
        box(ctx, x + width - 17, py - 9, 17, 18, '#06101b', 2);
        label(ctx, pin, x + width - 65, py + 6, 16, C.white, '700');
        anchors[pin] = [x + width, py];
    });
    return anchors;
}
function drawLed(ctx, time, step) {
    const p = uno(ctx, 98, 239, 250, 180);
    if (step === undefined || step >= 1) wire(ctx, [p.D8, [403, 279]], C.yellow, step === 1 ? 6 : 4);
    const resistor = [[403,279],[414,268],[425,290],[436,268],[447,290],[458,268],[469,290],[480,279]];
    wire(ctx, resistor, C.yellow, 3);
    if (step === undefined || step >= 2) wire(ctx, [[480,279],[579,279]], C.yellow, step === 2 ? 6 : 4);
    const on = step === undefined && time % 1 < .5;
    ctx.beginPath(); ctx.arc(603, 279, 25, 0, Math.PI * 2); ctx.fillStyle = on ? '#ff6d73' : '#693f4d'; ctx.fill();
    ctx.strokeStyle = on ? '#ffc2c4' : '#a1838c'; ctx.lineWidth = 3; ctx.stroke();
    if (on) {
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            wire(ctx, [[603 + Math.cos(a)*34,279 + Math.sin(a)*34],[603 + Math.cos(a)*47,279 + Math.sin(a)*47]], C.red, 2);
        }
    }
    if (step === undefined || step >= 3) wire(ctx, [[603,304],[603,407],[370,407],[370,319],p.GND], C.blue, step === 3 ? 6 : 4);
    label(ctx, '220 Ω', 419, 246, 21, C.yellow, '700');
    label(ctx, 'Anốt (+)', 524, 342, 17, C.muted);
    label(ctx, 'Catốt (−)', 617, 342, 17, C.muted);
    label(ctx, 'D8 → điện trở → LED → GND', 114, 473, 24, C.white, '700');
    label(ctx, 'Sơ đồ minh họa · ngắt nguồn khi đổi dây', 114, 508, 17, C.muted);
}
function drawDistance(ctx, time, step) {
    const p = uno(ctx, 88, 229, 250, 225, ['D9', 'D10', '5V', 'GND']);
    const sx = 478, sy = 234;
    if (step === undefined || step >= 1) wire(ctx, [p['5V'],[396,349],[491,349],[491,347]], C.red, step === 1 ? 6 : 4);
    if (step === undefined || step >= 2) wire(ctx, [p.D9,[380,269],[380,381],[551,381],[551,347]], C.yellow, step === 2 ? 6 : 4);
    if (step === undefined || step >= 3) wire(ctx, [p.D10,[363,309],[363,411],[611,411],[611,347]], C.teal, step === 3 ? 6 : 4);
    if (step === undefined || step >= 4) wire(ctx, [p.GND,[338,440],[671,440],[671,347]], C.blue, step === 4 ? 6 : 4);
    box(ctx, sx, sy, 240, 113, '#315b7b', 10, '#8cb9d4');
    for (const x of [sx + 57, sx + 180]) {
        ctx.beginPath(); ctx.arc(x, sy + 50, 29, 0, Math.PI * 2); ctx.fillStyle = '#bfd0d9'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, sy + 50, 21, 0, Math.PI * 2); ctx.fillStyle = '#172b40'; ctx.fill();
    }
    ['VCC','TRIG','ECHO','GND'].forEach((name, i) => label(ctx, name, sx + 2 + i * 60, sy + 101, 13, C.white, '700'));
    label(ctx, 'HC-SR04', sx + 71, sy - 17, 24, C.white, '700');
    const wave = (time % 2) / 2;
    for (let i = 0; step === undefined && i < 3; i++) {
        const r = 20 + ((wave + i / 3) % 1) * 70;
        ctx.beginPath(); ctx.arc(sx + 119, sy - 10, r, -2.3, -.84);
        ctx.strokeStyle = `rgba(86,223,202,${.7 - r / 145})`; ctx.lineWidth = 3; ctx.stroke();
    }
    label(ctx, 'Uno: 5V · Trig D9 · Echo D10', 103, 493, 23, C.white, '700');
    label(ctx, 'Màu dây dùng để phân biệt đường nối', 103, 524, 16, C.muted);
}
function drawMicrobit(ctx, time, assembling = false) {
    const x = 247, y = 210, w = 320, h = 270;
    box(ctx, x, y, w, h, '#172c42', 24, '#83a8c0');
    box(ctx, x + 140, y - 12, 48, 30, '#b5c4ce', 4);
    const heart = ['01010','11111','11111','01110','00100'];
    for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) {
        const lit = !assembling && heart[row][col] === '1' && time % 1 < .5;
        box(ctx, x + 99 + col * 29, y + 52 + row * 29, 15, 15, lit ? '#ff727e' : '#29445b', 3);
    }
    for (const [bx, name] of [[x + 37,'A'],[x + 270,'B']]) {
        box(ctx, bx - 15, y + 117, 31, 31, '#acb8c5', 5); label(ctx, name, bx - 7, y + 140, 17, C.background, '700');
    }
    for (let i = 0; i < 5; i++) {
        box(ctx, x + 18 + i * 61, y + 231, 43, 39, '#d2b770', 5);
        ctx.beginPath(); ctx.arc(x + 39 + i * 61, y + 249, 8, 0, Math.PI * 2); ctx.fillStyle = C.background; ctx.fill();
    }
    label(ctx, 'Màn hình 5 × 5 đã nối sẵn trên bo', 157, 520, 23, C.white, '700');
}
function drawStorySlide(ctx, plan, scene, progress) {
    const items = Array.isArray(scene.visualItems) && scene.visualItems.length
        ? scene.visualItems
        : scene.bullets.map((bullet, i) => ({ heading: `Ý chính ${i + 1}`, detail: bullet }));
    const shown = items.slice(0, 4);
    const activeIndex = Math.min(shown.length - 1, Math.floor(progress * shown.length));
    label(ctx, fitText(ctx, (plan.board || 'MINH HỌA NỘI DUNG').toUpperCase(), 700, 15, '700'), 72, 206, 15, C.teal, '700');
    if (shown.length <= 2) {
        const cardW = 706, cardH = shown.length === 1 ? 260 : 142;
        shown.forEach((item, index) => {
            const cy = 228 + index * (cardH + 18);
            const active = index === activeIndex;
            const accent = WIRE_COLORS[index % WIRE_COLORS.length];
            box(ctx, 72, cy, cardW, cardH, active ? '#153449' : '#0d2031', 14, active ? accent : C.line);
            box(ctx, 88, cy + 18, 6, cardH - 36, accent, 3);
            label(ctx, fitText(ctx, item.heading, cardW - 56, 20, '700'), 110, cy + 44, 20, active ? accent : C.white, '700');
            wrap(ctx, item.detail, 110, cy + 78, cardW - 56, { size: 17, gap: 25, color: C.muted, count: shown.length === 1 ? 6 : 3 });
        });
    } else {
        const cardW = 344, cardH = 148;
        shown.forEach((item, index) => {
            const col = index % 2, row = Math.floor(index / 2);
            const cx = 72 + col * (cardW + 18), cy = 228 + row * (cardH + 18);
            const active = index === activeIndex;
            const accent = WIRE_COLORS[index % WIRE_COLORS.length];
            box(ctx, cx, cy, cardW, cardH, active ? '#153449' : '#0d2031', 14, active ? accent : C.line);
            box(ctx, cx + 14, cy + 16, 28, 28, '#1f4558', 8);
            label(ctx, String(index + 1), cx + 23, cy + 36, 15, accent, '700');
            label(ctx, fitText(ctx, item.heading, cardW - 68, 17, '700'), cx + 52, cy + 36, 17, C.white, '700');
            wrap(ctx, item.detail, cx + 18, cy + 68, cardW - 34, { size: 15, gap: 22, color: C.muted, count: 3 });
        });
    }
    label(ctx, fitText(ctx, plan.title, 706, 14, '400'), 72, 550, 14, C.muted);
}
function plainVisual(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}
function pulseAlong(ctx, points, color, time, speed = 0.65) {
    if (points.length < 2) return;
    let total = 0;
    const segs = [];
    for (let i = 0; i < points.length - 1; i++) {
        const dx = points[i + 1][0] - points[i][0], dy = points[i + 1][1] - points[i][1];
        const len = Math.hypot(dx, dy);
        segs.push({ a: points[i], b: points[i + 1], len });
        total += len;
    }
    if (total <= 0) return;
    let d = ((time * speed) % 1) * total;
    for (const seg of segs) {
        if (d <= seg.len || seg === segs[segs.length - 1]) {
            const t = seg.len ? d / seg.len : 0;
            const px = seg.a[0] + (seg.b[0] - seg.a[0]) * t;
            const py = seg.a[1] + (seg.b[1] - seg.a[1]) * t;
            ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fillStyle = C.white; ctx.fill();
            ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
            return;
        }
        d -= seg.len;
    }
}
function drawWheel(ctx, cx, cy, r, angle) {
    ctx.save();
    ctx.translate(cx, cy);
    // Tire tread
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = '#1b2733'; ctx.fill();
    ctx.strokeStyle = '#607d94'; ctx.lineWidth = 4; ctx.stroke();
    // Rim
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.fillStyle = '#f2c14e'; ctx.fill();
    // Rotating spokes
    ctx.rotate(angle);
    ctx.strokeStyle = '#1b2733'; ctx.lineWidth = 3.5;
    for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2); ctx.fillStyle = '#d9e6ef'; ctx.fill();
    ctx.restore();
}
function drawMotorRobot2WD(ctx, plan, scene, time, text) {
    const step = scene.wiringStep;
    const running = step === undefined || step >= 3;
    const angle = running ? time * 4.2 : 0;
    const hasUltra = /hc[\s-]*sr|sieu am|tranh vat can|khoang cach/.test(text);
    const hasLine = /do line|hong ngoai|line/.test(text);
    label(ctx, 'MÔ HÌNH 2D: MẠCH ĐIỀU KHIỂN 2 ĐỘNG CƠ / XE ROBOT 2 BÁNH', 74, 204, 15, C.teal, '700');

    // 1. Arduino Uno (left)
    const p = uno(ctx, 76, 240, 200, 215, ['D5', 'D6', 'D9', 'D10', 'GND']);
    // 2. L298N Motor Driver (center)
    const lx = 332, ly = 250, lw = 172, lh = 192;
    box(ctx, lx, ly, lw, lh, '#9b2434', 12, '#f28b97');
    // Black aluminum heatsink fins on L298N
    box(ctx, lx + 46, ly + 22, 80, 52, '#141e27', 4, '#5a6e7d');
    for (let i = 0; i < 5; i++) box(ctx, lx + 54 + i * 14, ly + 26, 6, 44, '#2c3d4d', 2);
    label(ctx, 'L298N', lx + 52, ly + 98, 20, C.white, '700');
    label(ctx, 'Mạch cầu H', lx + 44, ly + 118, 13, '#ffd5da');
    // Screw terminals OUT1-2 (top-right) & OUT3-4 (bottom-right)
    box(ctx, lx + lw - 24, ly + 26, 24, 40, '#2a6cb0', 4, '#94c7ff');
    box(ctx, lx + lw - 24, ly + 124, 24, 40, '#2a6cb0', 4, '#94c7ff');
    label(ctx, 'OUT1-2', lx + lw - 80, ly + 52, 12, C.white, '700');
    label(ctx, 'OUT3-4', lx + lw - 80, ly + 148, 12, C.white, '700');
    // Input header IN1..IN4 (left of L298N)
    const inLabels = ['IN1', 'IN2', 'IN3', 'IN4'];
    inLabels.forEach((name, i) => {
        const py = ly + 36 + i * 32;
        box(ctx, lx, py - 8, 14, 16, '#141e27', 2);
        label(ctx, name, lx + 18, py + 5, 12, C.white, '700');
    });
    // Power block at bottom of L298N
    box(ctx, lx + 42, ly + lh - 22, 88, 22, '#2a6cb0', 4, '#94c7ff');
    label(ctx, '12V · GND · 5V', lx + 47, ly + lh - 6, 11, C.white, '700');

    // Wires Arduino -> L298N
    const ctrlWires = [
        [p.D5, [306, p.D5[1]], [306, ly + 36], [lx, ly + 36], C.yellow],
        [p.D6, [298, p.D6[1]], [298, ly + 68], [lx, ly + 68], C.teal],
        [p.D9, [290, p.D9[1]], [290, ly + 100], [lx, ly + 100], C.orange],
        [p.D10, [282, p.D10[1]], [282, ly + 132], [lx, ly + 132], C.purple],
    ];
    ctrlWires.forEach((w, idx) => {
        const pts = w.slice(0, 4), col = w[4];
        const active = step === undefined || step >= 1;
        wire(ctx, pts, active ? col : '#2c4d63', active ? 3.5 : 2);
        if (active && running) pulseAlong(ctx, pts, col, time + idx * 0.22, 0.75);
    });
    // Shared GND wire
    const gndPts = [p.GND, [294, p.GND[1]], [294, ly + lh + 20], [lx + 86, ly + lh + 20], [lx + 86, ly + lh]];
    wire(ctx, gndPts, C.blue, 3.5);

    // 3. Two DC Gear Motors + Animated Wheels (right)
    const motors = [
        { y: 244, label: 'Động cơ trái', outY: ly + 46, colA: C.red, colB: C.blue },
        { y: 368, label: 'Động cơ phải', outY: ly + 144, colA: C.orange, colB: C.teal },
    ];
    motors.forEach((m, idx) => {
        // Yellow gearbox + silver motor cylinder
        box(ctx, 566, m.y + 12, 64, 42, '#eab308', 6, '#fef08a');
        box(ctx, 628, m.y + 17, 30, 32, '#9eb4c4', 4, '#d9e6ef');
        label(ctx, 'DC', 586, m.y + 39, 15, '#10202e', '700');
        // Axle shaft
        box(ctx, 658, m.y + 29, 18, 8, '#d9e6ef', 2);
        // Animated spinning wheel
        drawWheel(ctx, 712, m.y + 33, 36, idx === 0 ? angle : -angle);
        label(ctx, m.label, 566, m.y + 4, 14, C.white, '700');
        // Motor wires from L298N OUT
        const w1 = [[lx + lw, m.outY - 8], [536, m.outY - 8], [536, m.y + 24], [566, m.y + 24]];
        const w2 = [[lx + lw, m.outY + 8], [546, m.outY + 8], [546, m.y + 42], [566, m.y + 42]];
        const active = step === undefined || step >= 2;
        wire(ctx, w1, active ? m.colA : '#2c4d63', active ? 3.5 : 2);
        wire(ctx, w2, active ? m.colB : '#2c4d63', active ? 3.5 : 2);
        if (active && running) pulseAlong(ctx, w1, m.colA, time + idx * 0.4, 0.9);
    });

    // 4. Battery Pack (7.4V / 9V) bottom-center
    box(ctx, 356, 480, 146, 44, '#1b384d', 8, '#64c7c6');
    box(ctx, 364, 488, 22, 28, '#e04f5f', 4);
    label(ctx, '+', 370, 508, 17, C.white, '700');
    label(ctx, 'Pin 7.4V–9V', 394, 507, 15, C.white, '700');
    wire(ctx, [[375, 480], [375, ly + lh]], C.red, 3.5);
    wire(ctx, [[418, 480], [418, ly + lh]], C.blue, 3.5);

    // Optional sensor badge if obstacle-avoidance or line-follower
    if (hasUltra) {
        box(ctx, 566, 476, 178, 48, '#285272', 8, '#8cb9d4');
        ctx.beginPath(); ctx.arc(598, 500, 14, 0, Math.PI * 2); ctx.fillStyle = '#bfd0d9'; ctx.fill();
        ctx.beginPath(); ctx.arc(598, 500, 9, 0, Math.PI * 2); ctx.fillStyle = '#172b40'; ctx.fill();
        ctx.beginPath(); ctx.arc(642, 500, 14, 0, Math.PI * 2); ctx.fillStyle = '#bfd0d9'; ctx.fill();
        ctx.beginPath(); ctx.arc(642, 500, 9, 0, Math.PI * 2); ctx.fillStyle = '#172b40'; ctx.fill();
        label(ctx, 'HC-SR04', 666, 505, 14, C.teal, '700');
    } else if (hasLine) {
        box(ctx, 566, 476, 178, 48, '#1b2c3d', 8, '#ff8292');
        for (let i = 0; i < 3; i++) {
            ctx.beginPath(); ctx.arc(594 + i * 26, 500, 7, 0, Math.PI * 2);
            ctx.fillStyle = (Math.floor(time * 3) % 3 === i) ? '#ff5c6c' : '#5e2c36'; ctx.fill();
        }
        label(ctx, 'Cảm biến IR', 664, 505, 13, C.white, '700');
    }
    label(ctx, 'Lưu ý: Nối chung GND giữa Arduino, L298N và nguồn pin · Không cấp nguồn motor qua cổng 5V Arduino', 74, 550, 14, C.muted);
}
function drawServoModel(ctx, plan, scene, time) {
    label(ctx, 'MÔ HÌNH 2D: ĐIỀU KHIỂN ĐỘNG CƠ SERVO (GÓC QUAY 0° – 180°)', 74, 204, 15, C.teal, '700');
    const p = uno(ctx, 84, 240, 230, 205, ['5V', 'D9', 'GND']);
    const sx = 478, sy = 252;
    // Servo body
    box(ctx, sx, sy + 28, 168, 126, '#1f64a8', 12, '#7ec3ff');
    box(ctx, sx - 18, sy + 52, 204, 18, '#174f87', 4, '#7ec3ff'); // mounting ears
    label(ctx, 'SERVO SG90', sx + 30, sy + 114, 18, C.white, '700');
    // Rotating horn
    const deg = Math.round(90 + Math.sin(time * 2.1) * 75);
    const rad = ((deg - 90) * Math.PI) / 180;
    const gx = sx + 84, gy = sy + 28;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fillStyle = '#0e365e'; ctx.fill();
    ctx.rotate(rad);
    box(ctx, -10, -76, 20, 84, '#f1f7fa', 10, '#64c7c6');
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fillStyle = '#174f87'; ctx.fill();
    ctx.restore();
    // Angle gauge readout
    box(ctx, sx + 186, sy + 52, 92, 54, '#0f2739', 10, C.teal);
    label(ctx, `${deg}°`, sx + 206, sy + 88, 24, C.teal, '700');
    // 3-wire ribbon
    const w5v = [p['5V'], [392, p['5V'][1]], [392, sy + 84], [sx, sy + 84]];
    const wPwm = [p.D9, [372, p.D9[1]], [372, sy + 106], [sx, sy + 106]];
    const wGnd = [p.GND, [352, p.GND[1]], [352, sy + 128], [sx, sy + 128]];
    wire(ctx, w5v, C.red, 4);
    wire(ctx, wPwm, C.orange, 4);
    wire(ctx, wGnd, C.blue, 4);
    pulseAlong(ctx, wPwm, C.orange, time, 0.8);
    label(ctx, 'Đỏ: 5V · Cam/Vàng: Tín hiệu PWM (D9) · Nâu/Đen: GND', 84, 520, 17, C.white, '700');
    label(ctx, 'Dùng thư viện Servo.h để xoay chính xác góc 0°–180°', 84, 548, 15, C.muted);
}
function drawMultiLedModel(ctx, plan, scene, time, text) {
    const isTraffic = /giao thong|3\s*(?:bong\s*)?led|ba\s*led|rgb/.test(text);
    const count = isTraffic ? 3 : 2;
    const pins = count === 3 ? ['D8', 'D9', 'D10', 'GND'] : ['D8', 'D9', 'GND'];
    label(ctx, isTraffic ? 'MÔ HÌNH 2D: MẠCH ĐÈN GIAO THÔNG / 3 LED' : 'MÔ HÌNH 2D: MẠCH ĐIỀU KHIỂN NHIỀU LED', 74, 204, 15, C.teal, '700');
    const p = uno(ctx, 84, 232, 226, 215, pins);
    // Breadboard
    box(ctx, 412, 224, 344, 244, '#132f45', 14, '#568099');
    label(ctx, 'BREADBOARD + ĐIỆN TRỞ 220Ω', 432, 250, 13, C.muted, '700');
    const leds = count === 3
        ? [{ pin: 'D8', col: '#ff5c6c', name: 'LED Đỏ' }, { pin: 'D9', col: '#ffd75e', name: 'LED Vàng' }, { pin: 'D10', col: '#4ade80', name: 'LED Xanh' }]
        : [{ pin: 'D8', col: '#ff5c6c', name: 'LED 1 (Đỏ)' }, { pin: 'D9', col: '#4ade80', name: 'LED 2 (Xanh)' }];
    const activeLed = Math.floor(time * 1.4) % leds.length;
    leds.forEach((led, idx) => {
        const y = count === 3 ? 286 + idx * 62 : 306 + idx * 84;
        const on = idx === activeLed;
        const start = p[led.pin];
        wire(ctx, [start, [354 + idx * 14, start[1]], [354 + idx * 14, y], [446, y]], led.col, 3.5);
        // Zigzag resistor
        wire(ctx, [[446, y], [456, y - 8], [466, y + 8], [476, y - 8], [486, y + 8], [496, y]], C.yellow, 2.5);
        wire(ctx, [[496, y], [552, y]], led.col, 3);
        // LED dome with glow
        if (on) {
            ctx.beginPath(); ctx.arc(576, y, 30, 0, Math.PI * 2); ctx.fillStyle = `${led.col}33`; ctx.fill();
        }
        ctx.beginPath(); ctx.arc(576, y, 18, 0, Math.PI * 2); ctx.fillStyle = on ? led.col : '#2a3d4d'; ctx.fill();
        ctx.strokeStyle = on ? C.white : '#6e8799'; ctx.lineWidth = 2.5; ctx.stroke();
        label(ctx, led.name, 614, y + 6, 15, on ? C.white : C.muted, '700');
        // Return to GND rail
        wire(ctx, [[576, y + 18], [576, y + 26], [728, y + 26]], C.blue, 2.5);
    });
    wire(ctx, [[728, 312], [728, 456], [344, 456], [344, p.GND[1]], p.GND], C.blue, 3.5);
    label(ctx, 'Mỗi LED nối nối tiếp 1 điện trở 220Ω để tránh cháy đèn · Chung cực âm về GND', 84, 524, 15, C.muted);
}
function drawSensorSmartModel(ctx, plan, scene, time, text) {
    label(ctx, 'MÔ HÌNH 2D: CẢM BIẾN & THIẾT BỊ HIỂN THỊ / CẢNH BÁO', 74, 204, 15, C.teal, '700');
    const modules = [];
    if (/hc[\s-]*sr|sieu am|khoang cach/.test(text)) modules.push('hcsr04');
    if (/dht|nhiet do|do am/.test(text)) modules.push('dht11');
    if (/lcd|oled|man hinh|i2c/.test(text)) modules.push('screen');
    if (/coi|buzzer|loa|canh bao/.test(text)) modules.push('buzzer');
    if (/relay|ro le|bom|quat/.test(text)) modules.push('relay');
    if (/led|den/.test(text)) modules.push('led');
    if (!modules.length) modules.push('dht11', 'screen');
    const shown = modules.slice(0, 3);
    const pins = ['5V', ...['D2', 'D8', 'D9'].slice(0, shown.length), 'GND'];
    const p = uno(ctx, 80, 232, 215, 224, pins);
    const slotH = Math.floor(264 / shown.length);
    shown.forEach((mod, idx) => {
        const mx = 456, my = 224 + idx * slotH, mw = 306, mh = Math.min(112, slotH - 14);
        const midY = my + Math.floor(mh / 2);
        const wireCol = WIRE_COLORS[idx % WIRE_COLORS.length];
        const fromPin = p[pins[idx + 1]] || p.D8;
        const pts = [fromPin, [368 + idx * 18, fromPin[1]], [368 + idx * 18, midY], [mx, midY]];
        wire(ctx, pts, wireCol, 3.5);
        pulseAlong(ctx, pts, wireCol, time + idx * 0.3, 0.75);
        if (mod === 'hcsr04') {
            box(ctx, mx, my, mw, mh, '#285272', 12, '#8cb9d4');
            ctx.beginPath(); ctx.arc(mx + 48, midY, 20, 0, Math.PI * 2); ctx.fillStyle = '#bfd0d9'; ctx.fill();
            ctx.beginPath(); ctx.arc(mx + 48, midY, 13, 0, Math.PI * 2); ctx.fillStyle = '#172b40'; ctx.fill();
            ctx.beginPath(); ctx.arc(mx + 106, midY, 20, 0, Math.PI * 2); ctx.fillStyle = '#bfd0d9'; ctx.fill();
            ctx.beginPath(); ctx.arc(mx + 106, midY, 13, 0, Math.PI * 2); ctx.fillStyle = '#172b40'; ctx.fill();
            label(ctx, 'HC-SR04', mx + 144, midY - 4, 17, C.white, '700');
            label(ctx, 'Đo khoảng cách', mx + 144, midY + 18, 13, C.teal);
        } else if (mod === 'dht11') {
            box(ctx, mx, my, mw, mh, '#143850', 12, '#6fbaff');
            box(ctx, mx + 16, my + 14, 58, mh - 28, '#2890d8', 6, '#a9dcff');
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) box(ctx, mx + 24 + c * 15, my + 22 + r * 14, 9, 8, '#0c2c47', 2);
            label(ctx, 'DHT11 / DHT22', mx + 92, midY - 4, 17, C.white, '700');
            label(ctx, '28.5°C · 65% RH', mx + 92, midY + 18, 14, C.teal, '700');
        } else if (mod === 'screen') {
            box(ctx, mx, my, mw, mh, '#0e1f2e', 12, '#56dfca');
            box(ctx, mx + 14, my + 12, mw - 28, mh - 24, '#083a36', 6, '#56dfca');
            label(ctx, 'LCD / OLED I2C', mx + 26, midY - 4, 15, '#56dfca', '700');
            label(ctx, 'DATA: OK · 28°C', mx + 26, midY + 18, 14, C.white, '700');
        } else if (mod === 'buzzer') {
            box(ctx, mx, my, mw, mh, '#1a2e42', 12, '#ffd77e');
            ctx.beginPath(); ctx.arc(mx + 48, midY, 22, 0, Math.PI * 2); ctx.fillStyle = '#101820'; ctx.fill();
            ctx.strokeStyle = '#ffd77e'; ctx.lineWidth = 3; ctx.stroke();
            ctx.beginPath(); ctx.arc(mx + 48, midY, 6, 0, Math.PI * 2); ctx.fillStyle = '#ffd77e'; ctx.fill();
            label(ctx, 'Còi Buzzer', mx + 88, midY - 4, 17, C.white, '700');
            label(ctx, (time % 1 < 0.5) ? 'Đang phát cảnh báo ♪' : 'Chờ tín hiệu kích', mx + 88, midY + 18, 13, C.yellow);
        } else if (mod === 'relay') {
            box(ctx, mx, my, mw, mh, '#14344d', 12, '#6fbaff');
            box(ctx, mx + 16, my + 14, 60, mh - 28, '#2374c4', 6, '#a9dcff');
            label(ctx, '5V', mx + 34, midY + 5, 14, C.white, '700');
            label(ctx, 'Module Rơ-le', mx + 92, midY - 4, 17, C.white, '700');
            label(ctx, 'COM · NO · NC', mx + 92, midY + 18, 13, C.muted);
        } else {
            const on = time % 1 < 0.5;
            box(ctx, mx, my, mw, mh, '#183246', 12, '#ff8292');
            ctx.beginPath(); ctx.arc(mx + 48, midY, 18, 0, Math.PI * 2); ctx.fillStyle = on ? '#ff5c6c' : '#5e323c'; ctx.fill();
            label(ctx, 'Đèn LED báo hiệu', mx + 86, midY - 4, 17, C.white, '700');
            label(ctx, 'Qua điện trở 220Ω về GND', mx + 86, midY + 18, 13, C.muted);
        }
    });
    wire(ctx, [p.GND, [346, p.GND[1]], [346, 502], [456, 502]], C.blue, 3);
    label(ctx, 'Nối chung mass (GND) và kiểm tra đúng chân nguồn 5V/3.3V trước khi cấp điện', 80, 546, 15, C.muted);
}
function drawCustomCircuit(ctx, plan, scene, time = 0) {
    const list = Array.isArray(scene.wiring) && scene.wiring.length ? scene.wiring : [];
    const boardName = plan.board || getTopic(plan.topicId).board;
    const contextText = plainVisual([plan.title, plan.description, plan.board, scene.title, ...list.map(w => `${w.from} ${w.to}`)].join(' '));

    // Automatically select rich, recognizable 2D technical hardware model based on components
    if (/l298n|l293d|mo\s*to|moto|motor|dong co|2\s*banh|hai\s*banh|banh\s*xe|xe\s*robot|xe\s*do\s*line|tranh\s*vat\s*can/.test(contextText)) {
        drawMotorRobot2WD(ctx, plan, scene, time, contextText);
        return;
    }
    if (/servo|canh tay|goc quay|thung rac|cua tu dong/.test(contextText)) {
        drawServoModel(ctx, plan, scene, time);
        return;
    }
    if (/den giao thong|(?:2|3|hai|ba|nhieu)\s*(?:bong\s*)?led|rgb/.test(contextText) && !/hc[\s-]*sr|dht|lcd|oled|coi|buzzer/.test(contextText)) {
        drawMultiLedModel(ctx, plan, scene, time, contextText);
        return;
    }
    if (/dht|lcd|oled|coi|buzzer|relay|ro le|hc[\s-]*sr|sieu am/.test(contextText)) {
        drawSensorSmartModel(ctx, plan, scene, time, contextText);
        return;
    }

    label(ctx, 'MÔ HÌNH SƠ ĐỒ KẾT NỐI 2D', 76, 206, 15, C.teal, '700');
    if (!list.length) {
        uno(ctx, 112, 240, 230, 195, ['5V', 'D8', 'GND']);
        box(ctx, 412, 240, 344, 195, '#143349', 16, '#64c7c6');
        wrap(ctx, boardName, 434, 286, 300, { size: 20, gap: 28, color: C.white, weight: '700', count: 2 });
        wrap(ctx, scene.title, 434, 348, 300, { size: 16, gap: 24, color: C.muted, count: 3 });
        wire(ctx, [[342, 280], [412, 280]], C.red, 3.5);
        wire(ctx, [[342, 320], [412, 320]], C.yellow, 3.5);
        wire(ctx, [[342, 360], [412, 360]], C.blue, 3.5);
        label(ctx, 'Ngắt nguồn trước khi thao tác linh kiện và dây nối', 76, 540, 16, C.muted);
        return;
    }
    const shown = list.slice(0, 7);
    const step = scene.wiringStep;
    const topY = 226, availH = 284;
    const rowH = Math.min(44, Math.floor(availH / shown.length));
    const startY = topY + Math.floor((availH - rowH * shown.length) / 2);
    const leftX = 82, leftW = 216, rightX = 468, rightW = 304;
    // Realistic controller PCB on left (with USB port & IC silhouette)
    box(ctx, leftX, startY - 14, leftW, rowH * shown.length + 28, '#176b75', 14, '#64c7c6');
    box(ctx, leftX - 10, startY + 12, 18, 44, '#a8b8c2', 3);
    label(ctx, fitText(ctx, boardName.split('·')[0].trim() || 'BO ĐIỀU KHIỂN', leftW - 24, 15, '700'), leftX + 12, startY - 22, 15, C.white, '700');
    box(ctx, rightX, startY - 14, rightW, rowH * shown.length + 28, '#183750', 14, '#8cb9d4');
    label(ctx, 'LINH KIỆN / MODULE NGOẠI VI', rightX + 12, startY - 22, 15, C.white, '700');
    shown.forEach((entry, index) => {
        const cy = startY + index * rowH + Math.floor(rowH / 2);
        const color = WIRE_COLORS[index % WIRE_COLORS.length];
        const active = step === undefined || index + 1 <= step;
        const current = step !== undefined && index + 1 === step;
        box(ctx, leftX + 14, cy - 13, leftW - 26, 26, current ? '#0c2c38' : '#0b1f2c', 6, current ? color : undefined);
        label(ctx, fitText(ctx, entry.from, leftW - 40, 14, '700'), leftX + 22, cy + 5, 14, active ? C.white : C.muted, '700');
        box(ctx, rightX + 12, cy - 13, rightW - 24, 26, current ? '#0c2c38' : '#0b1f2c', 6, current ? color : undefined);
        label(ctx, fitText(ctx, entry.to, rightW - 38, 14, '700'), rightX + 20, cy + 5, 14, active ? C.white : C.muted, '700');
        const midX = leftX + leftW + 46 + (index % 3) * 28;
        const pts = [[leftX + leftW, cy], [midX, cy], [rightX, cy]];
        if (active) {
            wire(ctx, pts, color, current ? 5.5 : 3.5);
            pulseAlong(ctx, pts, color, time + index * 0.2, 0.65);
        } else {
            ctx.save(); ctx.setLineDash([6, 6]);
            wire(ctx, pts, '#2c4d63', 2);
            ctx.restore();
        }
    });
    const statusText = step === 0 ? 'Bước chuẩn bị linh kiện · Ngắt toàn bộ nguồn trước khi đấu dây'
        : step !== undefined ? `Đang kiểm tra đường nối ${Math.min(step, shown.length)}/${list.length} · Ngắt nguồn khi đổi dây`
            : `Tổng ${list.length} đường nối chính · Kiểm tra đúng cực trước khi cấp nguồn`;
    label(ctx, fitText(ctx, statusText, 710, 15, '400'), 76, 548, 15, C.muted);
}
function diagram(ctx, plan, time, scene) {
    if (plan.custom || (Array.isArray(scene.wiring) && scene.wiring.length)) {
        drawCustomCircuit(ctx, plan, scene, time);
        return;
    }
    if (plan.topicId === 'arduino-led') drawLed(ctx, time, scene.wiringStep);
    else if (plan.topicId === 'arduino-distance') drawDistance(ctx, time, scene.wiringStep);
    else drawMicrobit(ctx, time, scene.kind === 'circuit');
}
function drawCode(ctx, plan, scene, progress) {
    const source = (scene.code || getTopic(plan.topicId).code).split('\n');
    const limit = scene.codeRange ? 12 : source.length > 15 ? 13 : 15;
    const range = scene.codeRange;
    const offset = range ? Math.max(0, Math.min(source.length - Math.min(limit, source.length), range[0] - 2))
        : source.length > limit ? Math.min(source.length - limit, Math.floor(progress * (source.length - limit + 1))) : 0;
    box(ctx, 68, 184, 731, 370, '#08121f', 14, C.line);
    const defaultFile = plan.topicId === 'microbit-led' ? 'heart.py · micro:bit MicroPython'
        : plan.topicId === 'arduino-distance' ? 'hc-sr04.ino · Arduino Uno' : 'led-blink.ino · Arduino Uno';
    const fileLabel = scene.codeFile ? `${scene.codeFile}${plan.board ? ' · ' + plan.board : ''}` : (plan.custom ? `main.code · ${plan.board || 'Video AI'}` : defaultFile);
    label(ctx, fitText(ctx, fileLabel, 500, 16, '400'), 87, 214, 16, C.muted);
    const highlight = Math.floor(progress * limit) % Math.min(limit, source.length);
    source.slice(offset, offset + limit).forEach((value, index) => {
        const y = 246 + index * (range ? 24 : 20);
        if (range ? offset + index + 1 >= range[0] && offset + index + 1 <= range[1] : index === highlight) box(ctx, 76, y - 16, 710, 20, '#173848', 3);
        ctx.font = `${range ? 15 : 14}px "DejaVu Sans Mono", monospace`; ctx.fillStyle = '#648a9c'; ctx.fillText(String(offset + index + 1).padStart(2, ' '), 86, y);
        ctx.fillStyle = /\b(?:void|const|int|float|unsigned|long|bool|byte|while|for|if|else|from|import|def|return|function|let|var|class)\b/.test(value) ? C.teal : /Serial|display|delay|sleep|digitalWrite|pinMode|pulseIn|analogRead|print|console/.test(value) ? C.yellow : C.white;
        ctx.fillText(fitText(ctx, value, 660, range ? 15 : 14, '400'), 119, y);
    });
    if (offset || source.length > limit) label(ctx, `Dòng ${offset + 1}–${Math.min(offset + limit,source.length)} / ${source.length}`, 605, 214, 13, C.muted);
}
function drawExperiment(ctx, plan, progress) {
    const x = 103, y = 235, w = 645, h = 234;
    label(ctx, 'KẾT QUẢ MINH HỌA', x, y - 20, 16, C.teal, '700');
    for (let i = 0; i <= 4; i++) {
        const gy = y + i * h / 4;
        wire(ctx, [[x,gy],[x+w,gy]], '#24465a', 1);
    }
    const distance = plan.topicId === 'arduino-distance';
    const values = distance ? [30,28,26,22,18,15,20,25,30,34,40,45,42] : [0,0,1,1,0,0,1,1,0,0,1,1,0];
    const shown = Math.max(2, Math.ceil(values.length * Math.min(1, .15 + progress)));
    const points = values.slice(0,shown).map((value, index) => [x + index / (values.length - 1)*w,
        distance ? y + h - value / 50*h : y + h - 25 - value*(h-50)]);
    wire(ctx, points, C.teal, 4);
    label(ctx, plan.custom ? 'Biểu đồ / trạng thái minh họa theo nội dung' : distance ? 'Khoảng cách (cm)' : 'Trạng thái theo mã: tắt / bật', x, 520, 20, C.white, '700');
    label(ctx, 'Thời gian →', x + w - 140, y + h + 28, 15, C.muted);
    label(ctx, 'Dữ liệu minh họa giúp trực quan hóa nội dung bài giảng.', x, 550, 15, C.muted);
}
function drawAside(ctx, scene, plan, sceneIndex) {
    box(ctx, 825, 177, 386, 381, C.raised, 16);
    label(ctx, scene.kind === 'recap' ? 'TỔNG KẾT' : 'ĐIỂM CẦN NHỚ', 848, 211, 16, C.teal, '700');
    let y = 247;
    scene.bullets.forEach((bullet, index) => {
        if (y > 489) return;
        box(ctx, 846, y - 18, 27, 27, '#254f61', 8);
        label(ctx, String(index+1), 854, y + 2, 15, C.teal, '700');
        y += wrap(ctx, bullet, 886, y + 1, 302, { size: 19, gap: 27, count: 3 }) + 19;
    });
    const tag = plan.origin === 'ai' ? 'Kịch bản do AI soạn theo yêu cầu' : 'Bài giảng từ danh mục';
    label(ctx, tag, 846, 533, 13, C.muted);
}
function subtitle(ctx, narration, progress) {
    ctx.font = `20px ${FONT}`;
    const all = lines(ctx, narration, 1100), groups = [];
    for (let i = 0; i < all.length; i += 2) groups.push(all.slice(i,i+2));
    const selected = groups[Math.min(groups.length - 1, Math.floor(progress * groups.length))] || [];
    box(ctx, 44, 590, 1192, 91, '#040d16', 14, '#24465a');
    selected.forEach((value,index) => label(ctx, value, 76, 626 + index*29, 20, C.white));
}

/** Draw only reviewed geometry and plain text. No DOM, URLs, eval, SVG, or images. */
function drawNormalizedFrame(ctx, normalized, cues, timeSeconds = 0, { width = 1280, height = 720 } = {}) {
    if (!ctx || typeof ctx.fillText !== 'function' || !Number.isFinite(width) || !Number.isFinite(height)
        || width < 160 || height < 90 || width > 4096 || height > 2304) throw Error('Video canvas dimensions are invalid');
    const time = Math.max(0, Math.min(normalized.durationSeconds, Number.isFinite(timeSeconds) ? timeSeconds : 0));
    let start = 0, sceneIndex = normalized.scenes.length - 1;
    for (let i = 0; i < normalized.scenes.length; i++) {
        if (time < start + normalized.scenes[i].durationSeconds || i === normalized.scenes.length - 1) { sceneIndex = i; break; }
        start += normalized.scenes[i].durationSeconds;
    }
    const scene = normalized.scenes[sceneIndex], progress = Math.min(1, Math.max(0, (time-start) / scene.durationSeconds));
    ctx.save(); ctx.scale(width / 1280, height / 720);
    ctx.fillStyle = C.background; ctx.fillRect(0,0,1280,720);
    box(ctx, 44, 30, 41, 37, C.teal, 10); label(ctx, 'ST', 51, 56, 20, C.background, '700');
    label(ctx, 'ST-Robot', 98, 57, 26, C.white, '700');
    label(ctx, normalized.custom ? 'XƯỞNG VIDEO AI' : 'VIDEO BÀI GIẢNG STEM', 253, 55, 15, C.muted, '700');
    const board = normalized.board || getTopic(normalized.topicId).board;
    ctx.font = `16px ${FONT}`; const bw = Math.min(540, ctx.measureText(board).width + 32);
    box(ctx, 1236-bw, 31, bw, 36, C.panel, 18); label(ctx, fitText(ctx, board, bw - 24, 16, '400'), 1252-bw, 55, 16, C.muted);
    wrap(ctx, scene.title, 44, 118, 1160, { size: 34, gap: 41, weight: '700', count: 1 });
    const segment = 1192 / normalized.scenes.length;
    normalized.scenes.forEach((entry, index) => {
        box(ctx, 44+index*segment, 143, segment-7, 5, index < sceneIndex ? C.teal : C.line, 2);
        if (index === sceneIndex) box(ctx, 44+index*segment, 143, Math.max(1,(segment-7)*progress), 5, C.teal, 2);
    });
    box(ctx, 44, 171, 765, 397, C.panel, 16);
    if (scene.kind === 'code') drawCode(ctx, normalized, scene, progress);
    else if (scene.kind === 'experiment') drawExperiment(ctx, normalized, progress);
    else if (scene.kind === 'story' || (normalized.custom && (scene.kind === 'intro' || scene.kind === 'recap'))) drawStorySlide(ctx, normalized, scene, progress);
    else diagram(ctx, normalized, time, scene);
    drawAside(ctx, scene, normalized, sceneIndex);
    const cue = cues.find(entry => time >= entry.startSeconds && time < entry.endSeconds);
    subtitle(ctx, cue?.text || '', 0);
    label(ctx, `Cảnh ${sceneIndex+1}/${normalized.scenes.length} · Hình ảnh minh họa video`, 44, 704, 12, C.muted);
    const seconds = Math.floor(time), total = Math.round(normalized.durationSeconds);
    label(ctx, `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')} / ${String(Math.floor(total/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')}`, 1116, 704, 13, C.muted);
    ctx.restore();
    return { sceneIndex, sceneProgress: progress, totalDurationSeconds: normalized.durationSeconds };
}

/** Validate and compute captions once for an immutable render-session snapshot. */
export function createVideoRenderer(plan) {
    const normalized = validateVideoPlan(plan), cues = getCaptionCues(normalized);
    return (ctx, timeSeconds = 0, options = {}) => drawNormalizedFrame(ctx, normalized, cues, timeSeconds, options);
}
export function renderVideoFrame(ctx, plan, timeSeconds = 0, options = {}) {
    return createVideoRenderer(plan)(ctx, timeSeconds, options);
}
