import { supabase } from '../../lib/supabase';
import {
  getAiChatState,
  resetAiChatStore,
  sendAiChatQuestion,
  setAiChatDraft,
  syncAiChatSession,
} from '../aiChatStore';

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
}));

describe('AI Conversation Privacy & Session Isolation (Phase 1)', () => {
  beforeEach(() => {
    resetAiChatStore();
    jest.clearAllMocks();
  });

  test('clears messages and draft when user logs out, expires, or switches account/family', async () => {
    syncAiChatSession('user-a', 'fam-1');
    setAiChatDraft('Food spend?');

    (supabase.functions.invoke as jest.Mock).mockResolvedValueOnce({
      data: { answer: '₹1,200 on Food' },
      error: null,
    });
    await sendAiChatQuestion();

    expect(getAiChatState().messages.length).toBe(2);

    // Account switch clears messages and draft immediately
    setAiChatDraft('draft for A');
    syncAiChatSession('user-b', 'fam-2');
    expect(getAiChatState().messages.length).toBe(0);
    expect(getAiChatState().draft).toBe('');

    // Family change clears state
    setAiChatDraft('draft for B');
    syncAiChatSession('user-b', 'fam-3');
    expect(getAiChatState().draft).toBe('');

    // Logout / session expiration clears state
    setAiChatDraft('expiring');
    resetAiChatStore();
    expect(getAiChatState().messages.length).toBe(0);
    expect(getAiChatState().draft).toBe('');
  });

  test('discards delayed async AI response if session changes mid-flight', async () => {
    let resolveInvoke!: (val: unknown) => void;
    (supabase.functions.invoke as jest.Mock).mockReturnValueOnce(
      new Promise((res) => {
        resolveInvoke = res;
      })
    );

    syncAiChatSession('user-a', 'fam-1');
    const pending = sendAiChatQuestion('Secret family spend?');
    expect(getAiChatState().asking).toBe(true);

    // User A logs out / User B logs in before response arrives
    syncAiChatSession('user-b', 'fam-2');

    resolveInvoke({ data: { answer: 'User A secret ₹50,000' }, error: null });
    await pending;

    expect(getAiChatState().messages.length).toBe(0);
    expect(getAiChatState().asking).toBe(false);
  });
});
