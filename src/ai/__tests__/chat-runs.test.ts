import type { ChatTurnInput } from '../chat-session';

import { beforeEach, describe, expect, it, vi } from 'vitest';

let finish: Array<() => void> = [];
vi.mock('../chat-session', () => ({
  executeChatTurn: (input: ChatTurnInput) =>
    new Promise<void>((resolve) => {
      input.onParts([{ type: 'text', text: 'hi' }]);
      input.signal.addEventListener('abort', () => resolve());
      finish.push(resolve);
    }),
}));

import { askActivityOf, readyThread, startChatRun, stopAllChatRuns, stopChatRun, useChatRuns, viewThread } from '../chat-runs';

const base = (threadUuid: string) => ({ threadUuid, messages: [], getToken: async () => null, userId: 'u' });
const settle = () => new Promise((r) => setTimeout(r, 0));
const activity = () => askActivityOf(useChatRuns.getState());

beforeEach(() => {
  finish = [];
  useChatRuns.setState({ runs: {}, viewing: {}, ready: null });
});

describe('chat runs', () => {
  it('keeps answering after the screen closes, then marks the answer ready', async () => {
    const leave = viewThread('t1');
    startChatRun(base('t1'), 'how was my week', null, null);
    expect(activity()).toBe('thinking');
    leave();
    expect(activity()).toBe('thinking');

    finish[0]!();
    await settle();
    expect(activity()).toBe('ready');
    expect(readyThread()).toBe('t1');

    viewThread('t1');
    expect(activity()).toBe('idle');
  });

  it("doesn't mark ready while the thread is on screen", async () => {
    viewThread('t2');
    startChatRun(base('t2'), 'hi', null, null);
    finish[0]!();
    await settle();
    expect(activity()).toBe('idle');
  });

  it("doesn't mark a stopped answer ready", async () => {
    startChatRun(base('t3'), 'hi', null, null);
    stopChatRun('t3');
    await settle();
    expect(activity()).toBe('idle');
  });

  it('stops everything and forgets waiting answers when the phone is wiped', async () => {
    startChatRun(base('t5'), 'hi', null, null);
    finish[0]!();
    await settle();
    expect(readyThread()).toBe('t5');
    startChatRun(base('t6'), 'hi', null, null);
    stopAllChatRuns();
    await settle();
    expect(useChatRuns.getState()).toMatchObject({ runs: {}, ready: null });
  });

  it('ignores a second send while the thread is answering', () => {
    startChatRun(base('t4'), 'one', null, null);
    startChatRun(base('t4'), 'two', null, null);
    expect(useChatRuns.getState().runs.t4?.pendingUser).toBe('one');
    expect(finish).toHaveLength(1);
  });
});
