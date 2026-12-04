import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  Feather,
  Plus,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { Observation } from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { EmptyState, ObservationCard } from '../components/ui';
import { fetchWindow } from '../feed-window';
import { HashtagExplorer } from '../components/Hashtags';
import { Avatar } from '../components/ui';
import { ChronicleSpotlight } from '../components/ChronicleSpotlight';

export default function FeedPage() {
  const { user, socket, requireAuth, notify } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tag = params.get('tag') || '';
  const query = params.get('q') || '';
  const [sort, setSort] = useState('created_at');
  useEffect(() => {
    if (!user && sort === 'recommended') setSort('created_at');
  }, [user, sort]);
  const [objects, setObjects] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState('Что вы заметили сегодня, мимо чего раньше проходили?');
  const [randomLoading, setRandomLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadedCount = useRef(12);
  const loadedFilter = useRef<string | null>(null);
  const refreshFilter = useRef<string | null>(null);
  const refreshing = useRef(false);
  const paging = useRef(false);
  const reactionOverrides = useRef(new Map<number, Observation['reactions']>());
  const [refreshingFeed, setRefreshingFeed] = useState(false);
  const requestVersion = useRef(0);
  const filterKey = `${query}\0${tag}\0${sort}\0${user?.id ?? ''}`;
  const currentFilter = useRef(filterKey);
  currentFilter.current = filterKey;
  const setQuery = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  };
  const filtersFor = (limit: number, offset: number) => {
    const filters = new URLSearchParams({ sort, limit: String(limit), offset: String(offset) });
    if (query.trim()) filters.set('q', query.trim());
    if (tag) filters.set('tag', tag);
    return filters.toString();
  };
  useEffect(() => {
    let active = true;
    api
      .getDailyPrompt()
      .then((data) => {
        if (active) setPrompt(data.prompt);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    const version = ++requestVersion.current;
    const sameFilter = refreshFilter.current === filterKey;
    const hasWindow = sameFilter && loadedFilter.current === filterKey;
    refreshFilter.current = filterKey;
    if (!sameFilter) {
      loadedCount.current = 12;
      loadedFilter.current = null;
      setObjects([]);
      setHasMore(false);
    }
    const size = loadedCount.current;
    refreshing.current = true;
    paging.current = false;
    reactionOverrides.current.clear();
    setLoading(!hasWindow);
    setRefreshingFeed(true);
    setLoadingMore(false);
    setError('');
    const isCurrent = () =>
      active && version === requestVersion.current && currentFilter.current === filterKey;
    const timer = setTimeout(
      () => {
        fetchWindow(size, (limit, offset) => api.searchObjects(filtersFor(limit, offset)), isCurrent)
          .then((result) => {
            if (!result || !isCurrent()) return;
            const items = result.items.map((item) => ({
              ...item,
              reactions: reactionOverrides.current.get(item.id) ?? item.reactions,
            }));
            setObjects([...new Map(items.map((item) => [item.id, item])).values()]);
            loadedCount.current = Math.max(12, result.items.length);
            loadedFilter.current = filterKey;
            setHasMore(result.hasMore);
          })
          .catch((reason) => {
            if (!isCurrent()) return;
            const message = reason instanceof Error ? reason.message : 'Не удалось обновить наблюдения.';
            if (hasWindow) notify(message, 'error');
            else setError(message);
          })
          .finally(() => {
            if (isCurrent()) {
              refreshing.current = false;
              setRefreshingFeed(false);
              setLoading(false);
            }
          });
      },
      !sameFilter && query ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
      if (version === requestVersion.current) requestVersion.current++;
    };
  }, [query, tag, sort, revision, user?.id]);
  const loadMore = async () => {
    if (paging.current || refreshing.current || loading || !hasMore || loadedFilter.current !== filterKey)
      return;
    paging.current = true;
    setLoadingMore(true);
    const key = filterKey;
    const version = requestVersion.current;
    const offset = loadedCount.current;
    try {
      const data = await api.searchObjects(filtersFor(12, offset));
      if (currentFilter.current !== key || version !== requestVersion.current) return;
      const updated = data.map((item) => ({
        ...item,
        reactions: reactionOverrides.current.get(item.id) ?? item.reactions,
      }));
      setObjects((items) => [...new Map([...items, ...updated].map((item) => [item.id, item])).values()]);
      loadedCount.current = offset + data.length;
      setHasMore(data.length === 12);
    } catch (error) {
      if (currentFilter.current === key && version === requestVersion.current)
        notify((error as Error).message, 'error');
    } finally {
      if (currentFilter.current === key && version === requestVersion.current) {
        paging.current = false;
        setLoadingMore(false);
      }
    }
  };
  useEffect(() => {
    if (!socket) return;
    const refresh = () => setRevision((value) => value + 1);
    const react = ({ object_id, reactions }: { object_id: number; reactions: Observation['reactions'] }) => {
      reactionOverrides.current.set(object_id, reactions);
      setObjects((items) => items.map((item) => (item.id === object_id ? { ...item, reactions } : item)));
      if (sort === 'reactions') refresh();
    };
    socket.on('new_object', refresh);
    socket.on('moderation_update', refresh);
    socket.on('new_reflexion', refresh);
    socket.on('reaction_update', react);
    return () => {
      socket.off('new_object', refresh);
      socket.off('moderation_update', refresh);
      socket.off('new_reflexion', refresh);
      socket.off('reaction_update', react);
    };
  }, [socket, sort]);
  const chooseTag = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('tag', value);
    else next.delete('tag');
    setParams(next);
  };
  const random = async () => {
    setRandomLoading(true);
    try {
      const object = await api.getRandomObject();
      navigate(`/observations/${object.id}`);
    } catch (error) {
      notify((error as Error).message, 'error');
    } finally {
      setRandomLoading(false);
    }
  };
  const create = () => {
    if (requireAuth()) navigate('/create');
  };
  return (
    <div className="feed-page page-enter">
      {!user && (
        <section className="community-intro">
          <div>
            <span className="eyebrow">ЗАМЕЧАТЬ БОЛЬШЕ</span>
            <h2>У каждой мысли есть собеседник</h2>
            <p>Наблюдения о жизни и разговоры в философском ключе.</p>
          </div>
          <button className="button button-primary" onClick={create}>
            Присоединиться <ArrowRight size={16} />
          </button>
        </section>
      )}
      <div className="feed-layout">
        <section className="feed-main" aria-busy={refreshingFeed}>
          <div className="feed-heading">
            <div>
              <h1>Наблюдения</h1>
              <p className="feed-subtitle">Обычные вещи. Неочевидные мысли.</p>
            </div>
            <button
              className="text-button random-link"
              onClick={random}
              disabled={randomLoading}
              aria-label={randomLoading ? 'Ищем случайное наблюдение' : 'Открыть случайное наблюдение'}
              title="Случайное наблюдение"
            >
              <Shuffle size={16} />
              <span>{randomLoading ? 'Ищем…' : 'Удивите меня'}</span>
            </button>
          </div>
          <ChronicleSpotlight />
          <Link className="feed-rules-link" to="/rules">
            <BookOpen size={17} aria-hidden="true" />
            <span>
              <strong>Правила сообщества</strong>
              <small>Коротко о том, как мы поддерживаем уважительный разговор</small>
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          {user && (
            <button className="feed-compose" onClick={create}>
              <Avatar name={user.username} src={user.avatar_url} size="sm" />
              <span>Что вы заметили сегодня?</span>
              <Plus size={19} />
            </button>
          )}
          <div className="feed-toolbar">
            <label className="search-box">
              <Search size={18} />
              <span className="sr-only">Поиск наблюдений</span>
              <input
                placeholder="Что вас интересует?"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button aria-label="Очистить поиск" onClick={() => setQuery('')}>
                  <X size={16} />
                </button>
              )}
            </label>
            <label className="sort-control" title="Сортировка наблюдений">
              <SlidersHorizontal size={16} />
              <span className="sr-only">Сортировка наблюдений</span>
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                {user && <option value="recommended">Для вас</option>}
                <option value="created_at">Сначала новые</option>
                <option value="reflexion_count">Больше рефлексий</option>
                <option value="reactions">Больше откликов</option>
              </select>
              <ArrowDown size={13} />
            </label>
          </div>
          {sort === 'recommended' && (
            <p className="field-hint">
              На основе ваших интересов, сохранений и оценок. Среди последних 1000 наблюдений.
            </p>
          )}
          <HashtagExplorer selected={tag} onChoose={chooseTag} revision={revision} />
          {error ? (
            <EmptyState
              icon={<Compass size={30} />}
              title="Не получилось загрузить наблюдения"
              description={error}
              action={
                <button className="button button-secondary" onClick={() => setRevision((value) => value + 1)}>
                  Попробовать ещё раз
                </button>
              }
            />
          ) : loading ? (
            <div className="observations-grid" aria-label="Загрузка наблюдений">
              {[0, 1, 2, 3].map((index) => (
                <div className="skeleton-card" key={index}>
                  <div />
                  <div />
                  <div />
                  <div />
                </div>
              ))}
            </div>
          ) : objects.length ? (
            <>
              <div className="observations-grid">
                {objects.map((observation, index) => (
                  <ObservationCard observation={observation} index={index} key={observation.id} />
                ))}
              </div>
              {hasMore && (
                <button
                  className="load-more button button-secondary"
                  disabled={loadingMore || refreshingFeed}
                  onClick={() => void loadMore()}
                >
                  {loadingMore ? 'Загружаем…' : 'Ещё наблюдения'} <ArrowDown size={16} />
                </button>
              )}
              <p className="feed-end">
                <span />
                Каждое наблюдение — новый угол зрения
                <span />
              </p>
            </>
          ) : (
            <EmptyState
              icon={<Feather size={32} />}
              title={query || tag ? 'Пока ничего не нашлось' : 'Всё начинается с вашего взгляда'}
              description={
                query || tag
                  ? 'Попробуйте другую тему или измените запрос.'
                  : 'Опишите момент, мысль или вопрос, который остался с вами.'
              }
              action={
                query || tag ? (
                  <button className="button button-secondary" onClick={() => setParams({})}>
                    Сбросить фильтры
                  </button>
                ) : (
                  <button className="button button-primary" onClick={create}>
                    Создать наблюдение <Plus size={17} />
                  </button>
                )
              }
            />
          )}
        </section>
        <aside className="feed-aside">
          <section className="daily-card">
            <div className="daily-label">
              <Sparkles size={15} />
              <span>МЫСЛЬ НА СЕГОДНЯ</span>
            </div>
            <p>{prompt}</p>
            <button onClick={create}>
              Остановиться и подумать <ArrowUpRight size={18} />
            </button>
            <span className="daily-number">
              {new Date().getDate().toString().padStart(2, '0')}
              <span>/ {new Intl.DateTimeFormat('ru', { month: 'long' }).format(new Date())}</span>
            </span>
          </section>
          <section className="how-card">
            <span className="eyebrow">МЕСТО ДЛЯ ВАШЕГО ВЗГЛЯДА</span>
            <h3>
              Не нужно быть экспертом, чтобы <em>увидеть важное</em>
            </h3>
            <p>
              Философы разных направлений и те, кто просто любит задавать вопросы. Здесь есть место каждому
              взгляду.
            </p>
            <Link to="/about">
              Как устроен CSID <ArrowRight size={16} />
            </Link>
            <Link to="/philosophers">
              Знакомиться с философией <BookOpen size={16} />
            </Link>
          </section>
          <div className="aside-footnote">
            <span className="tiny-dot" />
            <span>
              В своём ритме.
              <br />
              Без правильных ответов.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
