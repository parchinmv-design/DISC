import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function PublicProfilePage({ userId, currentUser, onBack, onOpenObject }) {
  const { t } = useLanguage();
  const [profile, setProfile] = useState(null);
  const [reflection, setReflection] = useState(null);
  const [achievementsData, setAchievementsData] = useState(null);
  const [userObjects, setUserObjects] = useState([]);
  const [interlocutors, setInterlocutors] = useState([]);
  const [dialogSent, setDialogSent] = useState(false);
  const [dialogStatus, setDialogStatus] = useState(null);

  useEffect(() => {
    if (!userId) return;

    setProfile(null);
    setReflection(null);
    setAchievementsData(null);
    setUserObjects([]);
    setInterlocutors([]);

    api.getUserProfile(userId).then(data => {
      if (data && data.id) setProfile(data);
    }).catch(err => console.error('Profile error:', err));

    api.getReflection(userId).then(setReflection).catch(err => console.error('Reflection error:', err));
    api.getAchievements(userId).then(data => {
      if (data && data.achievements) setAchievementsData(data);
    }).catch(err => console.error('Achievements error:', err));
    api.getUserObjects(userId).then(data => {
      if (Array.isArray(data)) setUserObjects(data);
    }).catch(err => console.error('Objects error:', err));
    api.getInterlocutors(userId).then(data => {
      if (Array.isArray(data)) setInterlocutors(data);
    }).catch(err => console.error('Interlocutors error:', err));
  }, [userId]);

  // Защита от двойного клика
  const handleDialogRequest = async () => {
    if (dialogStatus === 'pending' || dialogSent) return;
    try {
      const res = await api.sendDialogRequest(userId);
      if (res.error === 'Запрос уже отправлен') {
        setDialogStatus('pending');
      } else {
        setDialogSent(true);
        setDialogStatus('sent');
        setTimeout(() => { setDialogSent(false); setDialogStatus(null); }, 3000);
      }
    } catch (err) {
      console.error('Failed to send dialog request:', err);
    }
  };

  const totalAware = reflection?.reactions_received?.aware || 0;
  const totalChaotic = reflection?.reactions_received?.chaotic || 0;
  const currentRank = achievementsData?.currentRank;

  if (!profile) return <div className="reflection-page"><p>...</p></div>;

  return (
    <div className="reflection-page">
      <button className="back-btn" onClick={onBack}>← {t('publicProfile.back')}</button>

      <h2>{t('publicProfile.title')} — {profile.username}</h2>
      <div className="role-line">
        {t('publicProfile.role')}: <span className={`role-badge role-${profile.role}`}>{t(`roles.${profile.role}`)}</span>
      </div>

      {/* Ранг осознанности */}
      {currentRank && (
        <div className="rank-banner">
          <div className="rank-icon">{currentRank.icon}</div>
          <div className="rank-info">
            <div className="rank-name">{t(`reflection.rank.${currentRank.name.toLowerCase().replace(/\s+/g, '_')}`)}</div>
            <div className="rank-desc">{t(`reflection.rankDesc.${currentRank.name.toLowerCase().replace(/\s+/g, '_')}`)}</div>
          </div>
        </div>
      )}

      {/* Статистика */}
      {reflection ? (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{totalAware}</div>
            <div className="stat-label">{t('publicProfile.awareReactions')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{totalChaotic}</div>
            <div className="stat-label">{t('publicProfile.chaoticReactions')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{interlocutors.length}</div>
            <div className="stat-label">{t('publicProfile.interlocutors')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{userObjects.length}</div>
            <div className="stat-label">{t('publicProfile.objectsCount')}</div>
          </div>
        </div>
      ) : (
        <p>...</p>
      )}

      {/* Запрос на диалог — только в чужом профиле */}
      {userId !== currentUser.id && (
        <button
          className={`dialog-request-btn ${dialogSent ? 'sent' : ''} ${dialogStatus === 'pending' ? 'pending' : ''}`}
          onClick={handleDialogRequest}
          disabled={dialogStatus === 'pending'}
        >
          {dialogStatus === 'pending' ? `⏳ ${t('publicProfile.dialogPending')}` : dialogSent ? `✓ ${t('publicProfile.dialogSent')}` : `✦ ${t('publicProfile.dialogRequest')}`}
        </button>
      )}

      {/* Объекты наблюдения пользователя */}
      <div className="user-objects">
        <h3>{t('publicProfile.userObjects')}</h3>
        {userObjects.length === 0 ? (
          <p className="empty-reflexions">{t('publicProfile.noObjects')}</p>
        ) : (
          userObjects.map(obj => (
            <div key={obj.id} className="user-object-card" onClick={() => onOpenObject(obj)}>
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
