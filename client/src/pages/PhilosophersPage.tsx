import { useEffect, useRef } from 'react';
import { ArrowRight, BookOpen, ChevronDown, Search, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChroniclesNav } from '../components/ChroniclesNav';
import { filterPhilosophers, philosopherEras, philosophers } from '../data/philosophers';
import { russianCount } from '../formatting';

export default function PhilosophersPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const era = params.get('era') ?? '';
  const activeEra = philosopherEras.some((item) => item.id === era) ? era : '';
  const people = filterPhilosophers(query, activeEra);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const previous = document.title;
    document.title = 'Хроники философов · CSID';
    return () => {
      document.title = previous;
    };
  }, []);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === 'q' });
  };
  const reset = () => {
    setParams({});
    input.current?.focus();
  };
  return (
    <div className="philosophers-page page-enter">
      <ChroniclesNav />
      <header className="philosophers-heading">
        <div>
          <span className="eyebrow">ЛЮДИ И ИДЕИ</span>
          <h1>Хроники философов</h1>
          <p>Кто они, что предложили и как их идеи связаны с нашей жизнью.</p>
        </div>
        <span className="philosophers-edition">
          <BookOpen size={18} />
          {philosophers.length} очерков<span>от древности до XX века</span>
        </span>
      </header>
      <details className="philosopher-entry-points">
        <summary>
          Не знаете, с чего начать?
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <div>
          <Link to="/philosophers/epictetus">Как жить?</Link>
          <Link to="/philosophers/hume">Что мы можем знать?</Link>
          <Link to="/philosophers/beauvoir">Что значит быть свободным?</Link>
        </div>
      </details>
      <section className="philosopher-catalog" aria-label="Каталог философов">
        <div className="philosopher-search">
          <label htmlFor="philosopher-search">
            <Search size={17} />
            Найти мыслителя или идею
          </label>
          <div>
            <input
              ref={input}
              id="philosopher-search"
              type="search"
              value={query}
              maxLength={120}
              placeholder="Имя, направление или книга"
              onChange={(event) => update('q', event.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Очистить поиск"
                onClick={() => {
                  update('q', '');
                  input.current?.focus();
                }}
              >
                <X size={17} />
              </button>
            )}
          </div>
        </div>
        <label className="philosopher-era-select">
          <span>Эпоха</span>
          <select value={activeEra} onChange={(event) => update('era', event.target.value)}>
            <option value="">Все эпохи</option>
            {philosopherEras.map((item) => (
              <option value={item.id} key={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="philosopher-era-filters" role="group" aria-label="Фильтр по эпохе">
          {[{ id: '', label: 'Все эпохи' }, ...philosopherEras].map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={activeEra === item.id}
              onClick={() => update('era', item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="philosopher-catalog-meta">
          <span role="status">{russianCount(people.length, ['мыслитель', 'мыслителя', 'мыслителей'])}</span>
          <span>В хронологическом порядке</span>
        </div>
        {people.length ? (
          <div className="philosopher-index">
            {people.map((person) => (
              <article key={person.slug} className="philosopher-index-entry">
                <Link
                  to={{ pathname: `/philosophers/${person.slug}`, search: params.toString() }}
                  aria-label={`Читать: ${person.name}`}
                >
                  <span className="philosopher-index-number" aria-hidden="true">
                    {String(philosophers.indexOf(person) + 1).padStart(2, '0')}
                  </span>
                  <div className="philosopher-index-content">
                    <div className="philosopher-card-meta">
                      <span>{person.place}</span>
                      <ArrowRight size={18} aria-hidden="true" />
                    </div>
                    <h2>{person.name}</h2>
                    <p className="philosopher-years">{person.years}</p>
                    <p className="philosopher-card-summary">{person.summary}</p>
                    <span className="philosopher-card-tradition">{person.traditions[0]}</span>
                  </div>
                </Link>
              </article>
            ))}
          </div>
        ) : (
          <div className="philosopher-empty">
            <Search size={25} />
            <h2>Пока никого не нашли</h2>
            <p>Попробуйте другое имя, идею или снимите фильтр эпохи.</p>
            <button className="button button-secondary" onClick={reset}>
              Сбросить поиск и фильтры
            </button>
          </div>
        )}
      </section>
      <aside className="philosopher-editorial-note">
        <BookOpen size={18} aria-hidden="true" />
        <p>
          Вводная подборка для знакомства с философией. Каждый очерк содержит источники и маршрут чтения.
          Бытовые примеры — наши пояснения, а вопросы — приглашение подумать.
        </p>
      </aside>
    </div>
  );
}
