import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AiChatState {
  messages: AiChatMessage[];
  draft: string;
  asking: boolean;
}

let state: AiChatState = {
  messages: [],
  draft: '',
  asking: false,
};

let seq = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

export function setAiChatDraft(draft: string) {
  state = { ...state, draft };
  notify();
}

export async function sendAiChatQuestion(qOverride?: string): Promise<void> {
  const q = (qOverride ?? state.draft).trim();
  if (!q || state.asking) return;

  seq += 1;
  const userMsg: AiChatMessage = { id: `u-${seq}`, role: 'user', text: q };
  state = {
    messages: [...state.messages, userMsg],
    draft: qOverride ? state.draft : '',
    asking: true,
  };
  notify();

  try {
    const { data, error } = await supabase.functions.invoke('ask-ai', {
      body: { mode: 'chat', question: q },
    });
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
