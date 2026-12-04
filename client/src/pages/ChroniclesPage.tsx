import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, History, LockKeyhole, MessageCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ChronicleRound } from '../../../shared/chronicles';
import { api } from '../api';
import { useApp } from '../app-context';
import { chronicleDate } from '../chronicle-clock';
import { russianCount } from '../formatting';
import { ChronicleSpotlight } from '../components/ChronicleSpotlight';
import { ChroniclesNav } from '../components/ChroniclesNav';

export default function ChroniclesPage() {
  const { user } = useApp();
  const identity = user?.id ?? 'guest';
  const [items, setItems] = useState<ChronicleRound[]>([]);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [cycle, setCycle] = useState<number>();
  const changeCycle = useCallback((id: number) => {
    setOffset(0);
    setCycle(id);
  }, []);
  useEffect(() => {
    setItems([]);
    setOffset(0);
  }, [identity]);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api
      .getChronicleArchive(offset)
      .then((result) => {
        if (!alive) return;
        setItems((previous) =>
          offset === 0
            ? result.items
            : [...new Map([...previous, ...result.items].map((item) => [item.id, item])).values()],
        );
        setMore(result.hasMore);
      })
      .catch((reason) => {
        if (alive) setError(reason instanceof Error ? reason.message : 'Не удалось загрузить архив.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [identity, offset, revision, cycle]);
  return (
    <div className="chronicles-page page-enter">
      <ChroniclesNav />
      <header className="chronicles-page-heading">
        <span className="eyebrow">ПАМЯТЬ СООБЩЕСТВА</span>
        <h1>Хроники наблюдений</h1>
        <p>Одна тема. Неделя разных взглядов. Разговор, к которому можно вернуться.</p>
      </header>
      <ChronicleSpotlight expanded onCycle={changeCycle} />
      <section className="chronicles-archive" aria-labelledby="archive-heading" aria-busy={loading}>
        <div className="section-heading">
          <h2 id="archive-heading">
            <History size={19} />
            Прошедшие обсуждения
          </h2>
          <span className="muted">Только для чтения</span>
        </div>
        {!items.length && !loading && !error && (
          <div className="chronicles-empty">
            <History size={27} />
            <h3>Первая глава ещё пишется</h3>
            <p>
              Здесь появится обсуждение, когда завершится первая неделя. Ответы, оценки и результаты
              голосования останутся на своих местах.
            </p>
          </div>
        )}
        {items.map((round) => (
          <ArchiveEntry key={round.id} round={round} />
        ))}
        {loading && (
          <div className="chronicles-loading" role="status" aria-label="Загрузка архива">
            <div className="chronicle-skeleton" />
            <div className="chronicle-skeleton short" />
          </div>
        )}
        {error && (
          <div className="chronicle-error">
            <p role="alert">{error}</p>
            <button className="button button-secondary" onClick={() => setRevision((v) => v + 1)}>
              Попробовать снова
            </button>
          </div>
        )}
        {more && !loading && !error && (
          <button
            className="button button-secondary chronicle-load-more"
            onClick={() => setOffset(items.length)}
          >
            Ещё обсуждения
          </button>
        )}
      </section>
      <p className="chronicles-explainer">
        <span>24 ч — выбираем</span>
        <ArrowRight size={14} />
        <span>144 ч — обсуждаем</span>
        <ArrowRight size={14} />
        <span>Сохраняем в хрониках</span>
      </p>
    </div>
  );
}

function ArchiveEntry({ round }: { round: ChronicleRound }) {
  const winner = round.options.find((option) => option.id === round.winnerId);
  return (
    <article className="chronicle-entry">
      <div className="chronicle-entry-meta">
        <span>ГЛАВА {String(round.number).padStart(2, '0')}</span>
        <span>
          {chronicleDate(round.startsAt)} — {chronicleDate(round.endsAt)}
        </span>
        <LockKeyhole size={13} />
      </div>
      <h3>
        <Link to={`/observations/${round.observationId}`}>{winner?.title}</Link>
      </h3>
      <p>{winner?.description}</p>
      <div className="chronicle-entry-footer">
        <span>
          <MessageCircle size={14} />
          {russianCount(round.reflexionCount, ['рефлексия', 'рефлексии', 'рефлексий'])}
          <span className="meta-divider">·</span>
          {russianCount(round.reactionCount, ['оценка', 'оценки', 'оценок'])}
        </span>
        <Link to={`/observations/${round.observationId}`} className="text-button">
          Читать разговор
          <ArrowRight size={15} />
        </Link>
      </div>
      <details className="chronicle-results">
        <summary>
          Результаты голосования · {russianCount(round.totalVotes, ['голос', 'голоса', 'голосов'])}
        </summary>
        <ol>
          {round.options.map((option) => (
            <li key={option.id} className={option.id === round.winnerId ? 'is-winner' : ''}>
              <span>
                {option.title}
                {option.id === round.winnerId && <small>Выбранная тема</small>}
              </span>
              <strong>{option.votes}</strong>
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}
