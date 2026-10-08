import React, { useState } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function AuthPage({ onLogin, initialMode = 'login' }) {
  const { t } = useLanguage();
  const [mode, setMode] = useState(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);

    try {
      const res = mode === 'login'
        ? await api.login(username, password)
        : await api.register(username, password);

      if (res.error) {
        setError(res.error);
      } else {
        onLogin(res);
      }
    } catch (err) {
      setError(t('auth.errorConnection'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>{t('auth.title')}</h1>
        <p className="subtitle">{t('auth.subtitle')}</p>

        {error && <div className="auth-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder={t('auth.username')}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder={t('auth.password')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? '...' : mode === 'login' ? t('auth.login') : t('auth.register')}
          </button>
        </form>

        <div className="switch-mode">
          {mode === 'login' ? (
            <>{t('auth.noAccount')} <a onClick={() => setMode('register')}>{t('auth.signUp')}</a></>
          ) : (
            <>{t('auth.hasAccount')} <a onClick={() => setMode('login')}>{t('auth.signIn')}</a></>
          )}
        </div>
      </div>
    </div>
  );
}
