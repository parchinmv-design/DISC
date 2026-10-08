import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function ObjectDetail({ object, socket, onBack, onOpenProfile, currentUser }) {
  const { t } = useLanguage();
  const [obj, setObj] = useState(object);
  const [reflexions, setReflexions] = useState([]);
  const [newReflexion, setNewReflexion] = useState('');
  const [myReaction, setMyReaction] = useState(null);
  const [reactionCounts, setReactionCounts] = useState({});

  const REACTIONS = [
    { type: 'aware', label: t('objects.reactions.aware'), icon: '🌿' },
    { type: 'chaotic', label: t('objects.reactions.chaotic'), icon: '🌀' },
    { type: 'conceptual', label: t('objects.reactions.conceptual'), icon: '💡' },
    { type: 'monotonous', label: t('objects.reactions.monotonous'), icon: '🔄' },
    { type: 'insane', label: t('objects.reactions.insane'), icon: '🔥' }
  ];

  useEffect(() => {
    api.getObject(object.id).then(data => {
      setObj(data);
      setReflexions(data.reflexions || []);
    }).catch(err => console.error('Failed to load object:', err));

    socket.on('new_reflexion', ({ object_id, reflexion }) => {
      if (object_id === object.id) {
        setReflexions(prev => [reflexion, ...prev]);
      }
    });

    socket.on('reaction_update', ({ object_id, reactions }) => {
      if (object_id === object.id) {
        setReactionCounts(reactions);
      }
    });

    return () => {
      socket.off('new_reflexion');
      socket.off('reaction_update');
    };
  }, [object.id, socket]);

  const handleReact = async (type) => {
    const newType = myReaction === type ? null : type;
    try {
      await api.react(object.id, newType || 'none');
      setMyReaction(newType);
    } catch (err) {
      console.error('Failed to react:', err);
    }
  };

  const handleReflexion = async (e) => {
    e.preventDefault();
    if (!newReflexion.trim()) return;
    try {
      await api.addReflexion(object.id, newReflexion.trim());
      setNewReflexion('');
    } catch (err) {
      console.error('Failed to add reflexion:', err);
    }
  };

  return (
    <div className="object-detail">
      <button className="back-btn" onClick={onBack}>← {t('objects.back')}</button>

      <div className="detail-header">
        <h1>{obj.title}</h1>
        <div className="author clickable" onClick={() => onOpenProfile(obj.author_id)}>
          @{obj.author_name}
        </div>
        <p className="description">{obj.description}</p>

        {obj.artifacts && obj.artifacts.length > 0 && (
          <div className="artifacts-section">
            <h3>{t('objects.artifacts')}</h3>
            {obj.artifacts.map((a, i) => (
              <div key={i} className="artifact-item">
                <div className="artifact-title">{a.title || a}</div>
                {a.description && <div className="artifact-desc">{a.description}</div>}
              </div>
            ))}
          </div>
        )}

        {/* 5 философских реакций */}
        <div className="reactions-bar">
          {REACTIONS.map(r => (
            <button
              key={r.type}
              data-type={r.type}
              className={`reaction-btn ${myReaction === r.type ? 'active' : ''}`}
              onClick={() => handleReact(r.type)}
            >
              {r.icon} {r.label}
              {reactionCounts[r.type] ? ` (${reactionCounts[r.type]})` : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Рефлексии */}
      <div className="reflexions-section">
        <h3>{t('objects.reflexions')} ({reflexions.length})</h3>

        <form className="reflexion-form" onSubmit={handleReflexion}>
          <input
            type="text"
            placeholder={t('objects.leaveReflexion')}
            value={newReflexion}
            onChange={(e) => setNewReflexion(e.target.value)}
          />
          <button type="submit">{t('objects.send')}</button>
        </form>

        {reflexions.map(r => (
          <div key={r.id} className="reflexion-item">
            <div className="reflexion-author clickable" onClick={() => onOpenProfile(r.author_id)}>
              @{r.author_name}
            </div>
            <div className="reflexion-content">{r.content}</div>
            <div className="reflexion-date">
              {new Date(r.created_at).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US')}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
