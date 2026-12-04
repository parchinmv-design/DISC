import { useEffect, useRef, useState } from 'react';
import { Bookmark, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { LibraryEntry, LibrarySection } from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { EmptyState, ObservationCard, Spinner } from './ui';
import { relativeDate } from '../formatting';

export function LibraryPanel({ section }: { section: LibrarySection }) {
  const { user } = useApp();
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const offset = useRef(0);
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    let active = true;
    setItems([]);
    setLoading(true);
    setError('');
    setBusy(false);
    offset.current = 0;
    api
      .getLibrary(section)
      .then((data) => {
        if (active) {
          setItems(data.items);
          setHasMore(data.hasMore);
          offset.current = data.items.length;
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (generation.current === current) generation.current++;
    };
  }, [section, user?.id, revision]);
  async function more() {
    if (busy) return;
    const current = generation.current;
    setBusy(true);
    setError('');
    try {
      const data = await api.getLibrary(section, offset.current);
      if (current !== generation.current) return;
      setItems((previous) => [
        ...new Map(
          [...previous, ...data.items].map((item) => [
            `${item.kind}:${item.kind === 'observation' ? item.observation.id : item.reflexion.id}`,
            item,
          ]),
        ).values(),
      ]);
      offset.current += data.items.length;
      setHasMore(data.hasMore);
    } catch (e) {
      if (current === generation.current)
        setError(e instanceof Error ? e.message : 'Не удалось загрузить записи.');
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  if (loading) return <Spinner />;
  return (
    <section
      className="library-panel"
      aria-label={
        section === 'saved'
          ? 'Сохранённые наблюдения'
          : section === 'aware'
            ? 'Оценки осознанно'
            : 'Оценки хаотично'
      }
    >
      <p className="private-library-note">
        <LockKeyhole size={14} />
        Этот раздел виден только вам
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}{' '}
          <button className="text-link" onClick={() => setRevision((n) => n + 1)}>
            Повторить
          </button>
        </p>
      )}
      {!items.length && !error && (
        <EmptyState
          icon={<Bookmark size={24} />}
          title={section === 'saved' ? 'Соберите то, что откликается' : 'Здесь появятся ваши оценки'}
          description={
            section === 'saved'
              ? 'Нажмите на закладку у наблюдения, чтобы вернуться к нему позже.'
              : 'Наблюдения и ответы, которые вы оценили, будут здесь.'
          }
        />
      )}
      <div className="library-items">
        {items.map((entry) =>
          entry.kind === 'observation' ? (
            <ObservationCard
              key={`o${entry.observation.id}`}
              observation={entry.observation}
              onSavedChange={() => {
                if (section === 'saved') setRevision((n) => n + 1);
              }}
            />
          ) : (
            <article className="surface library-reflexion" key={`r${entry.reflexion.id}`}>
              <span className="eyebrow">Рефлексия · {relativeDate(entry.activity_at)}</span>
              <Link to={`/observations/${entry.reflexion.object_id}#reflexion-${entry.reflexion.id}`}>
                <h3>{entry.reflexion.object_title}</h3>
                <p className="reflexion-content">{entry.reflexion.content}</p>
                <span className="text-link">К обсуждению →</span>
              </Link>
            </article>
          ),
        )}
      </div>
      {hasMore && (
        <button className="button button-secondary load-more" disabled={busy} onClick={() => void more()}>
          {busy ? 'Загружаем…' : 'Показать ещё'}
        </button>
      )}
    </section>
  );
}
