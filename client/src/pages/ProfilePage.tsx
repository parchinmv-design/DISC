import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Check,
  Eye,
  Leaf,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Plus,
  Sparkles,
  Settings,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type {
  Achievements,
  Observation,
  ReflectionStats,
  User,
  PublicProfile,
  ProfileReflexion,
} from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { Avatar, EmptyState, ObservationCard, Spinner } from '../components/ui';
import { LibraryPanel } from '../components/LibraryPanel';
import { accountAge, russianCount } from '../formatting';
import { loadProfileSections } from '../profile-data';
import { ReportButton } from '../components/ReportButton';
import { TopicSuggestion } from '../components/TopicSuggestion';

export default function ProfilePage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const allowedTabs = [
    'observations',
    'reflexions',
    'about',
    'achievements',
    'people',
    'saved',
    'aware',
    'chaotic',
  ];
  const requestedTab = params.get('tab') ?? 'about';
  const { user, requireAuth, notify } = useApp();
  const userId = id ? Number(id) : user?.id;
  const isSelf = userId === user?.id;
  const tab =
    allowedTabs.includes(requestedTab) && (isSelf || !['saved', 'aware', 'chaotic'].includes(requestedTab))
      ? requestedTab
      : 'about';
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [reflexions, setReflexions] = useState<ProfileReflexion[]>([]);
  const [stats, setStats] = useState<ReflectionStats | null>(null);
  const [achievements, setAchievements] = useState<Achievements | null>(null);
  const [objects, setObjects] = useState<Observation[]>([]);
  const [interlocutors, setInterlocutors] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [sending, setSending] = useState(false);
  const [requested, setRequested] = useState(false);
  const hasDialog = profile?.relationship === 'accepted';
  const viewKey = `${userId}:${user?.id ?? 'guest'}`;
  const viewRef = useRef(viewKey);
  viewRef.current = viewKey;

  useEffect(() => {
    let alive = true;
    setProfile(null);
    setStats(null);
    setAchievements(null);
    setObjects([]);
    setReflexions([]);
    setInterlocutors([]);
    setRequested(false);
    setSending(false);
    setError('');
    if (!userId || !Number.isSafeInteger(userId) || userId < 1) {
      setLoading(false);
      if (id) setError('Такого профиля нет.');
      return;
    }
    setLoading(true);
    api
      .getUserProfile(userId)
      .then(async (person) => {
        if (!alive) return;
        setProfile(person);
        const sections = await loadProfileSections(person, isSelf);
        if (!alive) return;
        setObjects(sections.objects);
        setStats(sections.stats);
        setAchievements(sections.achievements);
        setInterlocutors(sections.interlocutors);
        setReflexions(sections.reflexions);
      })
      .catch((reason) => {
        if (alive) setError(reason instanceof Error ? reason.message : 'Не удалось загрузить профиль.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId, user, id, revision, isSelf]);

  async function requestDialog() {
    if (!requireAuth() || !userId || sending || requested) return;
    const actionView = viewKey;
    setSending(true);
    try {
      await api.sendDialogRequest(userId);
      if (viewRef.current === actionView) {
        setRequested(true);
        notify('Приглашение отправлено. Диалог откроется после принятия.', 'success');
      }
    } catch (reason) {
      if (viewRef.current === actionView)
        notify(reason instanceof Error ? reason.message : 'Не удалось отправить приглашение.', 'error');
    } finally {
      if (viewRef.current === actionView) setSending(false);
    }
  }

  if (!id && !user)
    return (
      <EmptyState
        icon={<Eye size={32} />}
        title="Ваше пространство для рефлексии"
        description="Войдите, чтобы увидеть свои наблюдения, достижения и диалоги."
        action={
          <button className="button button-primary" onClick={requireAuth}>
            Войти в CSID
          </button>
        }
      />
    );
  if (loading) return <Spinner />;
  if (!profile)
    return (
      <EmptyState
        title="Профиль недоступен"
        description={error}
        action={
          <button className="button button-secondary" onClick={() => setRevision((value) => value + 1)}>
            Попробовать снова
          </button>
        }
      />
    );
  const personal = isSelf || profile.visibility.showPersonalInfo;
  const tabs = [
    ['about', 'О себе'],
    ['observations', 'Наблюдения'],
    ['reflexions', 'Рефлексии'],
    ...(isSelf
      ? [
          ['saved', 'Сохранено'],
          ['aware', 'Осознанно'],
          ['chaotic', 'Хаотично'],
        ]
      : []),
    ['achievements', 'Достижения'],
    ['people', 'Собеседники'],
  ];
  const hidden = (text: string) => (
    <p className="profile-private">
      <LockKeyhole size={16} />
      {text}
    </p>
  );
  return (
    <div className="profile-page community-profile">
      {isSelf && <TopicSuggestion key={userId} />}
      <header className="profile-summary surface">
        <div className="profile-identity">
          <Avatar name={profile.username} src={profile.avatar_url} size="lg" />
          <div>
            <span className="eyebrow">{isSelf ? 'МОЙ ПРОФИЛЬ' : 'УЧАСТНИК CSID'}</span>
            <h1>{profile.username}</h1>
            {personal && profile.philosophy && (
              <p className="profile-philosophy">
                <Leaf size={15} />
                {profile.philosophy}
              </p>
            )}
          </div>
        </div>
        {personal && profile.bio && <p className="profile-summary-bio">{profile.bio}</p>}
        {personal && profile.created_at && (
          <p className="membership">
            <span>
              В CSID с{' '}
              <time dateTime={profile.created_at}>
                {new Date(
                  profile.created_at.includes('T')
                    ? profile.created_at
                    : profile.created_at.replace(' ', 'T') + 'Z',
                ).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
              </time>
            </span>
            <span className="membership-age">{accountAge(profile.created_at)} с нами</span>
          </p>
        )}
        {personal && (
          <div className="profile-compact-stats">
            <span>
              {russianCount(stats?.objects_created ?? objects.length, [
                'наблюдение',
                'наблюдения',
                'наблюдений',
              ])}
            </span>
            <span>
              {russianCount(stats?.reflexions_given ?? reflexions.length, [
                'рефлексия',
                'рефлексии',
                'рефлексий',
              ])}
            </span>
            <span>
              <strong>{stats?.reactions_received.aware ?? 0}</strong> осознанно
            </span>
          </div>
        )}
        <div className="profile-summary-actions">
          {!isSelf && <ReportButton kind="user" id={profile.id} />}
          {isSelf ? (
            <Link className="button button-secondary" to="/settings">
              <Settings size={16} />
              Редактировать профиль
            </Link>
          ) : hasDialog ? (
            <Link className="button button-primary" to={`/dialogs?person=${profile.id}`}>
              <MessageCircle size={16} />
              Открыть диалог
            </Link>
          ) : (
            <button
              className="button button-primary"
              onClick={() => void requestDialog()}
              disabled={
                sending || requested || profile.relationship === 'pending' || !profile.invitations.allowed
              }
            >
              {requested ? <Check size={16} /> : <MessageCircle size={16} />}{' '}
              {requested || profile.relationship === 'pending'
                ? 'Приглашение отправлено'
                : sending
                  ? 'Отправляем…'
                  : !profile.invitations.allowed
                    ? 'Приглашения недоступны'
                    : 'Пригласить к диалогу'}
            </button>
          )}
          {achievements?.currentRank && (
            <span className="profile-rank-pill">
              <Award size={15} />
              {achievements.currentRank.name}
            </span>
          )}
        </div>
        {!isSelf && !profile.invitations.allowed && (
          <p className="field-hint">
            {profile.invitations.reason === 'limit'
              ? `Лимит на сегодня исчерпан. Следующий сброс: ${new Date(profile.invitations.resetsAt).toLocaleString('ru-RU')}.`
              : 'Новые приглашения отключены.'}
          </p>
        )}
      </header>
      <nav className="profile-tabs" aria-label="Разделы профиля">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            className={tab === key ? 'is-active' : ''}
            onClick={() => setParams(key === 'about' ? {} : { tab: key })}
          >
            {label}
            {['saved', 'aware', 'chaotic'].includes(key) && <LockKeyhole size={12} />}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className="form-error">
          {error}
          <button className="text-link" onClick={() => setRevision((n) => n + 1)}>
            Повторить
          </button>
        </p>
      )}
      {tab === 'observations' && (
        <section className="profile-content-list" aria-label="Наблюдения участника">
          {objects.length ? (
            objects.map((object) => <ObservationCard key={object.id} observation={object} />)
          ) : (
            <EmptyState
              icon={<Eye size={24} />}
              title="Пока без наблюдений"
              description="Здесь появятся моменты и идеи, которыми хочется поделиться."
              action={
                isSelf ? (
                  <Link className="button button-primary" to="/create">
                    <Plus size={16} />
                    Создать наблюдение
                  </Link>
                ) : undefined
              }
            />
          )}
        </section>
      )}
      {tab === 'reflexions' &&
        (isSelf || profile.visibility.showReflexions ? (
          <section className="profile-content-list" aria-label="Рефлексии участника">
            {reflexions.length ? (
              reflexions.map((item) => (
                <article className="surface library-reflexion" key={item.id}>
                  <Link to={`/observations/${item.object_id}#reflexion-${item.id}`}>
                    <span className="eyebrow">К НАБЛЮДЕНИЮ</span>
                    <h3>{item.object_title}</h3>
                    <p className="reflexion-content">{item.content}</p>
                    <span className="text-link">
                      К обсуждению <ArrowUpRight size={15} />
                    </span>
                  </Link>
                </article>
              ))
            ) : (
              <EmptyState title="Рефлексий пока нет" />
            )}
          </section>
        ) : (
          hidden('Список рефлексий скрыт.')
        ))}
      {isSelf && (tab === 'saved' || tab === 'aware' || tab === 'chaotic') && (
        <LibraryPanel section={tab} key={tab} />
      )}
      {tab === 'about' &&
        (personal ? (
          <section className="surface profile-about">
            <h2>О себе</h2>
            <p>{profile.bio || 'Описание пока не добавлено.'}</p>
            <dl>
              <div>
                <dt>Философская позиция</dt>
                <dd>{profile.philosophy || 'Не указана'}</dd>
              </div>
              <div>
                <dt>Пол</dt>
                <dd>
                  {profile.gender === 'male'
                    ? 'Мужчина'
                    : profile.gender === 'female'
                      ? 'Женщина'
                      : 'Не указан'}
                </dd>
              </div>
            </dl>
            <h3>Интересы</h3>
            {profile.interests?.length ? (
              <div className="selected-interests">
                {profile.interests.map((item) => (
                  <span className="interest-chip" key={item}>
                    {item}
                  </span>
                ))}
              </div>
            ) : (
              <p className="muted">Пока не указаны</p>
            )}
            {isSelf && (
              <Link className="text-link" to="/settings">
                Дополнить профиль <ArrowUpRight size={15} />
              </Link>
            )}
          </section>
        ) : (
          hidden('Личная информация скрыта.')
        ))}
      {tab === 'achievements' &&
        (isSelf || profile.visibility.showAchievements ? (
          <section className="profile-achievements">
            <div className="section-heading">
              <h2>Достижения</h2>
              <span className="field-hint">
                {achievements?.unlockedCount ?? 0} из {achievements?.achievements.length ?? 0}
              </span>
            </div>
            <div className="achievement-grid">
              {achievements?.achievements.map((item) => (
                <article key={item.id} className={`achievement-card ${item.unlocked ? '' : 'is-locked'}`}>
                  <div className="achievement-icon">
                    {item.unlocked ? <Award size={20} /> : <LockKeyhole size={18} />}
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                  <span className="eyebrow">{item.unlocked ? 'Открыто' : 'Впереди'}</span>
                </article>
              ))}
            </div>
          </section>
        ) : (
          hidden('Достижения и ранг скрыты.')
        ))}
      {tab === 'people' &&
        (isSelf || profile.visibility.showInterlocutors ? (
          <section className="profile-people">
            {interlocutors.length ? (
              interlocutors.map((person) => (
                <Link className="surface profile-person" key={person.id} to={`/people/${person.id}`}>
                  <Avatar name={person.username} src={person.avatar_url} />
                  <span>{person.username}</span>
                  <ArrowUpRight size={16} />
                </Link>
              ))
            ) : (
              <EmptyState title="Собеседников пока нет" />
            )}
          </section>
        ) : (
          hidden('Список собеседников скрыт.')
        ))}
    </div>
  );
}
