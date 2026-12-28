import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AiChatState {
  activeUserId: string | null;
  activeFamilyId: string | null;
  sessionEpoch: number;
  messages: AiChatMessage[];
  draft: string;
  asking: boolean;
  returnToSheetOnClose: boolean;
}

let state: AiChatState = {
  activeUserId: null,
  activeFamilyId: null,
  sessionEpoch: 0,
  messages: [],
  draft: '',
  asking: false,
  returnToSheetOnClose: false,
};

let seq = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function resetAiChatStore(): void {
  state = {
    activeUserId: null,
    activeFamilyId: null,
    sessionEpoch: state.sessionEpoch + 1,
    messages: [],
    draft: '',
    asking: false,
    returnToSheetOnClose: false,
  };
  notify();
}

export function syncAiChatSession(userId: string | null, familyId: string | null): void {
  if (state.activeUserId === userId && state.activeFamilyId === familyId) {
    return;
  }
  state = {
    activeUserId: userId,
    activeFamilyId: familyId,
    sessionEpoch: state.sessionEpoch + 1,
    messages: [],
    draft: '',
    asking: false,
    returnToSheetOnClose: false,
  };
  notify();
}

export function setAiReturnToSheet(value: boolean): void {
  state = { ...state, returnToSheetOnClose: value };
  notify();
}

export function setAiChatDraft(draft: string): void {
  state = { ...state, draft };
  notify();
}

export async function sendAiChatQuestion(qOverride?: string): Promise<void> {
  const q = (qOverride ?? state.draft).trim();
  if (!q || state.asking) return;

  const reqEpoch = state.sessionEpoch;
  seq += 1;
  const userMsg: AiChatMessage = { id: `u-${seq}`, role: 'user', text: q };
  state = {
    ...state,
    messages: [...state.messages, userMsg],
    draft: qOverride ? state.draft : '',
    asking: true,
  };
  notify();

  try {
    const { data, error } = await supabase.functions.invoke('ask-ai', {
      body: { mode: 'chat', question: q },
    });
    if (reqEpoch !== state.sessionEpoch) {
      return;
    }
    const reply =
      error || !data?.answer
        ? 'Could not reach AI right now. Please try again.'
        : String(data.answer);
    seq += 1;
    state = {
      ...state,
      messages: [...state.messages, { id: `a-${seq}`, role: 'assistant', text: reply }],
      asking: false,
    };
  } catch {
    if (reqEpoch !== state.sessionEpoch) {
      return;
    }
    seq += 1;
    state = {
      ...state,
      messages: [
        ...state.messages,
        { id: `a-${seq}`, role: 'assistant', text: 'Could not reach AI right now. Please try again.' },
      ],
      asking: false,
    };
  }
  notify();
}

export function getAiChatState(): AiChatState {
  return state;
}

export function useAiChatStore(): AiChatState {
  const [snap, setSnap] = useState<AiChatState>(state);

  useEffect(() => {
    const sub = () => setSnap(state);
    listeners.add(sub);
    return () => {
      listeners.delete(sub);
    };
  }, []);

  return snap;
}
