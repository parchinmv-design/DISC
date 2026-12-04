import { useEffect, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../app-context';

export function SaveButton({
  id,
  saved = false,
  onChange,
}: {
  id: number;
  saved?: boolean;
  onChange?: (saved: boolean) => void;
}) {
  const { user, requireAuth, notify } = useApp();
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setValue(saved);
    setBusy(false);
    return () => {
      generation.current++;
    };
  }, [id, user?.id, saved]);
  async function toggle() {
    if (busy || !requireAuth()) return;
    const current = generation.current;
    setBusy(true);
    try {
      const result = await api.saveObject(id, !value);
      if (generation.current !== current) return;
      setValue(result.is_saved);
      onChange?.(result.is_saved);
    } catch (error) {
      if (generation.current === current)
        notify(error instanceof Error ? error.message : 'Не удалось сохранить наблюдение.', 'error');
    } finally {
      if (generation.current === current) setBusy(false);
    }
  }
  return (
    <button
      className={`save-button ${value ? 'is-saved' : ''}`}
      aria-label={value ? 'Убрать из сохранённого' : 'Сохранить наблюдение'}
      title={value ? 'Сохранено' : 'Сохранить'}
      aria-pressed={value}
      disabled={busy}
      onClick={() => void toggle()}
    >
      {value ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
      <span className="save-label">{value ? 'Сохранено' : 'Сохранить'}</span>
    </button>
  );
}
