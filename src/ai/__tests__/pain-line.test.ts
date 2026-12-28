/** The one pain and injury line reaches every prompt that can be asked about pain. No model is called. */
import { describe, expect, it } from 'vitest';

import { buildChatSystem } from '@/contracts/ai/prompt';
import { PAIN_AND_INJURY_LINE } from '@/contracts/ai/safety';
import { PLAN_EDIT_SYSTEM as PLAN_EDIT } from '@/contracts/plans/edit-prompt';
import { SYSTEM_PROMPT as PLAN_BUILD } from '@/contracts/plans/prompt';
import { SYSTEM_PROMPT as TEMPLATE_EDIT } from '@/contracts/templates/prompt';
import { PAIN_AND_INJURY_LINE as EDGE_LINE } from '../../../supabase/functions/_shared/contracts/ai/safety';
import { SAFETY_PREAMBLE } from '../../../supabase/functions/ai-chat/request';

const ctx = { today: '2026-12-01', unit: 'kg' as const };

describe('pain and injury line', () => {
  it.each([
    ['Ask in the app', buildChatSystem(ctx)],
    ['Ask on the web', buildChatSystem({ ...ctx, surface: 'web', canPropose: false, canRemember: false })],
    ['Ask with memory', buildChatSystem({ ...ctx, memory: 'Known facts: left knee hurts' })],
    ['Ask server preamble', SAFETY_PREAMBLE],
    ['plan builder', PLAN_BUILD],
    ['plan edit', PLAN_EDIT],
    ['routine edit', TEMPLATE_EDIT],
  ])('reaches %s', (_name, prompt) => {
    expect(prompt).toContain(PAIN_AND_INJURY_LINE);
  });

  it('says every part, and the server copy matches', () => {
    for (const part of [/never diagnose/, /stop the exercise that hurts/, /see a professional/, /Chest pain, fainting or sudden numbness/, /emergency help now/]) {
      expect(PAIN_AND_INJURY_LINE).toMatch(part);
    }
    expect(EDGE_LINE).toBe(PAIN_AND_INJURY_LINE);
  });
});
