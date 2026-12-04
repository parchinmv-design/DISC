import { useEffect, useState } from 'react';
import { Check, Lightbulb } from 'lucide-react';
import type { TopicSuggestionWindow } from '../../../shared/chronicles';
import { api } from '../api';
import { ActionDialog } from './ActionDialog';
import { useServerClock } from '../use-chronicle';

export function TopicSuggestion() {
  const [state, setState] = useState<TopicSuggestionWindow | null>(null);
  const [revision, refresh] = useState(0);
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [title, setTitle] = useState(''),
    [description, setDescription] = useState('');
  const now = useServerClock(state?.serverNow);
  useEffect(() => {
    let active = true;
    api
      .getTopicSuggestion()
      .then((value) => {
        if (active) {
          setState(value);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  useEffect(() => {
    if (!state) return;
    const deadline = state.serverNow < state.opensAt ? state.opensAt : state.closesAt;
    const timer = setTimeout(() => refresh((v) => v + 1), Math.max(100, deadline - state.serverNow + 100));
    return () => clearTimeout(timer);
  }, [state]);
  const allowed = !!state && now >= state.opensAt && now < state.closesAt && !state.suggestion;
  return (
    <div className="topic-suggestion">
      <button className="text-link" disabled={!allowed} onClick={() => setOpen(true)}>
        {state?.suggestion ? <Check size={15} /> : <Lightbulb size={15} />}
        {state?.suggestion ? 'Тема предложена' : 'Предложить тему недели'}
      </button>
      <span className="field-hint">
        {state?.suggestion
          ? state.suggestion.title
          : state && now < state.opensAt
            ? 'Приём предложений откроется после голосования'
            : 'Необязательно · одна тема в неделю, во время обсуждения'}
      </span>
      {error && !open && (
        <span role="alert" className="form-error">
          {error} <button onClick={() => refresh((v) => v + 1)}>Повторить</button>
        </span>
      )}
      {open && (
        <ActionDialog title="Предложить тему недели" busy={busy} onClose={() => setOpen(false)}>
          <form
            className="admin-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              setBusy(true);
              setError('');
              try {
                await api.suggestTopic({ title, description });
                setOpen(false);
                refresh((v) => v + 1);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Не удалось отправить тему');
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className="field-hint">
              Владелец рассмотрит предложение для будущих голосований. Включение темы в голосование не
              гарантируется.
            </p>
            <label>
              Тема
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                minLength={3}
                maxLength={160}
                required
                disabled={busy}
              />
            </label>
            <label>
              Какой вопрос вы хотите обсудить?
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                required
                rows={4}
                disabled={busy}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="button button-primary" disabled={busy || !allowed}>
              {busy ? 'Отправляем…' : 'Отправить предложение'}
            </button>
          </form>
        </ActionDialog>
      )}
    </div>
  );
}
