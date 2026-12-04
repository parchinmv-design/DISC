import { useEffect, useState } from 'react';
import { ArrowUpRight, Newspaper } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import type { PhilosophyNews as News } from '../../../shared/news';
import { useApp } from '../app-context';

export function PhilosophyNews({ compact = false }: { compact?: boolean }) {
  const { loading } = useApp();
  const [news, setNews] = useState<News | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loading) return;
    let active = true;
    api
      .getPhilosophyNews()
      .then((v) => {
        if (active) setNews(v);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [loading]);
  if (compact)
    return (
      <Link to="/news" className="topbar-news">
        <Newspaper size={16} />
        <span>
          <small>Философия сегодня</small>
          <span>{news?.items[0]?.title ?? 'Новости, лекции и новые вопросы'}</span>
        </span>
        <ArrowUpRight size={15} />
      </Link>
    );
  return (
    <div className="news-page page-enter">
      <header className="page-header">
        <span className="eyebrow">За пределами форума</span>
        <h1>Философия сегодня</h1>
        <p className="page-description">Лекции, семинары и события философского сообщества</p>
      </header>
      <div className="news-source">
        <span>Источник: {news?.source ?? 'Институт философии РАН'}</span>
        {news?.fetchedAt && (
          <time dateTime={news.fetchedAt}>
            Проверено{' '}
            {new Date(news.fetchedAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}
          </time>
        )}
      </div>
      {news?.stale && (
        <p className="field-hint">Источник временно не обновился — показана последняя полученная подборка</p>
      )}
      {!news && !failed && <p role="status">Загружаем анонсы…</p>}
      {(failed || news?.items.length === 0) && (
        <p>Не удалось получить анонсы. Их можно посмотреть на сайте института.</p>
      )}
      <div className="news-grid">
        {news?.items.map((item) => (
          <a
            key={item.title}
            className="news-card surface"
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="eyebrow">Источник: {news?.source ?? 'Институт философии РАН'}</span>
            <h2>{item.title}</h2>
            <span className="text-link">
              Читать у источника <ArrowUpRight size={16} />
            </span>
          </a>
        ))}
      </div>
      <a
        className="text-link"
        href={news?.sourceUrl ?? 'https://iphras.ru/'}
        target="_blank"
        rel="noopener noreferrer"
      >
        Все новости института <ArrowUpRight size={16} />
      </a>
    </div>
  );
}
