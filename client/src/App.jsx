import React, { useState, useEffect, useMemo } from 'react';
import { api } from './api';
import { io } from 'socket.io-client';
import { useLanguage } from './i18n/LanguageContext';
import AuthPage from './pages/AuthPage';
import ObjectsPage from './pages/ObjectsPage';
import ObjectDetail from './pages/ObjectDetail';
import CreateObject from './pages/CreateObject';
import ReflectionPage from './pages/ReflectionPage';
import PublicProfilePage from './pages/PublicProfilePage';
import ChatPage from './pages/ChatPage';
import DialogRequestsDropdown from './components/DialogRequestsDropdown';

const socket = io('http://localhost:3001');

export default function App() {
  const { t, lang, switchLang } = useLanguage();
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('objects');
  const [selectedObject, setSelectedObject] = useState(null);
  const [viewingUserId, setViewingUserId] = useState(null);
  const [previousPage, setPreviousPage] = useState('objects');
  const [loading, setLoading] = useState(true);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalAction, setAuthModalAction] = useState('');

  // Генерируем листья один раз, а не при каждом рендере
  const leaves = useMemo(() =>
    Array.from({ length: 8 }).map((_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      animationDuration: `${15 + Math.random() * 20}s`,
      animationDelay: `${Math.random() * 15}s`,
      width: `${8 + Math.random() * 8}px`,
      height: `${8 + Math.random() * 8}px`,
    })), []);

  useEffect(() => {
    const token = localStorage.getItem('disc_token');
    if (token) {
      api.me().then(u => {
        if (u.id) setUser(u);
        setLoading(false);
      }).catch(() => {
        localStorage.removeItem('disc_token');
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, []);

  const handleLogin = (userData) => {
    localStorage.setItem('disc_token', userData.token);
    setUser(userData.user);
    setShowAuthModal(false);
  };

  const handleLogout = () => {
    localStorage.removeItem('disc_token');
    setUser(null);
    setPage('objects');
  };

  const openObject = (obj) => {
    setSelectedObject(obj);
    setPage('detail');
  };

  const openProfile = (userId) => {
    setPreviousPage(page);
    setViewingUserId(userId);
    setPage('publicProfile');
  };

  // Проверка авторизации перед действием
  const requireAuth = (action) => {
    if (!user) {
      setAuthModalAction(action);
      setShowAuthModal(true);
      return false;
    }
    return true;
  };

  if (loading) return <div className="loading">...</div>;

  // Гостевой режим — показываем контент без авторизации
  return (
    <div className="app">
      {/* Фоновые листья */}
      {leaves.map(leaf => (
        <div key={leaf.id} className="leaf" style={{
          left: leaf.left,
          animationDuration: leaf.animationDuration,
          animationDelay: leaf.animationDelay,
          width: leaf.width,
          height: leaf.height,
        }} />
      ))}

      <nav className="navbar">
        <div className="nav-brand" onClick={() => setPage('objects')}>
          D.I.S.C.
        </div>
        <div className="nav-links">
          <button className={page === 'objects' ? 'active' : ''} onClick={() => setPage('objects')}>
            {t('nav.observations')}
          </button>
          <button className={page === 'create' ? 'active' : ''} onClick={() => {
            if (requireAuth('create')) setPage('create');
          }}>
            {t('nav.create')}
          </button>
          {user && (
            <>
              <button className={page === 'chat' ? 'active' : ''} onClick={() => setPage('chat')}>
                {t('nav.chat')}
              </button>
              <button className={page === 'reflection' ? 'active' : ''} onClick={() => setPage('reflection')}>
                {t('nav.reflection')}
              </button>
            </>
          )}
        </div>
        <div className="nav-user">
          {user ? (
            <>
              <DialogRequestsDropdown socket={socket} onOpenProfile={openProfile} />
              <span className={`role-badge role-${user.role}`}>{t(`roles.${user.role}`)}</span>
              <span className="username">{user.username}</span>
              <button className="lang-toggle" onClick={() => switchLang(lang === 'ru' ? 'en' : 'ru')}>
                {lang === 'ru' ? 'EN' : 'RU'}
              </button>
              <button className="logout-btn" onClick={handleLogout}>{t('nav.logout')}</button>
            </>
          ) : (
            <>
              <button className="auth-btn" onClick={() => { setAuthModalAction('login'); setShowAuthModal(true); }}>
                {t('auth.login')}
              </button>
              <button className="auth-btn register" onClick={() => { setAuthModalAction('register'); setShowAuthModal(true); }}>
                {t('auth.register')}
              </button>
            </>
          )}
        </div>
      </nav>

      <main className="main-content">
        {page === 'objects' && <ObjectsPage socket={socket} onOpenObject={openObject} onOpenProfile={openProfile} requireAuth={requireAuth} />}
        {page === 'detail' && selectedObject && (
          <ObjectDetail object={selectedObject} socket={socket} onBack={() => setPage('objects')} onOpenProfile={openProfile} currentUser={user} requireAuth={requireAuth} />
        )}
        {page === 'create' && user && <CreateObject onCreated={() => setPage('objects')} />}
        {page === 'chat' && user && <ChatPage currentUser={user} socket={socket} onOpenProfile={openProfile} />}
        {page === 'reflection' && user && <ReflectionPage user={user} />}
        {page === 'publicProfile' && viewingUserId && (
          <PublicProfilePage userId={viewingUserId} currentUser={user} onBack={() => setPage(previousPage)} onOpenObject={openObject} requireAuth={requireAuth} />
        )}
      </main>

      {/* Модальное окно авторизации */}
      {showAuthModal && (
        <div className="auth-modal-overlay" onClick={() => setShowAuthModal(false)}>
          <div className="auth-modal" onClick={e => e.stopPropagation()}>
            <div className="auth-modal-header">
              <h3>{authModalAction === 'login' ? t('auth.login') : t('auth.register')}</h3>
              <button className="auth-modal-close" onClick={() => setShowAuthModal(false)}>×</button>
            </div>
            <p className="auth-modal-message">
              {t('auth.loginRequired')}
            </p>
            <AuthPage onLogin={handleLogin} initialMode={authModalAction} />
          </div>
        </div>
      )}
    </div>
  );
}
