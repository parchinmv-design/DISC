import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { ArrowUpRight, LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Observation } from '../../../shared/types';
import { relativeDate, russianCount } from '../formatting';
import { hashtagKey } from '../../../shared/hashtags';
import { SaveButton } from './SaveButton';
import { ReportButton } from './ReportButton';
export { relativeDate } from '../formatting';
export function Avatar({
  name,
  src,
  size = 'md',
  className = '',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const hue = [...name].reduce((value, letter) => value + letter.charCodeAt(0), 0) % 5;
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={`avatar avatar-${size} avatar-color-${hue} ${className}`} aria-hidden="true">
      {src && src !== failed ? (
        <img src={src} alt="" decoding="async" onError={() => setFailed(src)} />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
export function Spinner() {
  return (
    <span className="spinner" role="status" aria-label="Загрузка">
      <LoaderCircle size={24} />
    </span>
  );
}
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {icon && <span className="empty-icon">{icon}</span>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
export function ObservationCard({
  observation,
  index = 0,
  featured = false,
  onSavedChange,
}: {
  observation: Observation;
  index?: number;
  featured?: boolean;
  onSavedChange?: (saved: boolean) => void;
}) {
  const count = Object.values(observation.reactions).reduce((sum, value) => sum + (value || 0), 0);
  return (
    <article
      className={`observation-card${featured ? ' observation-card-featured' : ''}`}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      {featured && (
        <div className="featured-kicker">
          <span className="tiny-dot" /> ОСТАНОВИТЕСЬ НА МЫСЛИ
          <span className="featured-quote" aria-hidden="true">
            “
          </span>
        </div>
      )}
      <div className="card-top">
        <Link className="author-identity" to={`/people/${observation.author_id}`}>
          <Avatar name={observation.author_name} src={observation.author_avatar_url} size="sm" />
          <span>{observation.author_name}</span>
        </Link>
        <time className="card-date" dateTime={observation.created_at}>
          {relativeDate(observation.created_at)}
        </time>
      </div>
      {(observation.pinned || observation.closed) && (
        <div>
          {observation.pinned && <span className="admin-badge">Закреплено</span>}{' '}
          {observation.closed && <span className="admin-badge">Обсуждение закрыто</span>}
        </div>
      )}
      <Link className="observation-link" to={`/observations/${observation.id}`}>
        <h3>{observation.title}</h3>
        <p>{observation.description}</p>
      </Link>
      <div className="tag-list">
        {observation.tags.map((tag) => (
          <Link className="tag" key={tag} to={`/?tag=${encodeURIComponent(tag)}`}>
            #{hashtagKey(tag)}
          </Link>
        ))}
      </div>
      <div className="card-bottom">
        <span>
          <span className="reaction-dot" />
          {russianCount(count, ['отклик', 'отклика', 'откликов'])}
          <span className="meta-divider">·</span>
          {russianCount(observation.reflexion_count, ['рефлексия', 'рефлексии', 'рефлексий'])}
        </span>
        <SaveButton id={observation.id} saved={observation.is_saved} onChange={onSavedChange} />
        <ReportButton kind="object" id={observation.id} />
        <Link
          aria-label={`Открыть: ${observation.title}`}
          to={`/observations/${observation.id}`}
          className="card-open"
        >
          <span className="card-read-label">Читать</span>
          <ArrowUpRight size={19} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CSID interface error', error, info.componentStack);
  }
  render() {
    return this.state.failed ? (
      <div className="fatal-error">
        <h1>Что-то пошло не так</h1>
        <p>Ваши данные сохранены. Попробуйте обновить страницу.</p>
        <button className="button button-primary" onClick={() => window.location.reload()}>
          Обновить страницу
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
