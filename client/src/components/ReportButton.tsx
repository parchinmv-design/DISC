import { useState } from 'react';
import { Flag } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../app-context';
import { ActionDialog } from './ActionDialog';

export function ReportButton({ kind, id }: { kind: 'object' | 'reflexion' | 'user'; id: number }) {
  const { requireAuth, notify } = useApp();
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState('Спам'),
    [details, setDetails] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        className="report-button"
        aria-label="Пожаловаться"
        title="Пожаловаться"
        onClick={() => {
          if (requireAuth()) {
            setError('');
            setOpen(true);
          }
        }}
      >
        <Flag size={14} />
        <span>Пожаловаться</span>
      </button>
      {open && (
        <ActionDialog title="Сообщить о нарушении" onClose={() => setOpen(false)} busy={busy}>
          <form
            className="admin-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              setError('');
              try {
                await api.report(kind, id, reason, details);
                setOpen(false);
                setDetails('');
                notify('Жалоба отправлена владельцу сайта.', 'success');
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Не удалось отправить жалобу.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className="muted">Жалобу увидит владелец CSID. Другие участники её не увидят.</p>
            <label>
              Причина
              <select value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)}>
                {['Спам', 'Оскорбления', 'Опасный контент', 'Нарушение приватности', 'Другое'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Подробности <span className="muted">необязательно</span>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={1000}
                rows={4}
                disabled={busy}
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="admin-form-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Отмена
              </button>
              <button className="button button-primary" disabled={busy}>
                {busy ? 'Отправляем…' : 'Отправить жалобу'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}
    </>
  );
}
