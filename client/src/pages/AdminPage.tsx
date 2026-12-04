import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Bell,
  Flag,
  History,
  LayoutDashboard,
  LockKeyhole,
  MessageCircle,
  Search,
  ShieldCheck,
  Users,
  FileText,
} from 'lucide-react';
import type {
  AdminAccess,
  AdminOverview,
  AdminPage as Page,
  AdminSection,
  Announcement,
} from '../../../shared/admin';
import type { ChronicleManagement } from '../../../shared/chronicles';
import { adminApi, ApiError } from '../api';
import { useApp } from '../app-context';
import { EmptyState, Spinner } from '../components/ui';
import { AdminRows, type AdminItem } from '../components/AdminRows';
import { AdminAction, type AdminActionSpec } from '../components/AdminAction';
import { AnnouncementEditor, ChronicleEditor } from '../components/AdminEditors';

const sections: { id: AdminSection; label: string; Icon: typeof Activity }[] = [
  { id: 'overview', label: 'Обзор', Icon: LayoutDashboard },
  { id: 'objects', label: 'Публикации', Icon: FileText },
  { id: 'reflexions', label: 'Ответы', Icon: MessageCircle },
  { id: 'users', label: 'Пользователи', Icon: Users },
  { id: 'reports', label: 'Жалобы', Icon: Flag },
  { id: 'chronicles', label: 'Хроники', Icon: History },
  { id: 'announcement', label: 'Объявление', Icon: Bell },
  { id: 'audit', label: 'Журнал', Icon: Activity },
];
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Не удалось загрузить данные.');
export default function AdminPage() {
  const { user, requireAuth } = useApp();
  if (!user)
    return (
      <EmptyState
        icon={<ShieldCheck />}
        title="Управление CSID"
        description="Войдите в аккаунт владельца."
        action={
          <button className="button button-primary" onClick={requireAuth}>
            Войти
          </button>
        }
      />
    );
  if (!user.is_owner)
    return (
      <EmptyState
        icon={<LockKeyhole />}
        title="Доступ только владельцу"
        description="Ваш аккаунт не имеет прав управления сайтом."
        action={
          <Link className="button button-secondary" to="/">
            К наблюдениям
          </Link>
        }
      />
    );
  return <AdminWorkspace key={user.id} />;
}
function AdminWorkspace() {
  const [params, setParams] = useSearchParams();
  const section = sections.find((s) => s.id === params.get('section'))?.id ?? 'overview';
  const q = params.get('q') ?? '',
    status = params.get('status') ?? 'open',
    offset = Math.max(0, Number(params.get('offset')) || 0);
  const [access, setAccess] = useState<AdminAccess | null>(null),
    [password, setPassword] = useState(''),
    [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [revision, setRevision] = useState(0),
    [search, setSearch] = useState(q),
    [action, setAction] = useState<AdminActionSpec | null>(null);
  const [data, setData] = useState<
    AdminOverview | Page<AdminItem> | Announcement | ChronicleManagement | null
  >(null);
  const { notify } = useApp();
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'ADMIN_UNLOCK_REQUIRED') {
      setAccess({ unlocked: false, expiresAt: null });
      setAction(null);
    }
  };
  useEffect(() => {
    let active = true;
    adminApi
      .access()
      .then((v) => {
        if (active) setAccess(v);
      })
      .catch((e) => {
        if (active) {
          setError(errorText(e));
          setAccess({ unlocked: false, expiresAt: null });
        }
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!access?.unlocked || !access.expiresAt) return;
    const timer = setTimeout(
      () => {
        setAccess({ unlocked: false, expiresAt: null });
        setAction(null);
        setPassword('');
      },
      Math.max(0, access.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [access]);
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    let active = true;
    setData(null);
    setAction(null);
    setError('');
    if (!access?.unlocked) return;
    setLoading(true);
    adminApi
      .get<typeof data>(
        `/${section}?q=${encodeURIComponent(q)}&offset=${offset}&status=${encodeURIComponent(status)}`,
      )
      .then((v) => {
        if (active) setData(v);
      })
      .catch((e) => {
        if (active) {
          setError(errorText(e));
          fail(e);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [section, q, offset, status, revision, access?.unlocked]);
  const saved = () => {
    setAction(null);
    setRevision((v) => v + 1);
    notify('Изменения сохранены.', 'success');
  };
  if (!access) return <Spinner />;
  if (!access.unlocked)
    return (
      <div className="admin-page">
        <div className="admin-unlock admin-panel">
          <span className="admin-lock-icon">
            <ShieldCheck size={24} />
          </span>
          <h1>Управление CSID</h1>
          <p>
            Подтвердите текущий пароль вашего аккаунта. Доступ к действиям владельца откроется на 30 минут.
          </p>
          <form
            className="admin-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (pending) return;
              setPending(true);
              setError('');
              try {
                setAccess(await adminApi.unlock(password));
                setPassword('');
              } catch (e) {
                setError(errorText(e));
              } finally {
                setPending(false);
              }
            }}
          >
            <label>
              Текущий пароль
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={200}
                required
                disabled={pending}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="button button-primary" disabled={pending}>
              {pending ? 'Проверяем…' : 'Открыть админку'}
            </button>
            <Link className="admin-note" to="/">
              Вернуться к наблюдениям
            </Link>
          </form>
        </div>
      </div>
    );
  const list = data && 'items' in data ? data : null;
  return (
    <div className="admin-page page-enter">
      <header className="admin-heading">
        <div>
          <span className="eyebrow">CSID · ВЛАДЕЛЕЦ</span>
          <h1>Управление сообществом</h1>
          <p>Содержание, участники и события сайта.</p>
        </div>
        <div className="admin-heading-actions">
          <span>
            Доступ до{' '}
            {new Date(access.expiresAt!).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <button
            className="button button-secondary"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              try {
                setAccess(await adminApi.lock());
                setAction(null);
              } catch (e) {
                setError(errorText(e));
              } finally {
                setPending(false);
              }
            }}
          >
            <LockKeyhole size={15} />
            Закрыть доступ
          </button>
        </div>
      </header>
      <nav className="admin-tabs" aria-label="Разделы админки">
        {sections.map(({ id, label, Icon }) => (
          <Link key={id} to={`/admin?section=${id}`} aria-current={section === id ? 'page' : undefined}>
            <Icon size={16} />
            {label}
          </Link>
        ))}
      </nav>
      {error && (
        <div className="admin-panel">
          <p className="form-error" role="alert">
            {error}
          </p>
          <button className="button button-secondary" onClick={() => setRevision((v) => v + 1)}>
            Обновить данные
          </button>
        </div>
      )}
      {loading && <Spinner />}
      {!loading && data && section === 'overview' && 'users' in data && (
        <>
          <div className="admin-stats">
            {[
              ['Пользователей', data.users],
              ['Публикаций', data.objects],
              ['Ответов', data.reflexions],
              ['Новых жалоб', data.openReports],
            ].map(([label, value]) => (
              <div className="admin-stat" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <section className="admin-panel">
            <h2>Последние 7 дней</h2>
            <div className="admin-week">
              <span>+{data.registrationsWeek} участников</span>
              <span>+{data.objectsWeek} публикаций</span>
              <span>+{data.repliesWeek} ответов</span>
            </div>
            <p className="admin-note">
              Активных ограничений: {data.restricted}. Все действия владельца записываются в журнал. Публичный
              ранг не предоставляет административных прав.
            </p>
          </section>
        </>
      )}
      {!loading && list && (
        <section className="admin-panel" aria-label={sections.find((s) => s.id === section)?.label}>
          <div className="admin-toolbar">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setParams({ section, q: search, status });
              }}
            >
              <label className="sr-only" htmlFor="admin-search">
                {section === 'users' ? 'Поиск по имени' : 'Поиск'}
              </label>
              <input
                type="search"
                id="admin-search"
                placeholder={
                  section === 'users'
                    ? 'Найти пользователя…'
                    : section === 'objects'
                      ? 'Поиск по заголовку…'
                      : section === 'reflexions'
                        ? 'Поиск по тексту…'
                        : 'Поиск…'
                }
                maxLength={100}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button className="button button-secondary" aria-label="Найти">
                <Search size={18} />
              </button>
            </form>
            {section === 'reports' && (
              <select
                aria-label="Статус жалоб"
                value={status}
                onChange={(e) => setParams({ section, q, status: e.target.value })}
              >
                <option value="open">Новые</option>
                <option value="resolved">Рассмотренные</option>
                <option value="dismissed">Отклонённые</option>
                <option value="all">Все жалобы</option>
              </select>
            )}
          </div>
          {list.items.length ? (
            <AdminRows section={section} items={list.items} onAction={setAction} />
          ) : (
            <EmptyState
              title={
                q ? 'Ничего не найдено' : section === 'reports' ? 'Новых обращений нет' : 'Здесь пока пусто'
              }
              description={q ? 'Попробуйте другой поисковый запрос.' : undefined}
            />
          )}
          <div className="admin-pagination">
            <span>
              {list.total
                ? `${offset + 1}–${Math.min(offset + list.items.length, list.total)} из ${list.total}`
                : '0 записей'}
            </span>
            <div>
              <button
                className="button button-secondary"
                disabled={offset === 0}
                onClick={() => setParams({ section, q, status, offset: String(Math.max(0, offset - 20)) })}
              >
                Назад
              </button>{' '}
              <button
                className="button button-secondary"
                disabled={offset + list.items.length >= list.total}
                onClick={() => setParams({ section, q, status, offset: String(offset + 20) })}
              >
                Далее
              </button>
            </div>
          </div>
        </section>
      )}
      {!loading && data && section === 'announcement' && 'active' in data && (
        <section className="admin-panel">
          <AnnouncementEditor key={revision} initial={data} onSaved={saved} onError={fail} />
        </section>
      )}
      {!loading && data && section === 'chronicles' && 'topics' in data && (
        <section className="admin-panel">
          <ChronicleEditor key={revision} initial={data} onSaved={saved} onError={fail} />
        </section>
      )}
      {action && (
        <AdminAction
          key={action.path + action.title}
          action={action}
          onClose={() => setAction(null)}
          onSaved={saved}
          onError={fail}
        />
      )}
    </div>
  );
}
