import { useLayoutEffect, useRef } from 'react';
import { ChevronUp, CornerDownRight, Send } from 'lucide-react';
import type { ReflexionDraft } from './use-reflexion-drafts';
import { Link } from 'react-router-dom';

export function ReflexionComposer({
  id,
  draft,
  onChange,
  onSubmit,
  replyTo,
  onHide,
}: {
  id: string;
  draft: ReflexionDraft;
  onChange: (content: string) => void;
  onSubmit: () => void;
  replyTo?: string;
  onHide?: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const { content, busy, error } = draft;
  useLayoutEffect(() => {
    if (!replyTo || !input.current) return;
    input.current.style.height = 'auto';
    input.current.style.height = `${input.current.scrollHeight}px`;
  }, [content, replyTo]);
  return (
    <form
      className={`thread-composer ${replyTo ? 'inline-reply-composer' : ''}`}
      aria-label={replyTo ? `Ответ для ${replyTo}` : 'Новая рефлексия'}
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      onKeyDown={(event) => {
        if (onHide && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onHide();
        }
      }}
    >
      <label className={replyTo ? 'reply-target' : 'sr-only'} htmlFor={id}>
        {replyTo ? (
          <>
            <CornerDownRight size={14} aria-hidden="true" />
            <span>
              Ответ для <strong>{replyTo}</strong>
            </span>
          </>
        ) : (
          'Ваша рефлексия'
        )}
      </label>
      <textarea
        ref={input}
        id={id}
        rows={2}
        maxLength={1000}
        value={content}
        disabled={busy}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-count ${id}-rules${error ? ` ${id}-error` : ''}`}
        onChange={(event) => onChange(event.target.value)}
        placeholder={replyTo ? 'Продолжите разговор…' : 'Поделитесь своим взглядом…'}
      />
      <p className="composer-guidance" id={`${id}-rules`}>
        Без нецензурной лексики и личных нападок ·{' '}
        <Link to="/rules" target="_blank">
          Правила CSID
        </Link>
      </p>
      {error && (
        <p className="form-error composer-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
      <div className="composer-footer">
        {onHide && (
          <button type="button" className="thread-hide" onClick={onHide}>
            <ChevronUp size={14} aria-hidden="true" />
            Скрыть
          </button>
        )}
        <span className="field-hint" id={`${id}-count`}>
          {content.length} / 1000
        </span>
        <button className="button button-primary" disabled={busy || !content.trim()}>
          <Send size={15} aria-hidden="true" />
          {busy ? 'Отправляем…' : replyTo ? 'Ответить' : 'Опубликовать'}
        </button>
      </div>
    </form>
  );
}
