import { useState } from 'react';
import { adminApi } from '../api';
import { ActionDialog } from './ActionDialog';

export interface AdminActionSpec {
  title: string;
  target: string;
  path: string;
  method: 'PATCH' | 'PUT' | 'DELETE';
  body?: Record<string, unknown>;
  kind?: 'remove' | 'restrict' | 'resolve' | 'reason';
}
export function AdminAction({
  action,
  onClose,
  onSaved,
  onError,
}: {
  action: AdminActionSpec;
  onClose: () => void;
  onSaved: () => void;
  onError: (e: unknown) => void;
}) {
  const [reason, setReason] = useState(''),
    [confirmation, setConfirmation] = useState(''),
    [duration, setDuration] = useState('1'),
    [custom, setCustom] = useState(''),
    [kind, setKind] = useState('blocked'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <ActionDialog title={action.title} onClose={onClose} busy={busy}>
      <form
        className="admin-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          try {
            const until =
              duration === 'forever'
                ? null
                : new Date(
                    duration === 'custom' ? custom : Date.now() + Number(duration) * 86_400_000,
                  ).toISOString();
            await adminApi.change(action.path, action.method, {
              ...action.body,
              ...(action.kind === 'resolve' ? { resolution: reason } : { reason }),
              ...(action.kind === 'remove' ? { confirmation } : {}),
              ...(action.kind === 'restrict' ? { kind, until } : {}),
            });
            onSaved();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Не удалось выполнить действие.');
            onError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="admin-action-target">{action.target}</p>
        {action.kind === 'remove' && (
          <p className="admin-danger-note">
            Удаление необратимо.{' '}
            {action.path.startsWith('/objects/')
              ? 'Все ответы, оценки и сохранения этой публикации также будут удалены.'
              : 'Текст и оценки комментария будут удалены. Ответы других людей сохранятся.'}
          </p>
        )}
        {action.kind === 'restrict' && (
          <>
            <label>
              Ограничение
              <select value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy}>
                <option value="blocked">Полная блокировка аккаунта</option>
                <option value="publishing">Запрет публикаций и оценок</option>
              </select>
            </label>
            <label>
              Срок
              <select value={duration} onChange={(e) => setDuration(e.target.value)} disabled={busy}>
                <option value="1">На сутки</option>
                <option value="7">На 7 дней</option>
                <option value="30">На 30 дней</option>
                <option value="forever">Навсегда, до ручного снятия</option>
                <option value="custom">До выбранной даты</option>
              </select>
            </label>
            {duration === 'custom' && (
              <label>
                Дата и время по вашему часовому поясу
                <input
                  type="datetime-local"
                  required
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  disabled={busy}
                />
              </label>
            )}
          </>
        )}
        <label>
          {action.kind === 'resolve' ? 'Результат рассмотрения' : 'Причина действия'}
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            minLength={3}
            maxLength={500}
            rows={3}
            required
            disabled={busy}
          />
        </label>
        {action.kind === 'remove' && (
          <label>
            Для подтверждения введите УДАЛИТЬ
            <input
              autoComplete="off"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              required
              disabled={busy}
            />
          </label>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="admin-form-actions">
          <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            className={'button ' + (action.kind === 'remove' ? 'admin-danger-button' : 'button-primary')}
            disabled={busy || (action.kind === 'remove' && confirmation !== 'УДАЛИТЬ')}
          >
            {busy ? 'Выполняем…' : action.title}
          </button>
        </div>
      </form>
    </ActionDialog>
  );
}
