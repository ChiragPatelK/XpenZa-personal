import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  answerFinancialQuestion,
  type AiActionLink,
  type AiContextSnapshot,
  type AiFollowUpContext,
} from './aiQueryEngine';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: AiActionLink[];
}

interface AiChatState {
  activeUserId: string | null;
  activeFamilyId: string | null;
  sessionEpoch: number;
  messages: AiChatMessage[];
  draft: string;
  asking: boolean;
  returnToSheetOnClose: boolean;
  sheetOpen: boolean;
}

let state: AiChatState = {
  activeUserId: null,
  activeFamilyId: null,
  sessionEpoch: 0,
  messages: [],
  draft: '',
  asking: false,
  returnToSheetOnClose: false,
  sheetOpen: false,
};

let seq = 0;
let contextSnapshot: AiContextSnapshot | null = null;
let followUpContext: AiFollowUpContext | undefined;
const listeners = new Set<() => void>();

export function registerAiContextSnapshot(snap: AiContextSnapshot | null): void {
  if (!snap || !state.activeUserId || snap.userId !== state.activeUserId) {
    contextSnapshot = null;
    return;
  }
  contextSnapshot = snap;
}

function notify() {
  for (const fn of listeners) fn();
}

export function resetAiChatStore(): void {
  contextSnapshot = null;
  followUpContext = undefined;
  state = {
    activeUserId: null,
    activeFamilyId: null,
    sessionEpoch: state.sessionEpoch + 1,
    messages: [],
    draft: '',
    asking: false,
    returnToSheetOnClose: false,
    sheetOpen: false,
  };
  notify();
}

export function syncAiChatSession(userId: string | null, familyId: string | null): void {
  if (state.activeUserId === userId && state.activeFamilyId === familyId) {
    return;
  }
  contextSnapshot = null;
  followUpContext = undefined;
  state = {
    activeUserId: userId,
    activeFamilyId: familyId,
    sessionEpoch: state.sessionEpoch + 1,
    messages: [],
    draft: '',
    asking: false,
    returnToSheetOnClose: false,
    sheetOpen: false,
  };
  notify();
}

export function setAiReturnToSheet(value: boolean): void {
  state = { ...state, returnToSheetOnClose: value };
  notify();
}

export function requestOpenAiSheet(): void {
  state = { ...state, sheetOpen: true };
  notify();
}

export function setAiSheetOpen(open: boolean): void {
  state = { ...state, sheetOpen: open };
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

  // 1. Deterministic local financial query engine (100% consistent with Home/Budget/Family)
  if (contextSnapshot && contextSnapshot.userId === state.activeUserId) {
    const localResult = answerFinancialQuestion(q, contextSnapshot, followUpContext);
    if (localResult) {
      followUpContext = localResult.nextContext;
      seq += 1;
      state = {
        ...state,
        messages: [
          ...state.messages,
          {
            id: `a-${seq}`,
            role: 'assistant',
            text: localResult.answer,
            actions: localResult.actions,
          },
        ],
        asking: false,
      };
      notify();
      return;
    }
  }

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
