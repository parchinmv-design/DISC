import { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Compass, Lightbulb } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { findPhilosopher, philosopherEras } from '../data/philosophers';

export default function PhilosopherPage() {
  const { slug } = useParams();
  const { search } = useLocation();
  const person = findPhilosopher(slug);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previous = document.title;
    document.title = `${person?.name ?? 'Очерк не найден'} · Хроники философов · CSID`;
    heading.current?.focus({ preventScroll: true });
    return () => {
      document.title = previous;
    };
  }, [person]);
  const catalog = `/philosophers${search}`;
  if (!person)
    return (
      <div className="philosopher-reader philosopher-empty">
        <BookOpen size={28} />
        <h1 ref={heading} tabIndex={-1}>
          Такого очерка пока нет
        </h1>
        <p>Выберите мыслителя в каталоге хроник.</p>
        <Link to={catalog} className="button button-primary">
          <ArrowLeft size={16} />К философам
        </Link>
      </div>
    );
  return (
    <div className="philosopher-reader page-enter" key={person.slug}>
      <Link to={catalog} className="philosopher-back">
        <ArrowLeft size={16} />
        Хроники философов
      </Link>
      <article className="philosopher-essay">
        <header className="philosopher-essay-heading">
          <span className="eyebrow">{philosopherEras.find((era) => era.id === person.era)?.label}</span>
          <h1 ref={heading} tabIndex={-1}>
            {person.name}
          </h1>
          <p className="philosopher-essay-dates">
            {person.years}
            <span aria-hidden="true"> / </span>
            {person.place}
          </p>
          <ul className="philosopher-traditions" aria-label="Направления мысли">
            {person.traditions.map((tradition) => (
              <li key={tradition}>{tradition}</li>
            ))}
          </ul>
          <p className="philosopher-essay-lead">{person.summary}</p>
        </header>
        <nav className="philosopher-toc" aria-label="В этом очерке">
          <a href="#context">Контекст</a>
          <a href="#ideas">Идеи</a>
          <a href="#everyday">В жизни</a>
          <a href="#reading">Что читать</a>
          <a href="#sources">Источники</a>
        </nav>
        <section id="context" className="philosopher-prose">
          <h2>Жизнь и влияние</h2>
          <p>{person.context}</p>
        </section>
        <section id="ideas" className="philosopher-prose">
          <h2>Три идеи, с которых стоит начать</h2>
          <ol className="philosopher-ideas">
            {person.ideas.map((idea, index) => (
              <li key={idea.title}>
                <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{idea.title}</h3>
                  <p>{idea.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section id="everyday" className="philosopher-prose philosopher-everyday">
          <h2>
            <Lightbulb size={20} aria-hidden="true" />
            Как это связано с жизнью
          </h2>
          <p className="philosopher-situation">{person.everyday.situation}</p>
          <p>{person.everyday.perspective}</p>
          <span className="philosopher-small-note">Поясняющий пример редакции CSID</span>
        </section>
        <aside className="philosopher-caution philosopher-prose">
          <h2>Важная оговорка</h2>
          <p>{person.misconception}</p>
        </aside>
        <section id="reading" className="philosopher-prose">
          <h2>
            <BookOpen size={20} aria-hidden="true" />С чего начать чтение
          </h2>
          <ul className="philosopher-reading-list">
            {person.works.map((work) => (
              <li key={work.title}>
                <h3>{work.title}</h3>
                <p>{work.note}</p>
              </li>
            ))}
          </ul>
        </section>
        <section
          className="philosopher-question philosopher-prose"
          aria-labelledby="philosopher-question-heading"
        >
          <span className="eyebrow">ВОПРОС К СЕБЕ</span>
          <h2 id="philosopher-question-heading">{person.question}</h2>
          <p>Можно сохранить этот вопрос в мыслях — или начать с него своё наблюдение.</p>
          <Link to="/create" className="text-button">
            <Compass size={16} />
            Создать наблюдение
            <ArrowRight size={16} />
          </Link>
        </section>
        <section id="sources" className="philosopher-sources">
          <h2>Источники и дальнейшее чтение</h2>
          <p>
            Очерк подготовлен по энциклопедическим статьям. Идеи изложены кратко; детали и разные
            интерпретации — в источниках на английском языке. Проверено 30 октября 2026 года.
          </p>
          <ul>
            {person.sources.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title}
                  <ArrowUpRight size={16} aria-hidden="true" />
                  <span className="sr-only"> (откроется в новой вкладке)</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </article>
      <section className="philosopher-related" aria-labelledby="philosopher-related-heading">
        <h2 id="philosopher-related-heading">Продолжить знакомство</h2>
        <div>
          {person.related.map((related) => {
            const next = findPhilosopher(related)!;
            return (
              <Link to={`/philosophers/${next.slug}${search}`} key={next.slug}>
                <span>
                  <strong>{next.name}</strong>
                  <span>{next.traditions[0]}</span>
                </span>
                <ArrowRight size={17} />
              </Link>
            );
          })}
        </div>
      </section>
      <Link to={catalog} className="philosopher-back">
        <ArrowLeft size={16} />
        Все философы
      </Link>
    </div>
  );
}
