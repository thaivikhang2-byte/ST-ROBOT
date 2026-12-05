import { BadRequestException } from '@nestjs/common';
import type { AiInlineImageDto } from './ai.dto';

export const AI_INLINE_IMAGE_LIMITS = Object.freeze({
  count: 2,
  imageBytes: 512 * 1024,
  totalBytes: 1024 * 1024,
  base64Characters: Math.ceil(512 * 1024 / 3) * 4,
  requestBytes: 1536 * 1024,
  edge: 1600,
  // OpenAI-family adapters explicitly request low detail. This reservation also
  // covers <=1600px Gemini/Anthropic images, then actual usage settles the turn.
  reservedTokensPerImage: 4096,
});

const inlineProviders = new Set(['openai', 'openai-compatible', 'openrouter', 'anthropic', 'gemini']);
export function supportsInlineImages(providerType: string): boolean { return inlineProviders.has(providerType); }

function dimensions(bytes: Buffer, mime: string): [number, number] | undefined {
  if (mime === 'image/png') {
    if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      && bytes.readUInt32BE(8) === 13 && bytes.subarray(12, 16).toString() === 'IHDR')
      return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  } else if (mime === 'image/jpeg') {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return;
    let at = 2;
    const frames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    while (at < bytes.length) {
      if (bytes[at++] !== 0xff) return;
      while (bytes[at] === 0xff) at++;
      const marker = bytes[at++];
      if (marker === undefined || marker === 0xda || marker === 0xd9) return;
      if (marker === 1 || marker === 0xd8 || marker >= 0xd0 && marker <= 0xd7) continue;
      if (at + 2 > bytes.length) return;
      const length = bytes.readUInt16BE(at);
      if (length < 2 || at + length > bytes.length) return;
      if (frames.has(marker)) {
        if (length < 7) return;
        return [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 3)];
      }
      at += length;
    }
  } else if (mime === 'image/webp') {
    if (bytes.length < 25 || bytes.subarray(0, 4).toString() !== 'RIFF' || bytes.subarray(8, 12).toString() !== 'WEBP') return;
    const kind = bytes.subarray(12, 16).toString();
    if (kind === 'VP8X' && bytes.length >= 30 && !(bytes[20] & 2))
      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    if (kind === 'VP8L' && bytes[20] === 0x2f) {
      const size = bytes.readUInt32LE(21);
      return [(size & 0x3fff) + 1, ((size >>> 14) & 0x3fff) + 1];
    }
    if (kind === 'VP8 ' && bytes.length >= 30 && bytes.subarray(23, 26).equals(Buffer.from('9d012a', 'hex')))
      return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
}

/** Validate bounded inline data only. Never fetch URLs or include image bytes in errors. */
export function validateInlineImages(images: readonly AiInlineImageDto[] | undefined): number {
  if (images === undefined) return 0;
  if (!Array.isArray(images) || images.length > AI_INLINE_IMAGE_LIMITS.count)
    throw new BadRequestException('Mỗi câu hỏi nhận tối đa 2 ảnh.');
  let total = 0;
  for (const image of images) {
    if (!image || !['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType)
      || typeof image.dataBase64 !== 'string' || image.dataBase64.length < 8
      || image.dataBase64.length > AI_INLINE_IMAGE_LIMITS.base64Characters
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.dataBase64))
      throw new BadRequestException('Ảnh phải là PNG, JPEG hoặc WebP hợp lệ, tối đa 512 KiB mỗi ảnh.');
    const bytes = Buffer.from(image.dataBase64, 'base64');
    if (bytes.length > AI_INLINE_IMAGE_LIMITS.imageBytes || bytes.toString('base64') !== image.dataBase64)
      throw new BadRequestException('Dữ liệu ảnh không hợp lệ hoặc vượt 512 KiB.');
    const size = dimensions(bytes, image.mimeType);
    if (!size || size.some(edge => edge < 1 || edge > AI_INLINE_IMAGE_LIMITS.edge))
      throw new BadRequestException('Ảnh không đúng định dạng hoặc vượt 1600 pixel mỗi chiều. Hãy cắt vùng cần hỏi.');
    total += bytes.length;
    if (total > AI_INLINE_IMAGE_LIMITS.totalBytes) throw new BadRequestException('Tổng ảnh tối đa 1 MiB mỗi câu hỏi.');
  }
  return total;
}
