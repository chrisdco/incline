import { describe, expect, it } from 'vitest';

import { parseChatRequest } from '../../../supabase/functions/ai-chat/request';
import { checkUserContent, contentText, fitImage, hasImages, MAX_IMAGE_DATA_URL_CHARS, PHOTO_ONLY_PROMPT, userContent } from '@/contracts/ai/images';
import { decisionInput, routeFor, type ModelRow } from '@/contracts/ai/routing';

const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

describe('ask images', () => {
  it('builds user content only when a photo is attached', () => {
    expect(userContent('hi')).toBe('hi');
    expect(userContent('form check?', [jpeg])).toEqual([
      { type: 'text', text: 'form check?' },
      { type: 'image_url', image_url: { url: jpeg } },
    ]);
    expect((userContent('  ', [jpeg]) as { text?: string }[])[0]!.text).toBe(PHOTO_ONLY_PROMPT);
    expect(userContent('x', [jpeg, jpeg, jpeg])).toHaveLength(3);
  });

  it('reads words out of either content shape', () => {
    expect(contentText('plain')).toBe('plain');
    expect(contentText(userContent('what is this', [jpeg]))).toBe('what is this');
    expect(contentText(null)).toBe('');
    expect(hasImages([{ content: 'a' }, { content: userContent('b', [jpeg]) }])).toBe(true);
    expect(hasImages([{ content: 'a' }])).toBe(false);
    expect(decisionInput([{ role: 'user', content: userContent('my squat', [jpeg]) }])).toBe('User asks: my squat');
  });

  it('only lets small inline photos through', () => {
    expect(checkUserContent('x')).toEqual({ ok: true, images: 0 });
    expect(checkUserContent(userContent('x', [jpeg]))).toEqual({ ok: true, images: 1 });
    // A remote URL would make the provider fetch it: refused.
    expect(checkUserContent([{ type: 'image_url', image_url: { url: 'https://evil.test/a.jpg' } }]).ok).toBe(false);
    expect(checkUserContent([{ type: 'image_url', image_url: { url: 'data:image/svg+xml;base64,PHN2Zz4=' } }]).ok).toBe(false);
    expect(checkUserContent([{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_CHARS)}` } }]).ok).toBe(false);
    expect(checkUserContent([{ type: 'text', text: 'a' }, ...Array(3).fill({ type: 'image_url', image_url: { url: jpeg } })]).ok).toBe(false);
    expect(checkUserContent([]).ok).toBe(false);
  });

  it('downscales the long edge and never upscales', () => {
    expect(fitImage(4032, 3024)).toEqual({ width: 1024, height: 768 });
    expect(fitImage(1080, 2400)).toEqual({ width: 461, height: 1024 });
    expect(fitImage(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('ai-chat accepts a photo turn and refuses a bad one', () => {
    expect(parseChatRequest({ messages: [{ role: 'user', content: userContent('x', [jpeg]) }] }).ok).toBe(true);
    expect(parseChatRequest({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://x.test/a.png' } }] }] })).toEqual({ ok: false, error: 'invalid_image' });
    const two = userContent('x', [jpeg, jpeg]);
    expect(parseChatRequest({ messages: [{ role: 'user', content: two }, { role: 'assistant', content: 'ok' }, { role: 'user', content: two }] })).toEqual({
      ok: false,
      error: 'too_many_images',
    });
  });

  it('routes photo turns only to vision rows, with no env fallback', () => {
    const slots = [{ id: 'primary', baseUrl: 'https://g', apiKey: 'k', model: 'env-a' }];
    const row = (o: Partial<ModelRow>): ModelRow => ({ id: 'r', slot: 'primary', model: null, tools: true, uses: ['chat'], priority: 10, enabled: true, ...o });
    const rows = [row({ id: 'chat' }), row({ id: 'eyes', uses: ['chat_vision'], model: 'qwen-vl', priority: 20 })];
    expect(routeFor(rows, 'chat', { tier: 'friend', slots, vision: true }).map((r) => r.id)).toEqual(['eyes']);
    expect(routeFor([row({ id: 'chat' })], 'chat', { tier: 'friend', slots, vision: true })).toEqual([]);
    expect(routeFor(rows, 'chat', { tier: 'friend', slots }).map((r) => r.id)).toEqual(['chat']);
  });
});
