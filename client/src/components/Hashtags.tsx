import { useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { completeHashtagInput, hashtagKey, parseHashtagInput } from '../../../shared/hashtags';
import { useHashtags } from '../use-hashtags';
import { russianCount } from '../formatting';

export function HashtagExplorer({
  selected,
  onChoose,
  revision,
}: {
  selected: string;
  onChoose: (tag: string) => void;
  revision: number;
}) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const { tags, loading, error, retry } = useHashtags(query, revision);
  const visible = query || expanded ? tags : tags.slice(0, 4);
  return (
    <section
      className="hashtag-explorer"
      aria-labelledby="hashtag-discovery-title"
      data-expanded={expanded || !!query}
    >
      <div className="hashtag-explorer-heading">
        <div>
          <h3 id="hashtag-discovery-title">Темы для размышлений</h3>
        </div>
        <button
          type="button"
          className="hashtag-expand"
          onClick={() => {
            setExpanded(!expanded);
            if (expanded) setQuery('');
          }}
          aria-expanded={expanded}
          aria-controls="hashtag-catalog"
        >
          {expanded ? 'Свернуть' : 'Все темы'}
          <ChevronDown size={15} />
        </button>
      </div>
      {expanded && (
        <label className="hashtag-search">
          <Search size={15} />
          <span className="sr-only">Поиск хештегов</span>
          <input
            value={query}
            maxLength={100}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Найти хештег"
          />
          {query && (
            <button type="button" aria-label="Очистить поиск хештегов" onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          )}
        </label>
      )}
      <div id="hashtag-catalog" className="hashtag-options" aria-busy={loading}>
        <button
          type="button"
          className={`hashtag-chip ${!selected ? 'is-selected' : ''}`}
          aria-pressed={!selected}
          onClick={() => onChoose('')}
        >
          Все наблюдения
        </button>
        {!loading &&
          !error &&
          visible.map(({ tag, count }) => (
            <button
              type="button"
              className={`hashtag-chip ${hashtagKey(selected) === hashtagKey(tag) ? 'is-selected' : ''}`}
              aria-pressed={hashtagKey(selected) === hashtagKey(tag)}
              key={hashtagKey(tag)}
              onClick={() => onChoose(tag)}
            >
              <span>#{hashtagKey(tag)}</span>
              <span
                className="hashtag-count"
                aria-label={russianCount(count, ['наблюдение', 'наблюдения', 'наблюдений'])}
              >
                {count}
              </span>
            </button>
          ))}
        {loading && (
          <span className="hashtag-status" role="status">
            Ищем темы…
          </span>
        )}
      </div>
      {error ? (
        <p className="hashtag-status" role="alert">
          {error}{' '}
          <button type="button" className="text-button" onClick={retry}>
            Повторить
          </button>
        </p>
      ) : !loading && !tags.length ? (
        <p className="hashtag-status" role="status">
          Такого хештега пока нет. Его можно добавить к своему наблюдению.
        </p>
      ) : null}
      {selected && (
        <div className="hashtag-active" role="status">
          <span>
            Наблюдения по <strong>#{hashtagKey(selected)}</strong>
          </span>
          <button type="button" onClick={() => onChoose('')} aria-label="Сбросить выбранный хештег">
            <X size={14} /> Сбросить
          </button>
        </div>
      )}
    </section>
  );
}

export function HashtagPicker({
  tags,
  input,
  onTagsChange,
  onInputChange,
}: {
  tags: string[];
  input: string;
  onTagsChange: (tags: string[]) => void;
  onInputChange: (input: string) => void;
}) {
  const [error, setError] = useState('');
  const suggestionQuery = (input.split(/[,;\n]+|\s+(?=#)/u).at(-1) ?? '').trim().slice(0, 100);
  const { tags: suggestions, loading, error: loadError, retry } = useHashtags(suggestionQuery);
  const add = (value: string, suggestion = false) => {
    try {
      onTagsChange(suggestion ? completeHashtagInput(input, value, tags) : parseHashtagInput(value, tags));
      onInputChange('');
      setError('');
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  const remove = (value: string) => {
    onTagsChange(tags.filter((tag) => hashtagKey(tag) !== hashtagKey(value)));
    setError('');
  };
  return (
    <section className="field hashtag-picker" aria-labelledby="hashtag-picker-title">
      <div className="section-heading">
        <label id="hashtag-picker-title" htmlFor="observation-tag">
          Хештеги
        </label>
        <span className="muted" aria-live="polite">
          {tags.length} / 10
        </span>
      </div>
      <p className="hashtag-intro">Помогите людям найти вашу мысль. Выберите темы или придумайте свою.</p>
      {tags.length > 0 && (
        <div className="hashtag-options selected-hashtags" aria-label="Выбранные хештеги">
          {tags.map((tag) => (
            <button
              type="button"
              className="hashtag-chip is-selected"
              key={hashtagKey(tag)}
              onClick={() => remove(tag)}
              aria-label={`Убрать хештег ${hashtagKey(tag)}`}
            >
              #{hashtagKey(tag)} <X size={13} />
            </button>
          ))}
        </div>
      )}
      <div className="field-row">
        <input
          id="observation-tag"
          value={input}
          maxLength={500}
          aria-describedby="hashtag-hint"
          aria-invalid={!!error}
          onChange={(event) => {
            onInputChange(event.target.value);
            setError('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              add(input);
            }
          }}
          placeholder="#этика или свой хештег"
        />
        <button
          className="button button-secondary"
          type="button"
          disabled={!input.trim()}
          onClick={() => add(input)}
        >
          <Plus size={15} /> Добавить
        </button>
      </div>
      <span className="field-hint" id="hashtag-hint">
        Enter — добавить. Несколько тегов: #свобода #сознание. До 40 символов в каждом.
      </span>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="hashtag-suggestions">
        <span className="eyebrow">{input.trim() ? 'ПОДХОДЯЩИЕ ХЕШТЕГИ' : 'МОЖНО НАЧАТЬ С ЭТИХ ТЕМ'}</span>
        <div className="hashtag-options" aria-busy={loading}>
          {loading ? (
            <span className="hashtag-status" role="status">
              Подбираем темы…
            </span>
          ) : loadError ? (
            <span className="hashtag-status">
              Подсказки недоступны. Можно добавить свой хештег.{' '}
              <button type="button" className="text-button" onClick={retry}>
                Повторить
              </button>
            </span>
          ) : (
            suggestions.slice(0, 12).map(({ tag }) => {
              const selected = tags.some((value) => hashtagKey(value) === hashtagKey(tag));
              return (
                <button
                  type="button"
                  className={`hashtag-chip ${selected ? 'is-selected' : ''}`}
                  key={hashtagKey(tag)}
                  aria-pressed={selected}
                  disabled={!selected && tags.length >= 10}
                  onClick={() => (selected ? remove(tag) : add(tag, true))}
                >
                  {selected ? <Check size={13} /> : <Plus size={13} />} #{hashtagKey(tag)}
                </button>
              );
            })
          )}
          {!loading && !loadError && !suggestions.length && (
            <span className="hashtag-status">Новая тема? Добавьте свой хештег кнопкой выше.</span>
          )}
        </div>
      </div>
    </section>
  );
}
