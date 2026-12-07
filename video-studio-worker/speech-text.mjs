/** Pronunciation only: the visible script and captions retain the author's wording. */
export function normalizeSpeechText(value) {
  if (typeof value !== 'string' || value.length > 3000) throw new Error('VIDEO_STUDIO_NARRATION_TOO_LONG');
  let text = value.normalize('NFC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim();
  if (!text) throw new Error('VIDEO_STUDIO_NARRATION_INVALID');
  const substitutions = [
    [/\bfrom microbit import\s*\*/g, 'nhập các lệnh từ thư viện mai crô bít'],
    [/\bdisplay\.show\b/g, 'hiển thị hình'],
    [/\bImage\.HEART\b/g, 'hình trái tim'],
    [/\bdisplay\.clear\b/g, 'xóa màn hình'],
    [/\bwhile True\b/g, 'vòng lặp liên tục'],
    [/\bsleep\s*\(\s*(\d+)\s*\)/g, 'đợi $1 mi li giây'],
    [/\bHC[\s\-\u2011\u2013]*SR0?4\b/gi, 'hát xê, ét e rờ không bốn'],
    [/\bmicro\s*:?\s*bit\b/gi, 'mai crô bít'],
    [/\bArduino\b/gi, 'ác đui nô'],
    [/\bSerial\.begin\s*\(\s*9600\s*\)/g, 'khởi động cổng nối tiếp ở chín nghìn sáu trăm bốt'],
    [/\bSerial\.println\b/g, 'in ra cổng nối tiếp và xuống dòng'],
    [/\bSerial\.print\b/g, 'in ra cổng nối tiếp'],
    [/\bSerial\b/g, 'cổng nối tiếp'],
    [/\bpinMode\b/g, 'thiết lập chế độ chân'],
    [/\bdigitalWrite\b/g, 'ghi mức tín hiệu số'],
    [/\bdelayMicroseconds\b/g, 'đợi theo mi crô giây'],
    [/\bpulseIn\b/g, 'đo độ dài xung'],
    [/\bPWM\b/g, 'điều chế độ rộng xung'],
    [/\bUSB\b/g, 'u ét bê'],
    [/\bLED\b/gi, 'lét'],
    [/\bGND\b/g, 'chân nối đất'],
    [/\bVCC\b/g, 'chân nguồn'],
    [/\bTRIG\b/gi, 'trích'],
    [/\bECHO\b/gi, 'ê cô'],
    [/\bHIGH\b/g, 'mức cao'],
    [/\bLOW\b/g, 'mức thấp'],
    [/\bD(\d{1,2})\b/g, 'đê $1'],
    [/\bA([0-5])\b/g, 'a $1'],
    [/(\d+)\s*Ω/g, '$1 ôm'],
    [/(\d+(?:[.,]\d+)?)\s*V\b/g, '$1 vôn'],
    [/(\d+(?:[.,]\d+)?)\s*cm\b/g, '$1 xen ti mét'],
    [/(\d+)\s*ms\b/g, '$1 mi li giây'],
  ];
  for (const [pattern, pronunciation] of substitutions) text = text.replace(pattern, pronunciation);
  return text.replace(/\bchân\s+chân\b/g, 'chân').replace(/\s+/g, ' ');
}
