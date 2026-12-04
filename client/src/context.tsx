import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Check, X, AlertCircle } from 'lucide-react';
import type { AuthResponse, AccountUser } from '../../shared/types';
import { api, adminApi, tokenStorage, ApiError, subscribeSession } from './api';
import AuthModal from './components/AuthModal';
import { AppContext } from './app-context';
type Toast = { id: number; message: string; kind: 'success' | 'error' };
export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register' | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const sessionGeneration = useRef(0);
  const socketRef = useRef<Socket | null>(null);
  const notify = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items.slice(-2), { id, message, kind }]);
    timers.current.push(setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 5000));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    let alive = true;
    const synchronize = (reason?: 'changed' | 'expired') => {
      const generation = ++sessionGeneration.current;
      socketRef.current?.disconnect();
      setUser(null);
      setSessionToken(null);
      if (reason === 'expired') {
        setLoading(false);
        setAuthMode('login');
        notify('Сессия истекла. Войдите снова.', 'error');
        return;
      }
      const token = tokenStorage.restore();
      if (!token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      api
        .me()
        .then((value) => {
          if (alive && generation === sessionGeneration.current && tokenStorage.confirm(token)) {
            setUser(value);
            setSessionToken(token);
            setAuthMode(null);
          }
        })
        .catch((error) => {
          if (
            alive &&
            generation === sessionGeneration.current &&
            !(error instanceof ApiError && error.status === 401)
          )
            notify(error.message, 'error');
        })
        .finally(() => {
          if (alive && generation === sessionGeneration.current) setLoading(false);
        });
    };
    const storageChanged = (event: StorageEvent) => {
      if ((event.key === 'disc_token' || event.key === null) && !tokenStorage.isCurrent(tokenStorage.get()))
        synchronize('changed');
    };
    const unsubscribe = subscribeSession(synchronize);
    window.addEventListener('storage', storageChanged);
    synchronize();
    return () => {
      alive = false;
      ++sessionGeneration.current;
      unsubscribe();
      window.removeEventListener('storage', storageChanged);
    };
  }, [notify]);
  useEffect(() => {
    const token = user ? sessionToken : null;
    const client = io({ auth: token ? { token } : {}, transports: ['websocket', 'polling'] });
    const expire = () => {
      if (token) tokenStorage.expire(token);
    };
    client.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') expire();
    });
    client.on('connect_error', (error) => {
      if (/Сессия|Войдите/.test(error.message)) expire();
    });
    socketRef.current = client;
    setSocket(client);
    return () => {
      client.removeAllListeners();
      client.disconnect();
      if (socketRef.current === client) socketRef.current = null;
    };
  }, [user?.id, sessionToken]);
  const authenticate = (response: AuthResponse) => {
    ++sessionGeneration.current;
    socketRef.current?.disconnect();
    tokenStorage.set(response.token);
    setUser(response.user);
    setSessionToken(response.token);
    setLoading(false);
    setAuthMode(null);
    notify(`Рады видеть вас, ${response.user.username}`);
  };
  const logout = () => {
    if(user?.is_owner) void adminApi.lock().catch(()=>{});
    ++sessionGeneration.current;
    socketRef.current?.disconnect();
    tokenStorage.clear();
    setUser(null);
    setSessionToken(null);
    setLoading(false);
    notify('Вы вышли из аккаунта');
  };
  const openAuth = useCallback((mode: 'login' | 'register' = 'login') => setAuthMode(mode), []);
  const requireAuth = () => {
    if (!tokenStorage.synchronize()) return false;
    if (user && sessionToken === tokenStorage.get() && tokenStorage.isVerified()) return true;
    setAuthMode('login');
    return false;
  };
  return (
    <AppContext.Provider
      value={{
        user,
        loading,
        socket,
        authenticate,
        logout,
        requireAuth,
        openAuth,
        notify,
        updateUser: (updated) => setUser((current) => (current?.id === updated.id ? updated : current)),
      }}
    >
      {children}
      {authMode && <AuthModal mode={authMode} onModeChange={setAuthMode} onClose={() => setAuthMode(null)} />}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div className={`toast ${toast.kind}`} key={toast.id}>
            {toast.kind === 'success' ? <Check size={18} /> : <AlertCircle size={18} />}
            <span>{toast.message}</span>
            <button
              aria-label="Скрыть уведомление"
              onClick={() => setToasts((items) => items.filter((item) => item.id !== toast.id))}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}
