import { createContext, useContext } from 'react';
import type { Socket } from 'socket.io-client';
import type { AuthResponse, AccountUser } from '../../shared/types';

interface AppContextValue {
  user: AccountUser | null;
  updateUser: (user: AccountUser) => void;
  loading: boolean;
  socket: Socket | null;
  authenticate: (response: AuthResponse) => void;
  logout: () => void;
  requireAuth: () => boolean;
  openAuth: (mode?: 'login' | 'register') => void;
  notify: (message: string, kind?: 'success' | 'error') => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppProvider is missing');
  return value;
}
