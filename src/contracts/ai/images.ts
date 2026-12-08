/**
 * Photos in Ask (docs/decisions/AI-CHAT.md, "Images"). Pure, shared by the
 * app, web and ai-chat (Deno), so all three bound images the same way.
 *
 * - The device downscales (long edge ASK_IMAGE_EDGE, JPEG) and sends the photo
 *   as an OpenAI `image_url` data URL, only with the question it belongs to.
 * - The thread stores an `image` part with no pixels: the phone keeps a local
 *   file for display. Later turns tell the model "[photo shared earlier]";
 *   the photo itself is never resent or stored on a server.
 * - ai-chat routes a turn that carries a photo to the `chat_vision` rows.
 */

export const ASK_IMAGE_EDGE = 1024;
export const ASK_IMAGE_QUALITY = 0.7;
/** Photos per question. */
export const MAX_ASK_IMAGES = 2;
/** ~300 KB of JPEG as base64; a 1024px photo at 0.7 is usually 80-200 KB. */
export const MAX_IMAGE_DATA_URL_CHARS = 420_000;
/** What the model is asked when a photo comes with no words. */
export const PHOTO_ONLY_PROMPT = 'What can you tell me about this photo for my training?';
export const PHOTO_EARLIER = '[The user shared a photo earlier in this chat; you can no longer see it.]';

export type ModelContent = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isImageDataUrl(url: unknown): url is string {
  return typeof url === 'string' && url.length <= MAX_IMAGE_DATA_URL_CHARS && DATA_URL.test(url);
}

/** A user turn's content: plain text, or text plus photos in OpenAI's parts shape. */
export function userContent(text: string, imageDataUrls: readonly string[] = []): string | ModelContent[] {
  const images = imageDataUrls.slice(0, MAX_ASK_IMAGES);
  if (!images.length) return text;
  return [{ type: 'text', text: text.trim() || PHOTO_ONLY_PROMPT }, ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } }))];
}

/** The words of any message content (for Decision 1, traces, titles). */
export function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((p) => ((p as { type?: unknown; text?: unknown })?.type === 'text' ? String((p as { text: unknown }).text ?? '') : ''))
    .join('\n')
    .trim();
}

export function contentImageCount(content: unknown): number {
  if (!Array.isArray(content)) return 0;
  return content.filter((p) => (p as { type?: unknown })?.type === 'image_url').length;
}

/** Whether any message carries a photo (routes the turn to a model that can see). */
export function hasImages(messages: readonly { content?: unknown }[]): boolean {
  return messages.some((m) => contentImageCount(m.content) > 0);
}

/**
 * Server check for user content: a string, or text/image parts with only
 * small base64 JPEG/PNG/WebP data URLs. Anything else is refused, so a
 * client can't make the model fetch a URL.
 */
export function checkUserContent(content: unknown): { ok: true; images: number } | { ok: false } {
  if (typeof content === 'string') return { ok: true, images: 0 };
  if (!Array.isArray(content) || content.length === 0 || content.length > MAX_ASK_IMAGES + 1) return { ok: false };
  let images = 0;
  for (const p of content) {
    const part = p as { type?: unknown; text?: unknown; image_url?: { url?: unknown } } | null;
    if (part?.type === 'text' && typeof part.text === 'string' && part.text.length <= 8_000) continue;
    if (part?.type === 'image_url' && isImageDataUrl(part.image_url?.url)) {
      images++;
      continue;
    }
    return { ok: false };
  }
  return images > MAX_ASK_IMAGES ? { ok: false } : { ok: true, images };
}

/** Long edge to ASK_IMAGE_EDGE, keeping the aspect ratio; never upscales. */
export function fitImage(width: number, height: number, edge = ASK_IMAGE_EDGE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (!(long > edge)) return { width: Math.round(width), height: Math.round(height) };
  const k = edge / long;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}
