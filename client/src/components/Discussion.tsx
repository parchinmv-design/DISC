import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronUp, MessageCircle } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { Reflexion, ThreadReactionType } from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { relativeDate, russianCount } from '../formatting';
import { threadRows } from '../threads';
import { Avatar } from './ui';
import { ReflexionComposer } from './ReflexionComposer';
import { useReflexionDrafts } from './use-reflexion-drafts';
import { ReplyReveal } from './ReplyReveal';
import { ReportButton } from './ReportButton';

export function Discussion({
  objectId,
  authorId,
  items,
  onChange,
  readOnly = false,
}: {
  objectId: number;
  authorId: number;
  items: Reflexion[];
  onChange: (item: Reflexion) => void;
  readOnly?: boolean;
}) {
  const { user, requireAuth } = useApp();
  const { hash } = useLocation();
  const [collapsed, setCollapsed] = useState(new Set<number>());
  const [replyId, setReplyId] = useState<number | null>(null);
  const drafts = useReflexionDrafts(objectId, requireAuth, onChange);
  const reducedMotion = useReducedMotion();
  const [voting, setVoting] = useState(new Set<number>());
  const [error, setError] = useState('');
  const replyTrigger = useRef<HTMLButtonElement | null>(null);
  const activeReply = useRef(replyId);
  activeReply.current = replyId;
  const handledHash = useRef('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!hash) handledHash.current = '';
    if (handledHash.current === hash || !/^#reflexion-\d+$/.test(hash)) return;
    const target = document.getElementById(hash.slice(1));
    if (target) {
      handledHash.current = hash;
      target.scrollIntoView({ block: 'center' });
    }
  }, [hash, items.length]);
  async function vote(item: Reflexion, type: ThreadReactionType) {
    if (readOnly || !requireAuth() || voting.has(item.id)) return;
    setVoting((prev) => new Set(prev).add(item.id));
    setError('');
    try {
      const result = await api.reactReflexion(item.id, item.my_reaction === type ? null : type);
      if (alive.current) onChange({ ...item, ...result });
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Не удалось оценить ответ.');
    } finally {
      if (alive.current)
        setVoting((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
    }
  }
  function respond(item: Reflexion, trigger: HTMLButtonElement) {
    if (readOnly || !requireAuth()) return;
    replyTrigger.current = trigger;
    setReplyId(item.id);
    document.getElementById(`reply-content-${item.id}`)?.focus({ preventScroll: true });
  }
  function hideReply() {
    setReplyId(null);
    replyTrigger.current?.focus({ preventScroll: true });
  }
  async function submitReply(id: number) {
    if (!readOnly && (await drafts.submit(id))) {
      setReplyId((current) => (current === id ? null : current));
      setCollapsed((previous) => {
        const next = new Set(previous);
        next.delete(id);
        return next;
      });
      // A response to another open editor must not steal its focus.
      if (
        activeReply.current === id &&
        (document.activeElement === document.body || document.activeElement?.closest(`#reply-editor-${id}`))
      )
        document.getElementById(`reply-trigger-${id}`)?.focus({ preventScroll: true });
    }
  }
  function toggleBranch(id: number) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const rows = threadRows(items, collapsed);
  return (
    <section className="surface discussion" aria-label="Рефлексии">
      <div className="section-heading">
        <h2>
          Рефлексии <span className="count-badge">{items.length}</span>
        </h2>
        <MessageCircle size={18} />
      </div>
      <p className="thread-vote-legend">
        <span>
          <ArrowUp size={14} />
          Осознанно
        </span>
        <span>
          <ArrowDown size={14} />
          Хаотично
        </span>
      </p>
      {readOnly ? (
        <p className="chronicle-readonly">
          Обсуждение завершено. Здесь сохранены все рефлексии и оценки — к ним можно возвращаться и раскрывать
          ветки ответов.
        </p>
      ) : user ? (
        <ReflexionComposer
          id="reflection-content"
          draft={drafts.draft()}
          onChange={(content) => drafts.setContent(0, content)}
          onSubmit={() => void drafts.submit()}
        />
      ) : (
        <button className="guest-composer" onClick={requireAuth}>
          Войдите, чтобы присоединиться к разговору <ArrowUp size={16} />
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {rows.length === 0 && <p className="discussion-empty">Пока без ответов. Начните разговор.</p>}
      <div className="thread-list">
        {rows.map(({ item, depth, descendants, rails, hasNextSibling, closingRoot }) => (
          <motion.article
            key={item.id}
            id={`reflexion-${item.id}`}
            className={`thread-comment ${depth ? 'is-reply' : ''} ${collapsed.has(item.id) ? 'is-collapsed' : ''}`}
            style={{ '--depth': Math.min(depth, 3) } as CSSProperties}
            initial={depth && !reducedMotion ? { opacity: 0, y: 4 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18 }}
          >
            {rails
              .filter((level) => level < Math.min(depth - 1, 2))
              .map((level) => (
                <span
                  key={level}
                  className="thread-rail"
                  style={{ '--rail-level': level } as CSSProperties}
                  aria-hidden="true"
                />
              ))}
            {depth > 0 && (
              <>
                <span
                  className={`thread-rail ${hasNextSibling || rails.includes(Math.min(depth - 1, 2)) || (depth >= 3 && descendants > 0 && !collapsed.has(item.id)) ? '' : 'thread-rail-end'}`}
                  style={{ '--rail-level': Math.min(depth - 1, 2) } as CSSProperties}
                  aria-hidden="true"
                />
                <span className="thread-branch" aria-hidden="true" />
              </>
            )}
            {descendants > 0 && !collapsed.has(item.id) && depth < 3 && (
              <span className="thread-stem" aria-hidden="true" />
            )}
            <div className="thread-meta">
              {!item.removed && (
                <Link className="author-identity" to={`/people/${item.author_id}`}>
                  <Avatar
                    name={item.author_name}
                    src={item.author_id === user?.id ? user.avatar_url : item.author_avatar_url}
                    size="sm"
                  />
                  <strong>{item.author_name}</strong>
                  {item.author_id === authorId && <span className="thread-author-badge">Автор</span>}
                </Link>
              )}
              {item.removed && <span className="muted">Удалённый комментарий</span>}
              <time dateTime={item.created_at}>{relativeDate(item.created_at)}</time>
            </div>
            <>
              {depth > 3 && <span className="reply-context">В ответ на сообщение #{item.parent_id}</span>}
              <p className={`thread-content ${item.removed ? 'thread-removed' : ''}`}>
                {item.removed ? 'Комментарий удалён владельцем.' : item.content}
              </p>
              {!item.removed && (
                <div className="thread-actions">
                  <div className="thread-votes" aria-label={`Оценки ответа ${item.author_name}`}>
                    <button
                      aria-label={`Осознанно: ${item.author_name}`}
                      title="Осознанно"
                      aria-pressed={item.my_reaction === 'aware'}
                      disabled={readOnly || voting.has(item.id)}
                      onClick={() => void vote(item, 'aware')}
                    >
                      <ArrowUp size={17} />
                      <span>{item.reactions?.aware ?? 0}</span>
                    </button>
                    <button
                      aria-label={`Хаотично: ${item.author_name}`}
                      title="Хаотично"
                      aria-pressed={item.my_reaction === 'chaotic'}
                      disabled={readOnly || voting.has(item.id)}
                      onClick={() => void vote(item, 'chaotic')}
                    >
                      <ArrowDown size={17} />
                      <span>{item.reactions?.chaotic ?? 0}</span>
                    </button>
                  </div>
                  {!readOnly && (
                    <button
                      className="reply-button"
                      id={`reply-trigger-${item.id}`}
                      aria-expanded={replyId === item.id}
                      aria-controls={`reply-editor-${item.id}`}
                      onClick={(event) => respond(item, event.currentTarget)}
                    >
                      <MessageCircle size={15} />
                      Ответить
                    </button>
                  )}
                  <ReportButton kind="reflexion" id={item.id} />
                </div>
              )}
              <ReplyReveal
                id={`reply-editor-${item.id}`}
                open={Boolean(!item.removed && !readOnly && user && replyId === item.id)}
              >
                <ReflexionComposer
                  id={`reply-content-${item.id}`}
                  draft={drafts.draft(item.id)}
                  replyTo={item.author_name}
                  onChange={(content) => drafts.setContent(item.id, content)}
                  onSubmit={() => void submitReply(item.id)}
                  onHide={hideReply}
                />
              </ReplyReveal>
              {descendants > 0 && (
                <button
                  type="button"
                  className="thread-replies-toggle"
                  aria-expanded={!collapsed.has(item.id)}
                  onClick={() => toggleBranch(item.id)}
                >
                  {collapsed.has(item.id) ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                  {collapsed.has(item.id)
                    ? `Показать ${russianCount(descendants, ['ответ', 'ответа', 'ответов'])}`
                    : russianCount(descendants, ['ответ', 'ответа', 'ответов'])}
                </button>
              )}
              {closingRoot && (
                <button
                  type="button"
                  className="thread-hide thread-branch-hide"
                  aria-label={`Скрыть ${russianCount(closingRoot.descendants, ['ответ', 'ответа', 'ответов'])} на комментарий ${closingRoot.author}`}
                  onClick={() => {
                    toggleBranch(closingRoot.id);
                    document
                      .querySelector<HTMLButtonElement>(`#reflexion-${closingRoot.id} .thread-replies-toggle`)
                      ?.focus({ preventScroll: true });
                  }}
                >
                  <ChevronUp size={14} aria-hidden="true" />
                  Скрыть
                </button>
              )}
            </>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
