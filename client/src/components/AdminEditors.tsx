import { useState } from 'react';
import { TopicSuggestionQueue } from './TopicSuggestionQueue';
import * as Switch from '@radix-ui/react-switch';
import type { Announcement } from '../../../shared/admin';
import type { ChronicleManagement } from '../../../shared/chronicles';
import { adminApi } from '../api';
import { adminDate } from './AdminRows';

export function AnnouncementEditor({
  initial,
  onSaved,
  onError,
}: {
  initial: Announcement;
  onSaved: () => void;
  onError: (e: unknown) => void;
}) {
  const [draft, setDraft] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <form
      className="admin-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await adminApi.change('/announcement', 'PATCH', draft);
          onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Не удалось сохранить.');
          onError(e);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Объявление для сообщества</h2>
      <p className="admin-note">
        Показывается над страницами сайта всем посетителям. Текст сохраняется и при выключенном объявлении.
      </p>
      <label>
        Заголовок
        <input
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          maxLength={80}
          required={draft.active}
          disabled={busy}
        />
      </label>
      <label>
        Текст
        <textarea
          rows={5}
          value={draft.body}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          maxLength={1000}
          required={draft.active}
          disabled={busy}
        />
      </label>
      <label className="admin-check">
        <Switch.Root
          className="privacy-switch"
          checked={draft.active}
          onCheckedChange={(active) => setDraft({ ...draft, active })}
          disabled={busy}
          aria-label="Показывать объявление"
        >
          <Switch.Thumb className="privacy-switch-thumb" />
        </Switch.Root>
        Показывать объявление
      </label>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="admin-form-actions">
        <button className="button button-primary" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить объявление'}
        </button>
      </div>
    </form>
  );
}
export function ChronicleEditor({
  initial,
  onSaved,
  onError,
}: {
  initial: ChronicleManagement;
  onSaved: () => void;
  onError: (e: unknown) => void;
}) {
  const [topics, setTopics] = useState(initial.topics),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <div>
      <form
        className="admin-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await adminApi.change('/chronicles', 'PATCH', { version: initial.version, topics });
            onSaved();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Не удалось сохранить.');
            onError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <h2>Пять тем следующей недели</h2>
          <p className="admin-note">
            Голосование начнётся {adminDate(initial.nextStartsAt)}. Текущая неделя продолжится без изменений.
            При равенстве голосов побеждает тема выше в списке.
          </p>
        </div>
        {topics.map((topic, index) => (
          <section className="admin-topic" key={index}>
            <h3>Тема {index + 1}</h3>
            <label>
              Название
              <input
                value={topic.title}
                maxLength={160}
                required
                disabled={busy}
                onChange={(e) =>
                  setTopics(topics.map((v, i) => (i === index ? { ...v, title: e.target.value } : v)))
                }
              />
            </label>
            <label>
              Вопрос для обсуждения
              <textarea
                rows={3}
                value={topic.description}
                maxLength={1000}
                required
                disabled={busy}
                onChange={(e) =>
                  setTopics(topics.map((v, i) => (i === index ? { ...v, description: e.target.value } : v)))
                }
              />
            </label>
          </section>
        ))}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="admin-form-actions">
          <button className="button button-primary" disabled={busy}>
            {busy ? 'Сохраняем…' : 'Сохранить темы'}
          </button>
        </div>
      </form>
      <TopicSuggestionQueue
        onError={onError}
        onChoose={(topic, index) => {
          setTopics((previous) =>
            previous.map((value, i) =>
              i === index ? { title: topic.title, description: topic.description } : value,
            ),
          );
        }}
      />
    </div>
  );
}
