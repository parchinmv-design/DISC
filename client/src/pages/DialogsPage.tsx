import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Check, MessageCircle, Send, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import type { DialogRequest, Message, User } from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { Avatar, EmptyState, Spinner } from '../components/ui';

const errorText = (reason: unknown) =>
  reason instanceof Error ? reason.message : 'Не удалось выполнить запрос. Попробуйте ещё раз.';
const mergeMessages = (items: Message[]) =>
  [...new Map(items.map((item) => [item.id, item])).values()].sort((a, b) => a.id - b.id);
const timeText = (value: string) => {
  const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
};

export default function DialogsPage() {
  const { user, socket, requireAuth, notify } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedPerson = Number(searchParams.get('person'));
  const [people, setPeople] = useState<User[]>([]);
  const [requests, setRequests] = useState<DialogRequest[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState('');
  const [messageError, setMessageError] = useState('');
  const [revision, setRevision] = useState(0);
  const [messageRevision, setMessageRevision] = useState(0);
  const [sending, setSending] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<number | null>(selectedId);
  selectedRef.current = selectedId;
  const memberRef = useRef(user?.id);
  memberRef.current = user?.id;
  const selected = people.find((person) => person.id === selectedId);

  useEffect(() => {
    setPeople([]);
    setRequests([]);
    setSelectedId(null);
    setMessages([]);
    setDrafts({});
    setSending(false);
    setPendingRequest(null);
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      setPeople([]);
      setRequests([]);
      setSelectedId(null);
      setMessages([]);
      setDrafts({});
      return;
    }
    let alive = true;
    let generation = 0;
    setLoading(true);
    setError('');
    async function refresh() {
      const current = ++generation;
      try {
        const [members, incoming] = await Promise.all([
          api.getInterlocutors(user!.id),
          api.getIncomingDialogRequests(),
        ]);
        if (!alive || current !== generation) return;
        setPeople(members);
        setRequests(incoming);
        setSelectedId((previous) => (members.some((person) => person.id === previous) ? previous : null));
        setError('');
      } catch (reason) {
        if (alive && current === generation) setError(errorText(reason));
      } finally {
        if (alive && current === generation) setLoading(false);
      }
    }
    const privateUpdate = (event: { from_user_id?: number; to_user_id?: number }) => {
      if (event.from_user_id === user.id || event.to_user_id === user.id) void refresh();
    };
    const reconnect = () => {
      void refresh();
      setMessageRevision((value) => value + 1);
    };
    void refresh();
    socket?.on('new_dialog_request', privateUpdate);
    socket?.on('dialog_update', privateUpdate);
    socket?.on('connect', reconnect);
    return () => {
      alive = false;
      socket?.off('new_dialog_request', privateUpdate);
      socket?.off('dialog_update', privateUpdate);
      socket?.off('connect', reconnect);
    };
  }, [user?.id, socket, revision]);

  useEffect(() => {
    if (!requestedPerson) setSelectedId(null);
    else if (requestedPerson > 0 && people.some((person) => person.id === requestedPerson))
      setSelectedId(requestedPerson);
  }, [people, requestedPerson]);

  useEffect(() => {
    if (!user || !selectedId) {
      setMessages([]);
      return;
    }
    let alive = true;
    const queued: Message[] = [];
    setMessages([]);
    setLoadingMessages(true);
    setMessageError('');
    const belongs = (message: Message) =>
      (message.from_user_id === user.id && message.to_user_id === selectedId) ||
      (message.to_user_id === user.id && message.from_user_id === selectedId);
    const receive = (message: Message) => {
      if (!belongs(message)) return;
      queued.push(message);
      setMessages((previous) => mergeMessages([...previous, message]));
    };
    socket?.on('new_message', receive);
    api
      .getMessages(selectedId)
      .then((data) => {
        if (alive) setMessages(mergeMessages([...data.filter(belongs), ...queued]));
      })
      .catch((reason) => {
        if (alive) setMessageError(errorText(reason));
      })
      .finally(() => {
        if (alive) setLoadingMessages(false);
      });
    return () => {
      alive = false;
      socket?.off('new_message', receive);
    };
  }, [user?.id, selectedId, socket, messageRevision]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [messages.length]);

  function select(personId: number) {
    setSelectedId(personId);
    setSearchParams({ person: String(personId) }, { replace: true });
  }
  async function respond(request: DialogRequest, accept: boolean) {
    if (pendingRequest) return;
    const actor = user?.id;
    setPendingRequest(request.id);
    try {
      if (accept) await api.acceptDialogRequest(request.id);
      else await api.rejectDialogRequest(request.id);
      if (memberRef.current !== actor) return;
      setRequests((previous) => previous.filter((item) => item.id !== request.id));
      if (accept) {
        setPeople((previous) =>
          previous.some((person) => person.id === request.from_user_id)
            ? previous
            : [
                ...previous,
                {
                  id: request.from_user_id,
                  username: request.from_username,
                  role: request.from_role,
                  avatar_url: request.from_avatar_url,
                },
              ],
        );
        select(request.from_user_id);
      }
      setRevision((value) => value + 1);
    } catch (reason) {
      if (memberRef.current === actor) notify(errorText(reason), 'error');
    } finally {
      if (memberRef.current === actor) setPendingRequest(null);
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!user || !selectedId || sending || loadingMessages || messageError) return;
    const actor = user.id;
    const recipient = selectedId;
    const content = (drafts[recipient] ?? '').trim();
    if (!content || content.length > 2000) return;
    setSending(true);
    setMessageError('');
    try {
      const message = await api.sendMessage(recipient, content);
      if (memberRef.current !== actor) return;
      if (selectedRef.current === recipient) setMessages((previous) => mergeMessages([...previous, message]));
      setDrafts((previous) =>
        previous[recipient]?.trim() === content ? { ...previous, [recipient]: '' } : previous,
      );
    } catch (reason) {
      if (memberRef.current === actor) notify(errorText(reason), 'error');
    } finally {
      if (memberRef.current === actor) setSending(false);
    }
  }

  if (!user)
    return (
      <EmptyState
        icon={<MessageCircle size={32} />}
        title="Разговор начинается с интереса"
        description="Войдите, чтобы приглашать собеседников и продолжать диалоги."
        action={
          <button className="button button-primary" onClick={requireAuth}>
            Войти в CSID
          </button>
        }
      />
    );
  return (
    <div className={`dialogs-page ${selected ? 'has-selected-chat' : ''}`}>
      <header className="page-header">
        <div className="eyebrow">Пространство разговора</div>
        <h1>Диалоги</h1>
        <p className="page-description">Мысли становятся яснее, когда ими делятся.</p>
      </header>
      {requests.length > 0 && (
        <section className="surface dialog-requests">
          <div className="section-heading">
            <h2>Приглашения к диалогу</h2>
            <span className="count-pill">{requests.length}</span>
          </div>
          <div className="request-list">
            {requests.map((request) => (
              <div className="request-card" key={request.id}>
                <Avatar name={request.from_username} src={request.from_avatar_url} size="sm" />
                <Link to={`/people/${request.from_user_id}`}>{request.from_username}</Link>
                <div className="request-actions">
                  <button
                    className="button button-secondary"
                    disabled={pendingRequest !== null}
                    onClick={() => void respond(request, true)}
                  >
                    <Check size={16} />
                    Принять
                  </button>
                  <button
                    className="icon-button"
                    disabled={pendingRequest !== null}
                    onClick={() => void respond(request, false)}
                    aria-label={`Отклонить приглашение от ${request.from_username}`}
                  >
                    <X size={17} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
          <button className="button button-secondary" onClick={() => setRevision((value) => value + 1)}>
            Повторить
          </button>
        </div>
      )}
      {loading ? (
        <Spinner />
      ) : (
        <div className={`surface dialogs-layout ${selected ? 'has-selection' : ''}`}>
          <aside className="conversation-list">
            <div className="section-heading">
              <h2>Собеседники</h2>
              <span className="muted">{people.length}</span>
            </div>
            {people.length === 0 ? (
              <div className="conversation-empty">
                <p>Здесь появятся ваши собеседники.</p>
                <p className="muted">Откройте профиль автора и пригласите его к разговору.</p>
                <Link className="text-link" to="/">
                  Найти интересный взгляд <ArrowUpRight size={15} />
                </Link>
              </div>
            ) : (
              people.map((person) => (
                <button
                  className={`conversation-button ${person.id === selectedId ? 'is-active' : ''}`}
                  key={person.id}
                  onClick={() => select(person.id)}
                  aria-pressed={person.id === selectedId}
                >
                  <Avatar name={person.username} src={person.avatar_url} size="md" />
                  <span>
                    <strong>{person.username}</strong>
                    <span className="muted">Личный диалог</span>
                  </span>
                  <ArrowUpRight size={16} />
                </button>
              ))
            )}
          </aside>
          <section className="chat-panel" aria-label="Текущий диалог">
            {selected ? (
              <>
                <header className="chat-header">
                  <button
                    className="icon-button chat-back"
                    aria-label="К списку диалогов"
                    onClick={() => {
                      setSelectedId(null);
                      setSearchParams({});
                    }}
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <Avatar name={selected.username} src={selected.avatar_url} size="sm" />
                  <div>
                    <h2>{selected.username}</h2>
                    <span className="muted">Пространство для двоих</span>
                  </div>
                  <Link
                    className="icon-button"
                    to={`/people/${selected.id}`}
                    aria-label={`Открыть профиль ${selected.username}`}
                  >
                    <ArrowUpRight size={18} />
                  </Link>
                </header>
                <div
                  className="chat-messages"
                  role="log"
                  aria-label={`Сообщения с ${selected.username}`}
                  aria-live="polite"
                >
                  {loadingMessages ? (
                    <Spinner />
                  ) : messages.length === 0 && !messageError ? (
                    <EmptyState
                      title="Начните с простого «привет»"
                      description="Или поделитесь наблюдением, с которого захотелось начать разговор."
                    />
                  ) : (
                    messages.map((message) => (
                      <article
                        className={`message ${message.from_user_id === user.id ? 'is-own' : ''}`}
                        key={message.id}
                      >
                        <p>{message.content}</p>
                        <time dateTime={message.created_at}>{timeText(message.created_at)}</time>
                      </article>
                    ))
                  )}
                  <div ref={endRef} />
                </div>
                {messageError && (
                  <div className="form-error" role="alert">
                    {messageError}
                    <button className="text-link" onClick={() => setMessageRevision((value) => value + 1)}>
                      Загрузить снова
                    </button>
                  </div>
                )}
                <form className="chat-composer" onSubmit={send}>
                  <label htmlFor="message-content" className="sr-only">
                    Ваше сообщение
                  </label>
                  <textarea
                    id="message-content"
                    rows={2}
                    value={drafts[selected.id] ?? ''}
                    onChange={(event) =>
                      setDrafts((previous) => ({ ...previous, [selected.id]: event.target.value }))
                    }
                    maxLength={2000}
                    placeholder="Поделитесь мыслью…"
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="button button-primary"
                    disabled={
                      sending || loadingMessages || !!messageError || !(drafts[selected.id] ?? '').trim()
                    }
                    aria-label="Отправить сообщение"
                  >
                    <Send size={19} />
                  </button>
                  <span className="field-hint">Enter — отправить · Shift + Enter — новая строка</span>
                </form>
              </>
            ) : (
              <EmptyState
                icon={<MessageCircle size={36} />}
                title="Хорошему разговору нужно пространство"
                description="Выберите собеседника слева, чтобы продолжить диалог."
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
