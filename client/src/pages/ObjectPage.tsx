import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Circle, Flame, History, Leaf, Lightbulb, Waves } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { ObservationDetail, ReactionType, Reflexion } from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { Avatar, EmptyState, Spinner } from '../components/ui';
import { hashtagKey } from '../../../shared/hashtags';
import { Discussion } from '../components/Discussion';
import { SaveButton } from '../components/SaveButton';
import { useServerClock } from '../use-chronicle';
import { chronicleDate } from '../chronicle-clock';
import { ReportButton } from '../components/ReportButton';

const reactions = [
  { type: 'aware', label: 'Осознанно', Icon: Leaf },
  { type: 'chaotic', label: 'Хаотично', Icon: Waves },
  { type: 'conceptual', label: 'Концептуально', Icon: Lightbulb },
  { type: 'monotonous', label: 'Монотонно', Icon: Circle },
  { type: 'insane', label: 'Безумно', Icon: Flame },
] as const;
const dateText = (value: string) => {
  const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Не удалось выполнить запрос. Попробуйте ещё раз.';
const mergeReflexions = (items: Reflexion[]) =>
  [...new Map(items.map((item) => [item.id, item])).values()].sort((a, b) => a.id - b.id);

export default function ObjectPage() {
  const { id } = useParams();
  const objectId = Number(id);
  const { user, socket, requireAuth } = useApp();
  const [detail, setDetail] = useState<ObservationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [reacting, setReacting] = useState(false);
  const [actionError, setActionError] = useState('');
  const viewKey = `${objectId}:${user?.id ?? 'guest'}`;
  const viewRef = useRef(viewKey);
  viewRef.current = viewKey;
  const serverNow = useServerClock(detail?.chronicle?.serverNow);
  const readOnly = Boolean(detail?.closed || (detail?.chronicle && serverNow >= detail.chronicle.endsAt));
  useEffect(() => {
    const chronicle = detail?.chronicle;
    if (!chronicle || chronicle.serverNow >= chronicle.endsAt) return;
    const timer = setTimeout(
      () => setRevision((value) => value + 1),
      chronicle.endsAt - chronicle.serverNow + 100,
    );
    return () => clearTimeout(timer);
  }, [detail?.chronicle?.serverNow, detail?.chronicle?.endsAt]);

  useEffect(() => {
    setReacting(false);
  }, [viewKey]);

  useEffect(() => {
    let alive = true;
    const queued: Reflexion[] = [];
    let latestReactions: ObservationDetail['reactions'] | undefined;
    setLoading(true);
    setError('');
    setDetail(null);
    setActionError('');
    const receiveReflexion = ({ object_id, reflexion }: { object_id: number; reflexion: Reflexion }) => {
      if (object_id !== objectId) return;
      queued.push(reflexion);
      setDetail((previous) =>
        previous && previous.id === objectId
          ? { ...previous, reflexions: mergeReflexions([...previous.reflexions, reflexion]) }
          : previous,
      );
    };
    const receiveReaction = ({
      object_id,
      reactions: counts,
    }: {
      object_id: number;
      reactions: ObservationDetail['reactions'];
    }) => {
      if (object_id !== objectId) return;
      latestReactions = counts;
      setDetail((previous) =>
        previous && previous.id === objectId ? { ...previous, reactions: counts } : previous,
      );
    };
    socket?.on('new_reflexion', receiveReflexion);
    socket?.on('reaction_update', receiveReaction);
    const reconnect = () => setRevision((value) => value + 1);
    const moderation = ({ object_id }: { object_id: number }) => {
      if (object_id === objectId) reconnect();
    };
    socket?.on('moderation_update', moderation);
    const receiveThreadReaction = ({
      object_id,
      reflexion_id,
      reactions,
    }: {
      object_id: number;
      reflexion_id: number;
      reactions: NonNullable<Reflexion['reactions']>;
    }) => {
      if (object_id !== objectId) return;
      setDetail((previous) =>
        previous
          ? {
              ...previous,
              reflexions: previous.reflexions.map((item) =>
                item.id === reflexion_id ? { ...item, reactions } : item,
              ),
            }
          : previous,
      );
    };
    socket?.on('reflexion_reaction_update', receiveThreadReaction);
    socket?.on('connect', reconnect);
    if (!Number.isSafeInteger(objectId) || objectId < 1) {
      setError('Такого наблюдения нет.');
      setLoading(false);
    } else {
      api
        .getObject(objectId)
        .then((data) => {
          if (alive)
            setDetail({
              ...data,
              reactions: latestReactions ?? data.reactions,
              reflexions: mergeReflexions([...data.reflexions, ...queued]),
            });
        })
        .catch((reason) => {
          if (alive) setError(errorText(reason));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }
    return () => {
      alive = false;
      socket?.off('new_reflexion', receiveReflexion);
      socket?.off('reaction_update', receiveReaction);
      socket?.off('connect', reconnect);
      socket?.off('moderation_update', moderation);
      socket?.off('reflexion_reaction_update', receiveThreadReaction);
    };
  }, [objectId, user?.id, socket, revision]);

  async function react(type: ReactionType) {
    if (readOnly || !requireAuth() || !detail || reacting) return;
    const actionView = viewKey;
    setReacting(true);
    setActionError('');
    try {
      const response = await api.react(objectId, detail.my_reaction === type ? null : type);
      if (viewRef.current !== actionView) return;
      setDetail((previous) => (previous?.id === objectId ? { ...previous, ...response } : previous));
    } catch (reason) {
      if (viewRef.current === actionView) setActionError(errorText(reason));
    } finally {
      if (viewRef.current === actionView) setReacting(false);
    }
  }

  if (loading) return <Spinner />;
  if (!detail)
    return (
      <EmptyState
        title="Наблюдение недоступно"
        description={error}
        action={
          <button className="button button-secondary" onClick={() => setRevision((value) => value + 1)}>
            Попробовать снова
          </button>
        }
      />
    );
  return (
    <div className="detail-layout">
      <Link className="back-link" to="/">
        <ArrowLeft size={16} /> Все наблюдения
      </Link>
      <article className="surface observation-detail">
        {detail.chronicle && (
          <div className="chronicle-detail-banner">
            <Link to="/chronicles">
              <History size={16} />
              Хроники · глава {detail.chronicle.number}
            </Link>
            <span>
              {readOnly
                ? 'Завершено · ответы и оценки сохранены'
                : `Обсуждаем до ${chronicleDate(detail.chronicle.endsAt, true)}`}
            </span>
          </div>
        )}
        <div className="eyebrow">Объект наблюдения · № {detail.id.toString().padStart(3, '0')}</div>
        <h1>{detail.title}</h1>
        <div className="author-line">
          <Avatar name={detail.author_name} src={detail.author_avatar_url} size="sm" />
          <Link to={`/people/${detail.author_id}`}>{detail.author_name}</Link>
          <span className="muted">{dateText(detail.created_at)}</span>
        </div>
        <SaveButton id={detail.id} saved={detail.is_saved} />
        <ReportButton kind="object" id={detail.id} />
        {detail.closed && (
          <p className="chronicle-readonly">
            Владелец закрыл обсуждение. Материалы и оценки сохранены для чтения.
          </p>
        )}
        <p className="detail-description">{detail.description}</p>
        {detail.tags.length > 0 && (
          <div className="tag-list">
            {detail.tags.map((tag) => (
              <Link
                className="tag"
                key={tag}
                to={detail.chronicle ? '/chronicles' : `/?tag=${encodeURIComponent(tag)}`}
              >
                #{hashtagKey(tag)}
              </Link>
            ))}
          </div>
        )}
        {detail.artifacts.length > 0 && (
          <section className="artifact-list">
            <h2 className="section-heading">Детали наблюдения</h2>
            {detail.artifacts.map((artifact, index) => (
              <div className="artifact-card" key={index}>
                <span className="artifact-number">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{artifact.title}</h3>
                  {artifact.description && <p>{artifact.description}</p>}
                </div>
              </div>
            ))}
          </section>
        )}
        <div className="reaction-section">
          <p className="eyebrow">Как это откликается вам?</p>
          <div className="reaction-bar">
            {reactions.map(({ type, label, Icon }) => (
              <button
                className={`reaction-button ${detail.my_reaction === type ? 'is-active' : ''}`}
                key={type}
                aria-pressed={detail.my_reaction === type}
                disabled={readOnly || reacting}
                onClick={() => void react(type)}
              >
                <Icon size={16} />
                <span>{label}</span>
                <span>{detail.reactions[type] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>
      </article>
      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}
      <Discussion
        key={viewKey}
        objectId={objectId}
        authorId={detail.author_id}
        items={detail.reflexions}
        readOnly={readOnly}
        onChange={(reflexion) =>
          setDetail((previous) =>
            previous
              ? { ...previous, reflexions: mergeReflexions([...previous.reflexions, reflexion]) }
              : previous,
          )
        }
      />
    </div>
  );
}
