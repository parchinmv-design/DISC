import { useEffect, useRef, useState } from 'react';
import type { Reflexion } from '../../../shared/types';
import { api } from '../api';

export type ReflexionDraft = { content: string; busy: boolean; error: string };
const emptyDraft: ReflexionDraft = { content: '', busy: false, error: '' };

/** A separate draft per parent keeps an unfinished reply out of other conversations. */
export function useReflexionDrafts(
  objectId: number,
  requireAuth: () => boolean,
  onChange: (item: Reflexion) => void,
) {
  const [drafts, setDrafts] = useState<Record<number, ReflexionDraft>>({});
  const pending = useRef(new Set<number>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function update(key: number, patch: Partial<ReflexionDraft>) {
    setDrafts((previous) => ({ ...previous, [key]: { ...(previous[key] ?? emptyDraft), ...patch } }));
  }
  async function submit(parentId = 0) {
    const content = drafts[parentId]?.content.trim();
    if (!content || !requireAuth() || pending.current.has(parentId)) return false;
    pending.current.add(parentId);
    update(parentId, { busy: true, error: '' });
    try {
      const result = await api.addReflexion(objectId, content, parentId || undefined);
      if (!alive.current) return false;
      onChange(result);
      update(parentId, emptyDraft);
      return true;
    } catch (error) {
      if (alive.current)
        update(parentId, { error: error instanceof Error ? error.message : 'Не удалось отправить ответ.' });
      return false;
    } finally {
      pending.current.delete(parentId);
      if (alive.current) update(parentId, { busy: false });
    }
  }
  return {
    draft: (key = 0) => drafts[key] ?? emptyDraft,
    setContent: (key: number, content: string) => update(key, { content }),
    submit,
  };
}
