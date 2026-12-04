import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Save } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import type { ChronicleManagement, ChronicleTopic } from '../../../shared/chronicles';
import { api, ApiError } from '../api';
import { useApp } from '../app-context';
import { chronicleDate } from '../chronicle-clock';
import { Spinner } from '../components/ui';

export default function ChronicleManagePage() {
  const { user, requireAuth } = useApp();
  const [plan, setPlan] = useState<ChronicleManagement | null>(null);
  const [topics, setTopics] = useState<ChronicleTopic[]>([]);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  const identity = useRef(user?.id);
  identity.current = user?.id;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setPlan(null);
    setTopics([]);
    setError('');
    setConflict(false);
    setSaved(false);
    setPending(false);
    if (!user || user.is_owner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    api
      .getChronicleManagement()
      .then((result) => {
        if (active) {
          setPlan(result);
          setTopics(result.topics);
        }
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Не удалось загрузить управление.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, revision]);
  const dirty = plan && JSON.stringify(plan.topics) !== JSON.stringify(topics);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function update(index: number, field: keyof ChronicleTopic, value: string) {
    setTopics((previous) => previous.map((topic, i) => (i === index ? { ...topic, [field]: value } : topic)));
    setSaved(false);
  }
  async function save() {
    if (!plan || pending || !requireAuth()) return;
    const account = user?.id;
    setPending(true);
    setSaved(false);
    setError('');
    setConflict(false);
    try {
      const result = await api.updateChronicleManagement(plan.version, topics);
      if (alive.current && identity.current === account) {
        setPlan(result);
        setTopics(result.topics);
        setSaved(true);
      }
    } catch (reason) {
      if (alive.current && identity.current === account) {
        setError(reason instanceof Error ? reason.message : 'Не удалось сохранить темы.');
        setConflict(reason instanceof ApiError && reason.code === 'CHRONICLE_CONFLICT');
      }
    } finally {
      if (alive.current && identity.current === account) setPending(false);
    }
  }
  if (user?.is_owner) return <Navigate to="/admin?section=chronicles" replace />;
  if (loading) return <Spinner />;
  return (
    <div className="chronicles-page chronicles-manage page-enter">
      <Link className="back-link" to="/chronicles">
        <ArrowLeft size={16} />К хроникам
      </Link>
      <header className="chronicles-page-heading">
        <span className="eyebrow">КУРАТОРСКАЯ</span>
        <h1>Следующая глава</h1>
        <p>Подготовьте пять тем. Сообщество выберет одну за первые 24 часа недели.</p>
      </header>
      {!user && (
        <button className="button button-primary" onClick={requireAuth}>
          Войти в аккаунт
        </button>
      )}
      {error && (
        <div className="chronicle-error">
          <p role="alert">{error}</p>
          {conflict ? (
            <button className="button button-secondary" onClick={() => setRevision((v) => v + 1)}>
              Загрузить актуальные темы и заменить черновик
            </button>
          ) : (
            !plan &&
            user && (
              <button className="text-button" onClick={() => setRevision((v) => v + 1)}>
                Повторить
              </button>
            )
          )}
        </div>
      )}
      {plan && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="chronicle-manage-note">
            <strong>Голосование начнётся {chronicleDate(plan.nextStartsAt, true)}</strong>
            <p>
              Текущая неделя продолжится без изменений. Порядок тем определяет победителя при равном числе
              голосов.
            </p>
          </div>
          <fieldset disabled={pending} className="chronicle-editor-fields">
            <legend className="sr-only">Пять тем следующей недели</legend>
            {topics.map((topic, index) => (
              <section className="chronicle-topic-editor" key={index}>
                <h2>
                  <span>{String(index + 1).padStart(2, '0')}</span>Тема {index + 1}
                </h2>
                <label htmlFor={`topic-title-${index}`}>Вопрос для обсуждения</label>
                <input
                  id={`topic-title-${index}`}
                  value={topic.title}
                  minLength={1}
                  maxLength={160}
                  required
                  onChange={(event) => update(index, 'title', event.target.value)}
                />
                <label htmlFor={`topic-description-${index}`}>Вводная к разговору</label>
                <textarea
                  id={`topic-description-${index}`}
                  value={topic.description}
                  minLength={1}
                  maxLength={1000}
                  required
                  rows={3}
                  onChange={(event) => update(index, 'description', event.target.value)}
                />
                <small>{topic.description.length} / 1000</small>
              </section>
            ))}
          </fieldset>
          <div className="chronicle-manage-actions">
            <button className="button button-primary" disabled={pending || !dirty}>
              <Save size={17} />
              {pending ? 'Сохраняем…' : 'Сохранить пять тем'}
            </button>
            <span role="status">
              {saved ? (
                <>
                  <Check size={16} />
                  Темы следующей недели сохранены
                </>
              ) : dirty ? (
                'Есть несохранённые изменения'
              ) : (
                'Используются сохранённые темы'
              )}
            </span>
          </div>
        </form>
      )}
    </div>
  );
}
