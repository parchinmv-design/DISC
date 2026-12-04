import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, Crop, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../app-context';
import { Avatar } from './ui';
import { AvatarCropper } from './AvatarCropper';

export function AvatarSettings() {
  const { user, updateUser } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [cropSource, setCropSource] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!user) return null;
  function choose(value: File | undefined) {
    if (!value) return;
    setStatus('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(value.type)) {
      setError('Выберите изображение JPEG, PNG или WebP.');
      return;
    }
    if (value.size > 5 * 1024 * 1024) {
      setError('Размер файла не должен превышать 5 МБ.');
      return;
    }
    setError('');
    setCropSource(value);
  }
  async function save(event?: FormEvent, remove = false) {
    event?.preventDefault();
    if (busy || (!remove && !file)) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const account = remove ? await api.removeAvatar() : await api.uploadAvatar(file!);
      updateUser(account);
      if (alive.current) {
        setFile(null);
        setStatus(remove ? 'Аватарка удалена.' : 'Аватарка обновлена.');
      }
    } catch (reason) {
      if (alive.current)
        setError(
          reason instanceof Error ? reason.message : 'Не удалось сохранить аватарку. Попробуйте ещё раз.',
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <form className="surface settings-panel avatar-settings" onSubmit={(event) => void save(event)}>
      <div className="avatar-settings-heading">
        <div className="avatar-preview">
          <Avatar name={user.username} src={preview || user.avatar_url} size="lg" />
          <span className="avatar-camera" aria-hidden="true">
            <Camera size={15} />
          </span>
        </div>
        <div>
          <h2>Аватарка</h2>
          <p className="field-hint" id="avatar-hint">
            Ваше фото в профиле, наблюдениях и диалогах. JPEG, PNG или WebP до 5 МБ. Изображение обрезается по
            выбранной вами области.
          </p>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        aria-label="Изображение для аватарки"
        aria-describedby="avatar-hint"
        disabled={busy}
        onChange={(event) => {
          choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <div className="avatar-settings-actions">
        {(file || user.avatar_url) && (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={async () => {
              if (file) {
                setCropSource(file);
                return;
              }
              setBusy(true);
              setError('');
              try {
                const response = await fetch(user.avatar_url!);
                if (!response.ok) throw new Error('Не удалось загрузить аватарку');
                const blob = await response.blob();
                if (alive.current) setCropSource(new File([blob], 'avatar.webp', { type: blob.type }));
              } catch (e) {
                if (alive.current) setError(e instanceof Error ? e.message : 'Не удалось открыть фото');
              } finally {
                if (alive.current) setBusy(false);
              }
            }}
          >
            <Crop size={16} />
            Обрезать фото
          </button>
        )}
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Upload size={16} />
          {file ? 'Выбрать другое фото' : 'Выбрать фото'}
        </button>
        {file && (
          <>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Сохраняем…' : 'Сохранить аватарку'}
            </button>
            <button
              type="button"
              className="button button-ghost"
              disabled={busy}
              onClick={() => {
                setFile(null);
                setError('');
              }}
            >
              Отмена
            </button>
          </>
        )}
        {user.avatar_url && !file && (
          <button
            type="button"
            className="button button-ghost"
            disabled={busy}
            onClick={() => void save(undefined, true)}
          >
            <Trash2 size={15} />
            {busy ? 'Удаляем…' : 'Убрать аватарку'}
          </button>
        )}
      </div>
      {file && (
        <p className="field-hint avatar-file-name">
          {file.name} · Предпросмотр. Сохраните, чтобы обновить аватарку.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="field-hint" role="status">
          {status}
        </p>
      )}
      {cropSource && (
        <AvatarCropper
          file={cropSource}
          onClose={() => setCropSource(null)}
          onApply={(value) => {
            setFile(value);
            setCropSource(null);
          }}
        />
      )}
    </form>
  );
}
