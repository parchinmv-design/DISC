import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChronicleCurrent } from '../../shared/chronicles';
import { api } from './api';
import { useApp } from './app-context';

/** Monotonic elapsed time keeps the display stable when the device clock changes. */
export function useServerClock(serverNow?: number) {
  const anchor = useMemo(() => ({ server: serverNow ?? 0, local: performance.now() }), [serverNow]);
  const [, tick] = useState(0);
  useEffect(() => {
    if (serverNow === undefined) return;
    const timer = setInterval(() => tick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [anchor, serverNow]);
  return anchor.server + Math.max(0, performance.now() - anchor.local);
}

export function useChronicle() {
  const { user, loading, socket } = useApp();
  const identity = user?.id ?? 'guest';
  const [state, setState] = useState<{ identity: typeof identity; data: ChronicleCurrent } | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const currentIdentity = useRef(identity);
  const generation = useRef(0);
  if (currentIdentity.current !== identity) generation.current++;
  const accountGeneration = generation.current;
  const sequence = useRef(0);
  currentIdentity.current = identity;
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (loading) return;
    let alive = true;
    async function load() {
      const request = ++sequence.current;
      try {
        const data = await api.getChronicle();
        if (alive && request === sequence.current) {
          setState({ identity, data });
          setError('');
        }
      } catch (reason) {
        if (alive && request === sequence.current)
          setError(reason instanceof Error ? reason.message : 'Не удалось загрузить хроники.');
      }
    }
    void load();
    const update = () => {
      if (!document.hidden) void load();
    };
    const timer = setInterval(update, 30_000);
    socket?.on('chronicle_update', update);
    socket?.on('connect', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      alive = false;
      clearInterval(timer);
      socket?.off('chronicle_update', update);
      socket?.off('connect', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [identity, loading, socket, revision]);
  const data = state?.identity === identity ? state.data : null;
  const now = useServerClock(data?.serverNow);
  const deadline = data
    ? data.current.phase === 'voting'
      ? data.current.votingEndsAt
      : data.current.endsAt
    : undefined;
  useEffect(() => {
    if (!data || deadline === undefined) return;
    const timer = setTimeout(refresh, Math.max(100, deadline - data.serverNow + 100));
    return () => clearTimeout(timer);
  }, [data, deadline, refresh]);
  const accept = (value: ChronicleCurrent) => {
    if (currentIdentity.current === identity && generation.current === accountGeneration) {
      sequence.current++;
      setState({ identity, data: value });
      setError('');
    }
  };
  return { data, now, error, refresh, accept };
}
