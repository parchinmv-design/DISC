import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function ReflectionPage({ user }) {
  const { t } = useLanguage();
  const [reflection, setReflection] = useState(null);
  const [achievementsData, setAchievementsData] = useState(null);
  const [interlocutors, setInterlocutors] = useState([]);
  const [userObjects, setUserObjects] = useState([]);

  useEffect(() => {
    api.getReflection(user.id).then(setReflection).catch(err => console.error('Failed to load reflection:', err));
    api.getAchievements(user.id).then(data => {
      if (data.achievements) setAchievementsData(data);
    }).catch(err => console.error('Failed to load achievements:', err));
    api.getInterlocutors(user.id).then(data => {
      if (Array.isArray(data)) setInterlocutors(data);
    }).catch(err => console.error('Failed to load interlocutors:', err));
    api.getUserObjects(user.id).then(data => {
      if (Array.isArray(data)) setUserObjects(data);
    }).catch(err => console.error('Failed to load user objects:', err));
  }, [user.id]);

  const totalAware = reflection?.reactions_received?.aware || 0;
  const totalChaotic = reflection?.reactions_received?.chaotic || 0;
  const unlockedCount = achievementsData?.unlockedCount || 0;
  const currentRank = achievementsData?.currentRank;
  const nextRank = achievementsData?.nextRank;
  const achievements = achievementsData?.achievements || [];

  return (
    <div className="reflection-page">
      <h2>{t('reflection.title')} — {user.username}</h2>
      <div className="role-line">
        {t('reflection.role')}: <span className={`role-badge role-${user.role}`}>{t(`roles.${user.role}`)}</span>
      </div>

      {/* Ранг осознанности */}
      {currentRank && (
        <div className="rank-banner">
          <div className="rank-icon">{currentRank.icon}</div>
          <div className="rank-info">
            <div className="rank-name">{t(`reflection.rank.${currentRank.name.toLowerCase().replace(/\s+/g, '_')}`)}</div>
            <div className="rank-desc">{t(`reflection.rankDesc.${currentRank.name.toLowerCase().replace(/\s+/g, '_')}`)}</div>
          </div>
          {nextRank && (
            <div className="rank-progress">
              <div className="rank-progress-text">
                {t('reflection.nextRank')} «{nextRank.name}»: {nextRank.minAchievements - unlockedCount} {t('reflection.achievementsMore')}
              </div>
              <div className="rank-progress-bar">
                <div
                  className="rank-progress-fill"
                  style={{ width: `${Math.min(100, (unlockedCount / nextRank.minAchievements) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Статистика */}
      {reflection ? (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{totalAware}</div>
            <div className="stat-label">{t('reflection.awareReactions')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{totalChaotic}</div>
            <div className="stat-label">{t('reflection.chaoticReactions')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{interlocutors.length}</div>
            <div className="stat-label">{t('reflection.interlocutors')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{userObjects.length}</div>
            <div className="stat-label">{t('reflection.objectsCount')}</div>
          </div>
        </div>
      ) : (
        <p>...</p>
      )}

      {/* Достижения */}
      <div className="achievements-section">
        <h3>{t('reflection.achievements')} ({unlockedCount}/{achievements.length})</h3>
        <div className="achievements-grid">
          {achievements.map(a => (
            <div key={a.id} className={`achievement-card ${a.unlocked ? 'unlocked' : 'locked'}`}>
              <div className="achievement-icon">{a.icon}</div>
              <div className="achievement-title">{t(`achievements.${a.id}`)}</div>
              <div className="achievement-desc">{t(`achievementsDesc.${a.id}`)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Объекты наблюдения пользователя */}
      <div className="user-objects">
        <h3>{t('reflection.objectsCount')}</h3>
        {userObjects.length === 0 ? (
          <p className="empty-reflexions">{t('reflection.noReflexions')}</p>
        ) : (
          userObjects.map(obj => (
            <div key={obj.id} className="user-object-card">
              <div className="user-object-title">{obj.title}</div>
              <div className="user-object-desc">{obj.description}</div>
              <div className="user-object-meta">
                <span>🌿 {obj.reactions?.aware || 0}</span>
                <span>🌀 {obj.reactions?.chaotic || 0}</span>
                <span>💬 {obj.reflexion_count}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
