import { ExternalLink, LockKeyhole, Pin, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  AdminAudit,
  AdminObject,
  AdminReflexion,
  AdminReport,
  AdminSection,
  AdminUser,
} from '../../../shared/admin';
import type { AdminActionSpec } from './AdminAction';

export type AdminItem = AdminObject | AdminReflexion | AdminUser | AdminReport | AdminAudit;
export const adminDate = (value: string | number) =>
  new Date(
    typeof value === 'string' && !value.includes('T') ? value.replace(' ', 'T') + 'Z' : value,
  ).toLocaleString('ru-RU');
const actions: Record<string, string> = {
  'admin.unlock': 'Вход в админку',
  'owner.grant': 'Назначение владельца',
  'suggestion.review': 'Рассмотрение предложенной темы',
  'object.update': 'Настройки публикации',
  'object.delete': 'Удалена публикация',
  'reflexion.delete': 'Удалён комментарий',
  'user.restrict': 'Ограничение аккаунта',
  'user.unrestrict': 'Ограничение снято',
  'report.resolved': 'Жалоба рассмотрена',
  'report.dismissed': 'Жалоба отклонена',
  'chronicles.update': 'Обновлены темы хроник',
  'announcement.update': 'Изменено объявление',
};
const types: Record<string, string> = {
  user: 'пользователь',
  object: 'публикация',
  reflexion: 'комментарий',
  account: 'аккаунт',
  report: 'жалоба',
  chronicles: 'хроники',
  announcement: 'объявление',
};
export function AdminRows({
  section,
  items,
  onAction,
}: {
  section: AdminSection;
  items: AdminItem[];
  onAction: (action: AdminActionSpec) => void;
}) {
  return (
    <div className="admin-rows">
      {items.map((item) => {
        if (section === 'objects') {
          const row = item as AdminObject;
          const target = `«${row.title}» · #${row.id}`;
          return (
            <article className="admin-row" key={row.id}>
              <div className="admin-row-top">
                <Link className="admin-row-title" to={`/observations/${row.id}`}>
                  {row.title} <ExternalLink size={13} />
                </Link>
                <span className="admin-row-meta">
                  #{row.id} · {adminDate(row.created_at)}
                </span>
              </div>
              <p className="admin-row-meta">
                {row.author_name} · {row.replies} ответов
              </p>
              <div>
                {Boolean(row.pinned) && (
                  <span className="admin-badge">
                    <Pin size={12} />
                    Закреплено
                  </span>
                )}
                {Boolean(row.closed) && (
                  <span className="admin-badge">
                    <LockKeyhole size={12} />
                    Обсуждение закрыто
                  </span>
                )}
                {row.chronicle && <span className="admin-badge">Хроники</span>}
              </div>
              <div className="admin-row-actions">
                <button
                  onClick={() =>
                    onAction({
                      title: row.pinned ? 'Открепить' : 'Закрепить',
                      target,
                      path: `/objects/${row.id}`,
                      method: 'PATCH',
                      body: { pinned: !row.pinned },
                    })
                  }
                >
                  <Pin size={14} />
                  {row.pinned ? 'Открепить' : 'Закрепить'}
                </button>
                <button
                  onClick={() =>
                    onAction({
                      title: row.closed ? 'Открыть обсуждение' : 'Закрыть обсуждение',
                      target,
                      path: `/objects/${row.id}`,
                      method: 'PATCH',
                      body: { closed: !row.closed },
                    })
                  }
                >
                  <LockKeyhole size={14} />
                  {row.closed ? 'Открыть обсуждение' : 'Закрыть обсуждение'}
                </button>
                <button
                  onClick={() =>
                    onAction({
                      title: 'Удалить публикацию',
                      target,
                      path: `/objects/${row.id}`,
                      method: 'DELETE',
                      kind: 'remove',
                    })
                  }
                >
                  <Trash2 size={14} />
                  Удалить
                </button>
              </div>
            </article>
          );
        }
        if (section === 'reflexions') {
          const row = item as AdminReflexion;
          return (
            <article className="admin-row" key={row.id}>
              <div className="admin-row-top">
                <strong>{row.author_name}</strong>
                <span className="admin-row-meta">
                  #{row.id} · {adminDate(row.created_at)}
                </span>
              </div>
              <p className="admin-row-content">{row.removed ? 'Комментарий удалён' : row.content}</p>
              <Link className="admin-row-meta" to={`/observations/${row.object_id}#reflexion-${row.id}`}>
                {row.object_title} ↗
              </Link>
              {!row.removed && (
                <div className="admin-row-actions">
                  <button
                    onClick={() =>
                      onAction({
                        title: 'Удалить комментарий',
                        target: `Комментарий #${row.id} · ${row.author_name}`,
                        path: `/reflexions/${row.id}`,
                        method: 'DELETE',
                        kind: 'remove',
                      })
                    }
                  >
                    <Trash2 size={14} />
                    Удалить текст и оценки
                  </button>
                </div>
              )}
            </article>
          );
        }
        if (section === 'users') {
          const row = item as AdminUser,
            limit = row.restriction;
          return (
            <article className="admin-row" key={row.id}>
              <div className="admin-row-top">
                <Link className="admin-row-title" to={`/people/${row.id}`}>
                  {row.username} ↗
                </Link>
                <span className="admin-row-meta">
                  #{row.id} · с {adminDate(row.created_at)}
                </span>
              </div>
              <p className="admin-row-meta">
                {row.observations} публикаций · {row.replies} ответов
              </p>
              {row.is_owner && <span className="admin-badge">Владелец</span>}
              {limit && (
                <div className="admin-danger-note">
                  <strong>
                    {limit.kind === 'blocked' ? 'Аккаунт заблокирован' : 'Публикации ограничены'}
                  </strong>
                  <p>{limit.reason}</p>
                  <p>{limit.expires_at === null ? 'Бессрочно' : `До ${adminDate(limit.expires_at)}`}</p>
                </div>
              )}
              {!row.is_owner && (
                <div className="admin-row-actions">
                  <button
                    onClick={() =>
                      onAction({
                        title: limit ? 'Изменить ограничение' : 'Ограничить аккаунт',
                        target: `${row.username} · #${row.id}`,
                        path: `/users/${row.id}/restriction`,
                        method: 'PUT',
                        kind: 'restrict',
                      })
                    }
                  >
                    <LockKeyhole size={14} />
                    {limit ? 'Изменить ограничение' : 'Ограничить'}
                  </button>
                  {limit && (
                    <button
                      onClick={() =>
                        onAction({
                          title: 'Снять ограничение',
                          target: `${row.username} · #${row.id}`,
                          path: `/users/${row.id}/restriction`,
                          method: 'DELETE',
                        })
                      }
                    >
                      Снять ограничение
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        }
        if (section === 'reports') {
          const row = item as AdminReport;
          const to =
            row.target_type === 'user'
              ? `/people/${row.target_id}`
              : row.object_id
                ? `/observations/${row.object_id}${row.target_type === 'reflexion' ? '#reflexion-' + row.target_id : ''}`
                : null;
          return (
            <article className="admin-row" key={row.id}>
              <div className="admin-row-top">
                <strong>{row.reason}</strong>
                <span className="admin-badge">
                  {row.status === 'open' ? 'Новая' : row.status === 'resolved' ? 'Рассмотрена' : 'Отклонена'}
                </span>
              </div>
              <p className="admin-row-meta">
                {row.reporter_name ?? 'Удалённый аккаунт'} · {adminDate(row.created_at)} ·{' '}
                {types[row.target_type]} #{row.target_id}
              </p>
              <p className="admin-row-content">{row.target_text || 'Материал уже удалён'}</p>
              {row.details && <p className="admin-row-content">Обращение: {row.details}</p>}
              {row.resolution && <p className="admin-note">Решение: {row.resolution}</p>}
              <div className="admin-row-actions">
                {to && (
                  <Link to={to}>
                    Открыть материал <ExternalLink size={14} />
                  </Link>
                )}
                {row.status === 'open' && (
                  <>
                    <button
                      onClick={() =>
                        onAction({
                          title: 'Завершить рассмотрение',
                          target: `${row.reason} · ${types[row.target_type]} #${row.target_id}`,
                          path: `/reports/${row.id}`,
                          method: 'PATCH',
                          kind: 'resolve',
                          body: { status: 'resolved' },
                        })
                      }
                    >
                      Рассмотрено
                    </button>
                    <button
                      onClick={() =>
                        onAction({
                          title: 'Отклонить жалобу',
                          target: row.reason,
                          path: `/reports/${row.id}`,
                          method: 'PATCH',
                          kind: 'resolve',
                          body: { status: 'dismissed' },
                        })
                      }
                    >
                      Отклонить
                    </button>
                  </>
                )}
              </div>
            </article>
          );
        }
        const row = item as AdminAudit;
        return (
          <article className="admin-row" key={row.id}>
            <div className="admin-row-top">
              <strong>{actions[row.action] ?? row.action}</strong>
              <span className="admin-row-meta">{adminDate(row.created_at)}</span>
            </div>
            <p className="admin-row-meta">
              {row.actor_name} · {types[row.target_type] ?? row.target_type}
              {row.target_id ? ' #' + row.target_id : ''}
            </p>
            {row.reason && <p className="admin-row-content">{row.reason}</p>}
            {row.metadata !== '{}' && <p className="admin-audit-meta">{row.metadata}</p>}
          </article>
        );
      })}
    </div>
  );
}
