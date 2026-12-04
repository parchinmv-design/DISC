import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, Vote } from 'lucide-react';
import type { ChronicleCurrent, ChronicleRound } from '../../../shared/chronicles';
import { api } from '../api';
import { useApp } from '../app-context';
import { russianCount } from '../formatting';

export function ChroniclePoll({
  round,
  expired,
  onVoted,
}: {
  round: ChronicleRound;
  expired: boolean;
  onVoted: (data: ChronicleCurrent) => void;
}) {
  const { user, requireAuth } = useApp();
  const [selected, setSelected] = useState<number | null>(round.myVote);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  const requestKey = `${round.id}:${user?.id ?? 'guest'}`;
  const key = useRef(requestKey);
  const generation = useRef(0);
  if (key.current !== requestKey) generation.current++;
  key.current = requestKey;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    setSelected(round.myVote);
    setPending(false);
    setError('');
  }, [round.id, round.myVote, user?.id]);
  async function vote() {
    if (pending || selected === null || expired || !requireAuth()) return;
    const sentKey = requestKey;
    const sentGeneration = generation.current;
    setPending(true);
    setError('');
    try {
      const result = await api.voteChronicle(round.id, selected);
      if (alive.current && key.current === sentKey && generation.current === sentGeneration) onVoted(result);
    } catch (reason) {
      if (alive.current && key.current === sentKey && generation.current === sentGeneration)
        setError(reason instanceof Error ? reason.message : 'Не удалось сохранить голос.');
    } finally {
      if (alive.current && key.current === sentKey && generation.current === sentGeneration)
        setPending(false);
    }
  }
  return (
    <form
      className="chronicle-poll"
      onSubmit={(event) => {
        event.preventDefault();
        void vote();
      }}
    >
      <fieldset disabled={pending || expired}>
        <legend className="sr-only">Какую тему обсудим на этой неделе?</legend>
        {round.options.map((option) => {
          const percent = round.totalVotes ? Math.round((option.votes / round.totalVotes) * 100) : 0;
          return (
            <label
              className={`chronicle-option ${selected === option.id ? 'is-selected' : ''}`}
              key={option.id}
              style={{ '--vote-share': `${percent}%` } as CSSProperties}
            >
              <input
                type="radio"
                name={`chronicle-${round.id}`}
                value={option.id}
                checked={selected === option.id}
                onChange={() => setSelected(option.id)}
              />
              <span className="chronicle-radio" aria-hidden="true">
                {selected === option.id && <Check size={12} />}
              </span>
              <span className="chronicle-option-title">
                {option.title}
                {round.myVote === option.id && <small>Ваш голос</small>}
              </span>
              <span
                className="chronicle-option-count"
                aria-label={`${russianCount(option.votes, ['голос', 'голоса', 'голосов'])}, ${percent} процентов`}
              >
                {percent}%<small>{option.votes}</small>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="chronicle-poll-footer">
        <p>
          {round.myVote === null
            ? 'Один аккаунт — один голос.'
            : 'Голос сохранён. До конца голосования выбор можно изменить.'}
        </p>
        <button
          className="button button-primary"
          disabled={pending || expired || selected === null || selected === round.myVote}
        >
          <Vote size={16} />
          {pending ? 'Сохраняем…' : round.myVote === null ? 'Голосовать' : 'Изменить выбор'}
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="chronicle-rule">
        При равенстве голосов побеждает тема выше в списке. Если голосов нет — первая.
      </p>
    </form>
  );
}
