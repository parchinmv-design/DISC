import { useEffect, useState } from 'react';
import type { TopicSuggestion, ChronicleTopic } from '../../../shared/chronicles';
import type { AdminPage } from '../../../shared/admin';
import { adminApi } from '../api';
import { adminDate } from './AdminRows';

export function TopicSuggestionQueue({
  onChoose,
  onError,
}: {
  onChoose: (topic: ChronicleTopic, index: number) => void;
  onError: (e: unknown) => void;
}) {
  const [page, setPage] = useState<AdminPage<TopicSuggestion> | null>(null),
    [offset, setOffset] = useState(0),
    [revision, refresh] = useState(0);
  const [status, setStatus] = useState('new'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<{ id: string; index: number } | null>(null);
  useEffect(() => {
    let active = true;
    setPage(null);
    setError('');
    adminApi
      .get<AdminPage<TopicSuggestion>>(`/topic-suggestions?offset=${offset}&status=${status}`)
      .then((v) => {
        if (active) setPage(v);
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          onError(e);
        }
      });
    return () => {
      active = false;
    };
  }, [offset, status, revision]);
  return (
    <section className="suggestion-queue">
      <div className="section-title-row">
        <h2>Темы от участников</h2>
        <select
          aria-label="Статус предложений"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="new">Новые</option>
          <option value="reviewed">Рассмотренные</option>
        </select>
      </div>
      <p className="admin-note">
        Выберите, какой из пяти вариантов заменить предложением. Затем сохраните план выше.
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}{' '}
          <button type="button" onClick={() => refresh((v) => v + 1)}>
            Повторить
          </button>
        </p>
      )}
      {!error && !page && <p role="status">Загружаем предложения…</p>}
      {page?.items.map((item) => (
        <article className="suggestion-item" key={item.id}>
          <small>
            {item.username} · {adminDate(item.created_at)}
          </small>
          <h3>{item.title}</h3>
          <p>{item.description}</p>
          <div className="settings-actions">
            <label className="suggestion-picker">
              Использовать как
              <select
                aria-label={`Место в голосовании для «${item.title}»`}
                value={chosen?.id === item.id ? chosen.index : ''}
                onChange={(e) => {
                  const index = Number(e.target.value);
                  onChoose(item, index);
                  setChosen({ id: item.id, index });
                }}
              >
                <option value="" disabled>
                  Выберите тему
                </option>
                {[0, 1, 2, 3, 4].map((i) => (
                  <option value={i} key={i}>
                    Тема {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await adminApi.change(`/topic-suggestions/${item.id}`, 'PATCH', {
                    status: status === 'new' ? 'reviewed' : 'new',
                  });
                  refresh((v) => v + 1);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Не удалось сохранить');
                  onError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {status === 'new' ? 'Отметить рассмотренной' : 'Вернуть в новые'}
            </button>
          </div>
          {chosen?.id === item.id && (
            <p role="status" className="field-hint">
              Подставлено в тему {chosen.index + 1}. Сохраните план выше, чтобы включить предложение в
              голосование.
            </p>
          )}
        </article>
      ))}
      {page && !page.items.length && <p className="admin-note">Предложений пока нет</p>}
      {page && (
        <div className="admin-pagination">
          <span>Всего: {page.total}</span>
          <div>
            <button
              type="button"
              className="button button-secondary"
              disabled={!offset}
              onClick={() => setOffset((v) => Math.max(0, v - 20))}
            >
              Назад
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={offset + 20 >= page.total}
              onClick={() => setOffset((v) => v + 20)}
            >
              Далее
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
