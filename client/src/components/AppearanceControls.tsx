import { Check, ChevronDown } from 'lucide-react';
import { themeGroups, themeLabels } from '../../../shared/settings';
import { fontIds, patternIds, type AppearanceSettings, type PatternId } from '../../../shared/types';
import { themePreviews } from '../appearance';

const patternLabels: Record<PatternId, string> = {
  none: 'Стандартный',
  dots: 'Точки',
  grid: 'Сетка',
  diagonal: 'Диагонали',
  orbits: 'Орбиты',
  waves: 'Волны',
};
const fonts = [
  'Стандартный · Onest',
  'Golos Text',
  'Manrope',
  'Onest',
  'Montserrat',
  'Noto Sans',
  'Noto Serif',
];
export function AppearanceControls({
  value,
  disabled,
  onChange,
}: {
  value: AppearanceSettings;
  disabled: boolean;
  onChange: (key: keyof AppearanceSettings, value: string | number) => void;
}) {
  const selected = themePreviews[value.theme] ?? themePreviews.sage;
  return (
    <section className="surface appearance-controls" aria-label="Оформление сайта">
      <details className="theme-picker">
        <summary>
          <span className="palette-swatch" aria-hidden="true">
            <i style={{ background: selected.background }} />
            <i style={{ background: selected.accent }} />
          </span>
          <span className="theme-picker-label">
            <strong>Цветовая тема · {themeLabels[value.theme] ?? themeLabels.sage}</strong>
            <small>
              Фон: {selected.tone.toLowerCase()} · Акцент: {selected.color}
            </small>
          </span>
          <ChevronDown size={15} />
        </summary>
        <div className="theme-picker-content">
          <header className="appearance-controls-heading">
            <span>Слева — фон, справа — акцент</span>
          </header>
          <div className="appearance-palettes">
            {themeGroups.map((group) => (
              <fieldset disabled={disabled} key={group.label}>
                <legend>{group.label}</legend>
                <div className="palette-options">
                  {group.ids.map((theme) => {
                    const palette = themePreviews[theme];
                    return (
                      <label
                        className="palette-choice"
                        key={theme}
                        title={`Основной фон: ${palette.tone.toLowerCase()}. Дополнительный цвет: ${palette.color}.`}
                      >
                        <input
                          className="sr-only"
                          type="radio"
                          name="theme"
                          value={theme}
                          checked={value.theme === theme}
                          onChange={() => onChange('theme', theme)}
                        />
                        <span className="palette-swatch" aria-hidden="true">
                          <i style={{ background: palette.background }} />
                          <i style={{ background: palette.accent }} />
                        </span>
                        <span className="palette-label">
                          <strong>{themeLabels[theme]}</strong>
                          <small>
                            {palette.tone} / {palette.color}
                          </small>
                        </span>
                        <Check size={13} className="palette-check" aria-hidden="true" />
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </div>
      </details>
      <fieldset className="background-picker" disabled={disabled}>
        <legend>
          Узор фона <span>на всех страницах</span>
        </legend>
        <div className="pattern-options">
          {patternIds.map((pattern) => (
            <label className="pattern-choice" data-pattern={pattern} key={pattern}>
              <input
                className="sr-only"
                type="radio"
                name="pattern"
                value={pattern}
                checked={value.pattern === pattern}
                onChange={() => onChange('pattern', pattern)}
              />
              <span className="pattern-sample" aria-hidden="true" />
              <span>{patternLabels[pattern]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <details className="appearance-advanced">
        <summary>
          <span>Шрифт, размеры и пример</span>
          <ChevronDown size={15} />
        </summary>
        <div className="appearance-advanced-content">
          <div className="appearance-font">
            <label htmlFor="settings-font">Шрифт</label>
            <select
              id="settings-font"
              value={value.font}
              disabled={disabled}
              onChange={(event) => onChange('font', event.target.value)}
            >
              {fontIds.map((font, index) => (
                <option key={font} value={font}>
                  {fonts[index]}
                </option>
              ))}
            </select>
          </div>
          <div className="reading-controls">
            {(
              [
                ['weight', 'Насыщенность', 'Жирность текста относительно стандартного начертания'],
                ['textSize', 'Текст', 'Наблюдения, рефлексии, сообщения и их ввод'],
                ['headingSize', 'Заголовки', 'Названия страниц, карточек и разделов'],
                ['interfaceSize', 'Интерфейс', 'Меню, кнопки, подписи и превью ленты'],
              ] as const
            ).map(([key, label, hint]) => (
              <div className="reading-control" key={key}>
                <label htmlFor={`settings-${key}`}>
                  {label}
                  <output htmlFor={`settings-${key}`}>
                    {value[key] > 0 ? '+' : ''}
                    {value[key]}
                  </output>
                </label>
                <input
                  id={`settings-${key}`}
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  value={value[key]}
                  disabled={disabled}
                  aria-describedby={`hint-${key}`}
                  onChange={(e) => onChange(key, Number(e.target.value))}
                />
                <span id={`hint-${key}`} className="sr-only">
                  {hint}. Ноль — стандартное оформление.
                </span>
              </div>
            ))}
          </div>
          <div className="appearance-preview" aria-label="Пример наблюдения и сообщения">
            <h2>Между словами</h2>
            <p className="reading-sample">Мысль становится яснее, когда встречает другой взгляд.</p>
            <p className="reflexion-content">А что думаете вы?</p>
            <p className="message-bubble">Внимание меняет разговор.</p>
          </div>
        </div>
      </details>
      <p className="appearance-footnote">
        Изменения видны сразу. Чтобы оставить их, нажмите «Сохранить изменения».
      </p>
    </section>
  );
}
