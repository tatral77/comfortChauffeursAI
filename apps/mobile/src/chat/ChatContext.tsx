import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';

interface ChatUnread {
  total: number;
  byJob: Record<string, number>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<ChatUnread>({ total: 0, byJob: {}, refresh: async () => {} });

/**
 * Unread chat messages for the signed-in person. This is what the Chats tab badge shows, separately from the bell (which
 * counts other alerts). It polls while the app is open and refreshes the moment the app comes back to the foreground.
 */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth() as any;
  const [state, setState] = useState<{ total: number; byJob: Record<string, number> }>({ total: 0, byJob: {} });
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (!token || busy.current) return;
    busy.current = true;
    try {
      const r = await api.request<{ total: number; conversations: Array<{ jobId: string; unread: number }> }>('/conversations/unread');
      const byJob: Record<string, number> = {};
      for (const c of r.conversations || []) byJob[c.jobId] = c.unread;
      setState({ total: r.total || 0, byJob });
    } catch {
      /* background refresh: keep the last known value */
    } finally {
      busy.current = false;
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setState({ total: 0, byJob: {} });
      return;
    }
    refresh();
    const t = setInterval(refresh, 8000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => { clearInterval(t); sub.remove(); };
  }, [token, refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useChatUnread = () => useContext(Ctx);
