import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function ObjectsPage({ socket, onOpenObject, onOpenProfile }) {
  const { t, lang } = useLanguage();
  const [objects, setObjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dailyPrompt, setDailyPrompt] = useState(null);
  const [isSpinning, setIsSpinning] = useState(false);

  // Поиск и фильтры
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');

  const loadObjects = () => {
    api.getObjects().then(data => {
      if (Array.isArray(data)) setObjects(data);
      setLoading(false);
    }).catch(err => {
      console.error('Failed to load objects:', err);
      setLoading(false);
    });
  };

  const searchObjects = () => {
    const params = new URLSearchParams();
    if (searchQuery) params.append('q', searchQuery);
    if (selectedTag) params.append('tag', selectedTag);
    if (sortBy) params.append('sort', sortBy);
    if (sortOrder) params.append('order', sortOrder);

    api.searchObjects(params.toString()).then(data => {
      if (Array.isArray(data)) setObjects(data);
    }).catch(err => console.error('Search failed:', err));
  };

  useEffect(() => {
    loadObjects();
    api.getDailyPrompt().then(data => {
      if (data.prompt) {
        const prompts = t('dailyPrompts');
        const today = new Date();
        const dayOfYear = Math.floor((today - new Date(today.getFullYear(), 0, 0)) / 86400000);
        setDailyPrompt({ prompt: prompts[dayOfYear % prompts.length] });
      }
    }).catch(err => console.error('Failed to load daily prompt:', err));

    socket.on('new_object', (obj) => {
      setObjects(prev => [obj, ...prev]);
    });

    socket.on('reaction_update', ({ object_id, reactions }) => {
      setObjects(prev => prev.map(o =>
        o.id === object_id ? { ...o, reactions } : o
      ));
    });

    return () => {
      socket.off('new_object');
      socket.off('reaction_update');
    };
  }, [socket]);

  const handleRandomObject = async () => {
    if (isSpinning) return;
    setIsSpinning(true);
    try {
      const obj = await api.getRandomObject();
      if (obj && obj.id) {
        onOpenObject(obj);
      } else {
        alert('Нет доступных объектов');
      }
    } catch (err) {
      console.error('Failed to get random object:', err);
      alert('Не удалось получить случайный объект');
    } finally {
      setIsSpinning(false);
    }
  };

  // Получаем все уникальные теги
  const allTags = [...new Set(objects.flatMap(obj => obj.tags || []))];

  if (loading) return <div className="objects-page"><p>...</p></div>;

  return (
    <div className="objects-page">
      <h2>{t('objects.title')}</h2>

      {/* Ежедневный промпт */}
      {dailyPrompt && (
        <div className="daily-prompt">
          <div className="daily-prompt-label">✦ {t('objects.dailyPrompt')}</div>
          <div className="daily-prompt-text">{dailyPrompt.prompt}</div>
        </div>
      )}

      {/* Поиск и фильтры */}
      <div className="search-filters">
        <input
          type="text"
          placeholder={t('objects.searchPlaceholder')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && searchObjects()}
        />
        <button onClick={searchObjects}>{t('objects.search')}</button>

        <select value={selectedTag} onChange={(e) => setSelectedTag(e.target.value)}>
          <option value="">{t('objects.allTags')}</option>
          {allTags.map(tag => (
            <option key={tag} value={tag}>{tag}</option>
          ))}
        </select>

        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
          <option value="created_at">{t('objects.sortByDate')}</option>
          <option value="reflexion_count">{t('objects.sortByReflexions')}</option>
          <option value="likes">{t('objects.sortByLikes')}</option>
        </select>

        <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
          <option value="desc">{t('objects.sortDesc')}</option>
          <option value="asc">{t('objects.sortAsc')}</option>
        </select>
      </div>

      {/* Кнопка случайного объекта */}
      <button className={`random-btn ${isSpinning ? 'spinning' : ''}`} onClick={handleRandomObject}>
        {isSpinning ? '⟳' : '⚄'} {t('objects.random')}
      </button>

      {objects.length === 0 ? (
        <div className="empty-state">
          <h3>{t('objects.empty')}</h3>
          <p>{t('objects.emptyHint')}</p>
        </div>
      ) : (
        <div className="objects-grid">
          {objects.map(obj => (
            <div key={obj.id} className="object-card" onClick={() => onOpenObject(obj)}>
              <h3>{obj.title}</h3>
              <div className="author clickable" onClick={(e) => { e.stopPropagation(); onOpenProfile(obj.author_id); }}>
                @{obj.author_name}
              </div>
              <p className="description">{obj.description}</p>
              {obj.tags && obj.tags.length > 0 && (
                <div className="tags">
                  {obj.tags.map(tag => (
                    <span key={tag} className="tag">{tag}</span>
                  ))}
                </div>
              )}
              <div className="meta">
                <span>🌿 {obj.reactions?.aware || 0}</span>
                <span>🌀 {obj.reactions?.chaotic || 0}</span>
                <span>💬 {obj.reflexion_count}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
