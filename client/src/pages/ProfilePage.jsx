import React, { useState, useEffect } from 'react';
import { api } from '../api';

export default function ProfilePage({ user }) {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    api.getStats(user.id).then(setStats);
  }, [user.id]);

  return (
    <div className="profile-page">
      <h2>Профиль — {user.username}</h2>
      <p style={{ color: 'rgba(255,255,255,0.5)', marginBottom: 24 }}>
        Роль: <span className={`role-badge role-${user.role}`}>{user.role}</span>
      </p>

      {stats ? (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value">{stats.objects_created}</div>
            <div className="stat-label">Объектов создано</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.reflections_given}</div>
            <div className="stat-label">Отражений оставлено</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.total_likes}</div>
            <div className="stat-label">Лайков получено</div>
          </div>
          <div className="stat-card">
            <div className="stat-value">{stats.total_dislikes}</div>
            <div className="stat-label">Дизлайков получено</div>
          </div>
        </div>
      ) : (
        <p>Загрузка статистики...</p>
      )}
    </div>
  );
}
