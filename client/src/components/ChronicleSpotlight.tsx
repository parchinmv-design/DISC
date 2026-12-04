import { ArrowRight, ChevronDown, Clock3, History, MessageCircle, Pin } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import { useChronicle } from '../use-chronicle';
import { chronicleCountdown, chronicleDate } from '../chronicle-clock';
import { russianCount } from '../formatting';
import { ChroniclePoll } from './ChroniclePoll';

export function ChronicleSpotlight({
  expanded = false,
  onCycle,
}: {
  expanded?: boolean;
  onCycle?: (id: number) => void;
}) {
  const { data, now, error, refresh, accept } = useChronicle();
  useEffect(() => {
    if (data) onCycle?.(data.current.id);
  }, [data?.current.id, onCycle]);
  if (!data)
    return (
      <section
        className="chronicle-spotlight chronicle-loading"
        aria-label="Обсуждение недели"
        aria-busy={!error}
      >
        {error ? (
          <div className="chronicle-error">
            <p role="alert">{error}</p>
            <button className="text-button" onClick={refresh}>
              Повторить
            </button>
          </div>
        ) : (
          <>
            <span className="eyebrow">ХРОНИКИ НАБЛЮДЕНИЙ</span>
            <div className="chronicle-skeleton" />
            <div className="chronicle-skeleton short" />
          </>
        )}
      </section>
    );
  const round = data.current;
  const voting = round.phase === 'voting';
  const winner = round.options.find((option) => option.id === round.winnerId);
  const deadline = voting ? round.votingEndsAt : round.endsAt;
  return (
    <section
      className={`chronicle-spotlight ${voting ? 'is-voting' : 'is-discussing'}`}
      aria-label="Обсуждение недели"
    >
      <div className="chronicle-topline">
        <span className="chronicle-kicker">
          <Pin size={13} />
          {voting ? 'ВЫБИРАЕМ ТЕМУ НЕДЕЛИ' : 'ОБСУЖДЕНИЕ НЕДЕЛИ'}
        </span>
        {!expanded && (
          <Link to="/chronicles" className="chronicle-archive-link">
            <History size={14} />
            <span>Хроники</span>
            <ArrowRight size={13} />
          </Link>
        )}
      </div>
      <div className="chronicle-heading-row">
        <h2>{voting ? 'О чём поговорим вместе?' : winner?.title}</h2>
        <span className="chronicle-number">№ {String(round.number).padStart(2, '0')}</span>
      </div>
      <div className="chronicle-statusline">
        <span className={`chronicle-status ${voting ? '' : 'live'}`}>
          {voting ? 'Голосование · 24 часа' : 'Разговор · 144 часа'}
        </span>
        <span className="chronicle-countdown" title={`До ${chronicleDate(deadline, true)}`}>
          <Clock3 size={13} />
          {chronicleCountdown(deadline - now)}
        </span>
      </div>
      {voting ? (
        expanded ? (
          <ChroniclePoll key={round.id} round={round} expired={now >= deadline} onVoted={accept} />
        ) : (
          <details className="compact-weekly-poll">
            <summary>
              <span>
                {round.myVote === null
                  ? 'Выбрать тему из пяти вариантов'
                  : 'Посмотреть результаты и свой голос'}
              </span>
              <ChevronDown size={17} />
            </summary>
            <ChroniclePoll key={round.id} round={round} expired={now >= deadline} onVoted={accept} />
          </details>
        )
      ) : (
        <>
          <p className="chronicle-description">{winner?.description}</p>
          <div className="chronicle-discussion-footer">
            <span>
              <MessageCircle size={15} />
              {russianCount(round.reflexionCount, ['рефлексия', 'рефлексии', 'рефлексий'])}
              <span className="meta-divider">·</span>
              {russianCount(round.totalVotes, ['голос', 'голоса', 'голосов'])} за тему
            </span>
            {round.observationId && (
              <Link className="button button-primary" to={`/observations/${round.observationId}`}>
                К обсуждению
                <ArrowRight size={16} />
              </Link>
            )}
          </div>
        </>
      )}
      {error && (
        <div className="chronicle-error">
          <p role="alert">{error}</p>
          <button className="text-button" onClick={refresh}>
            Обновить
          </button>
        </div>
      )}
      {expanded && (
        <p className="chronicle-schedule">
          {chronicleDate(round.startsAt)} — {chronicleDate(round.endsAt)} · После завершения разговор и оценки
          сохранятся в архиве.
          <br />
          {data.canManage && (
            <Link to="/chronicles/manage">
              Подготовить темы следующей недели <ArrowRight size={13} />
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
