import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { interestError, interestSuggestions, philosophySuggestions } from '../../../shared/profile';
import type { ProfilePatch } from '../../../shared/types';

export function ProfileDetailsFields({
  value,
  onChange,
  disabled,
  draft,
  onDraftChange: setDraft,
}: {
  value: Required<Pick<ProfilePatch, 'philosophy' | 'gender' | 'interests'>>;
  onChange: (value: Required<Pick<ProfilePatch, 'philosophy' | 'gender' | 'interests'>>) => void;
  disabled: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
}) {
  const [error, setError] = useState('');
  function add(input: string) {
    const reason = interestError(input, value.interests);
    if (reason) {
      setError(reason);
      return;
    }
    onChange({ ...value, interests: [...value.interests, input.trim().replace(/\s+/gu, ' ')] });
    setDraft('');
    setError('');
  }
  return (
    <>
      <div className="field">
        <label htmlFor="settings-philosophy">
          Философская позиция <span className="optional-label">необязательно</span>
        </label>
        <input
          id="settings-philosophy"
          list="philosophy-suggestions"
          placeholder="Выберите направление или напишите своё"
          maxLength={30}
          value={value.philosophy}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, philosophy: event.target.value })}
          aria-describedby="philosophy-hint"
        />
        <datalist id="philosophy-suggestions">
          {philosophySuggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        <p className="field-hint" id="philosophy-hint">
          Например, стоицизм или философия любимого автора. {value.philosophy.length}/30
        </p>
        <div className="suggestion-row" aria-label="Предложенные философские направления">
          {philosophySuggestions.slice(0, 6).map((item) => (
            <button
              type="button"
              className={`interest-chip ${value.philosophy === item ? 'is-selected' : ''}`}
              key={item}
              disabled={disabled}
              onClick={() => onChange({ ...value, philosophy: item })}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="settings-gender">
          Пол <span className="optional-label">необязательно</span>
        </label>
        <select
          id="settings-gender"
          value={value.gender ?? ''}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...value, gender: (event.target.value || null) as 'male' | 'female' | null })
          }
        >
          <option value="">Не указывать</option>
          <option value="male">Мужчина</option>
          <option value="female">Женщина</option>
        </select>
      </div>
      <fieldset className="interest-fieldset" disabled={disabled}>
        <legend>
          Интересы <span className="optional-label">{value.interests.length}/5</span>
        </legend>
        <div className="selected-interests" aria-label="Выбранные интересы">
          {value.interests.map((item) => (
            <button
              className="interest-chip is-selected"
              type="button"
              key={item}
              aria-label={`Убрать интерес ${item}`}
              onClick={() => {
                onChange({ ...value, interests: value.interests.filter((current) => current !== item) });
                setError('');
              }}
            >
              {item}
              <X size={14} />
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="settings-interest">
          Добавить свой интерес
        </label>
        <div className="interest-entry">
          <input
            id="settings-interest"
            placeholder="Свой интерес, до двух слов"
            maxLength={30}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                add(draft);
              }
            }}
            aria-describedby="interest-hint"
          />
          <button
            className="button button-secondary"
            type="button"
            onClick={() => add(draft)}
            disabled={value.interests.length >= 5}
            aria-label="Добавить интерес"
          >
            <Plus size={18} />
          </button>
        </div>
        <p className="field-hint" id="interest-hint">
          До пяти интересов, по одному или два слова. Добавьте кнопкой + или Enter.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="suggestion-row" aria-label="Предложенные интересы">
          {interestSuggestions
            .filter((item) => !value.interests.includes(item))
            .map((item) => (
              <button
                className="interest-chip"
                type="button"
                key={item}
                disabled={value.interests.length >= 5}
                onClick={() => add(item)}
              >
                {item}
                <Plus size={12} />
              </button>
            ))}
        </div>
      </fieldset>
    </>
  );
}
