import type { AiInlineImageDto, AiMessageDto } from '../ai.dto';

/** Attach only to this exact request after bounded history selection. Never mutate
 * database rows, persisted history, previous turns or cached response partitions. */
export function currentImageMessages(
  history: AiMessageDto[], message: string, images?: AiInlineImageDto[],
): AiMessageDto[] {
  if (!images?.length) return history;
  let index = history.length - 1;
  while (index >= 0 && history[index].role !== 'user') index--;
  if (index < 0 || history[index].content.trim() !== message.trim())
    throw new Error('Current image request is missing from its owned conversation history');
  return history.map((entry, position) => position === index
    ? { ...entry, images: images.map(image => ({ mimeType: image.mimeType, dataBase64: image.dataBase64 })) }
    : entry);
}
