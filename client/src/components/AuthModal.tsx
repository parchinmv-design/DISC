import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Eye, EyeOff, X } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../app-context';
import type { RegistrationChallenge } from '../../../shared/types';

interface Props {
  mode: 'login' | 'register';
  onClose: () => void;
  onModeChange: (mode: 'login' | 'register') => void;
}
export default function AuthModal({ mode, onClose, onModeChange }: Props) {
  const { authenticate } = useApp();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [legacy, setLegacy] = useState(false);
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState<RegistrationChallenge | null>(null);
  const [code, setCode] = useState('');
  const [clock, setClock] = useState(Date.now());
  const codeRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const headingId = useId();
  const descriptionId = useId();
  const errorId = useId();
  useEffect(() => {
    mountedRef.current = true;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), a[href], [tabindex="0"]',
        ) ?? []),
      ].filter((element) => element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      if (
        event.shiftKey &&
        (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last?.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => {
      mountedRef.current = false;
      document.removeEventListener('keydown', keydown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);
  useEffect(() => {
    setError('');
    setPassword('');
    setVisible(false);
    setLegacy(false);
    setChallenge(null);
    setCode('');
  }, [mode]);
  useEffect(() => {
    if (!challenge) return;
    codeRef.current?.focus();
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);
  async function resend() {
    if (!challenge || loading) return;
    setLoading(true);
    setError('');
    try {
      const next = await api.resendCode(challenge.challengeId);
      if (mountedRef.current) {
        setChallenge(next);
        setCode('');
        setClock(Date.now());
      }
    } catch (reason) {
      if (mountedRef.current)
        setError(reason instanceof Error ? reason.message : 'Не удалось отправить код.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    const name = mode === 'register' ? username.trim() : username;
    if (!challenge && (mode === 'register' || legacy) && (name.length < 3 || name.length > 30)) {
      setError('Имя должно содержать от 3 до 30 символов.');
      return;
    }
    if (!challenge && (password.length < (mode === 'register' ? 8 : 6) || password.length > 100)) {
      setError(mode === 'register' ? 'Используйте пароль от 8 символов.' : 'Проверьте пароль.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (mode === 'register' && !challenge) {
        const pending = await api.register(email.trim(), name, password);
        if (mountedRef.current) {
          setChallenge(pending);
          setCode('');
          setPassword('');
          setClock(Date.now());
        }
        return;
      }
      const response = challenge
        ? await api.verifyEmail(challenge.challengeId, code)
        : await api.login(legacy ? name : email.trim(), password, legacy);
      if (mountedRef.current) {
        authenticate(response);
        onClose();
      }
    } catch (reason) {
      if (mountedRef.current)
        setError(reason instanceof Error ? reason.message : 'Не удалось войти. Попробуйте ещё раз.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="auth-modal"
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
      >
        <button className="icon-button modal-close" onClick={onClose} aria-label="Закрыть окно">
          <X size={20} />
        </button>
        <div className="auth-brand">
          CSID<span>Внимание меняет взгляд.</span>
        </div>
        <div className="eyebrow">Место для ваших наблюдений</div>
        <h2 id={headingId}>
          {challenge
            ? 'Подтвердите почту'
            : mode === 'login'
              ? 'Рады видеть вас снова'
              : 'Начните замечать больше'}
        </h2>
        <p id={descriptionId} className="muted">
          {challenge
            ? `Отправили код на ${email.trim()}. Введите его ниже — он действует 10 минут.`
            : mode === 'login'
              ? 'Войдите, чтобы продолжить исследование.'
              : 'Создайте аккаунт и поделитесь своим взглядом на мир.'}
        </p>
        <form className="auth-form" onSubmit={submit}>
          {challenge && (
            <div className="field">
              <label htmlFor="auth-code">Код из письма</label>
              <input
                ref={codeRef}
                id="auth-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required
                value={code}
                disabled={loading}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="verification-code"
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
              />
              <p className="field-hint">Если письма нет, проверьте папку «Спам».</p>
            </div>
          )}
          {!challenge && (mode === 'register' || !legacy) && (
            <div className="field">
              <label htmlFor="auth-email">Почта</label>
              <input
                id="auth-email"
                type="email"
                name="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                disabled={loading}
                onChange={(event) => setEmail(event.target.value)}
              />
              <p className="field-hint">Ваша почта видна только вам.</p>
            </div>
          )}
          {!challenge && (mode === 'register' || legacy) && (
            <div className="field">
              <label htmlFor="auth-username">Имя пользователя</label>
              <input
                id="auth-username"
                name="username"
                autoComplete="username"
                value={username}
                minLength={3}
                maxLength={30}
                required
                disabled={loading}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Как к вам обращаться?"
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
              />
              {mode === 'register' && (
                <p className="field-hint">От 3 до 30 символов. Имя должно быть уникальным.</p>
              )}
            </div>
          )}
          {!challenge && (
            <div className="field">
              <label htmlFor="auth-password">Пароль</label>
              <div className="password-field">
                <input
                  id="auth-password"
                  name="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  type={visible ? 'text' : 'password'}
                  value={password}
                  minLength={mode === 'register' ? 8 : 6}
                  maxLength={100}
                  required
                  disabled={loading}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === 'register' ? 'Не менее 8 символов' : 'Ваш пароль'}
                  aria-invalid={!!error}
                  aria-describedby={error ? errorId : undefined}
                />
                <button
                  className="icon-button"
                  type="button"
                  onClick={() => setVisible((previous) => !previous)}
                  aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          )}
          {error && (
            <p id={errorId} className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="button button-primary" disabled={loading}>
            {loading
              ? 'Подождите…'
              : challenge
                ? 'Подтвердить и войти'
                : mode === 'login'
                  ? 'Войти'
                  : 'Получить код'}
            <ArrowUpRight size={17} />
          </button>
        </form>
        {challenge && (
          <div className="verification-actions">
            <button
              className="text-link"
              disabled={loading || clock < Date.parse(challenge.resendAt)}
              onClick={() => void resend()}
            >
              {clock < Date.parse(challenge.resendAt)
                ? `Отправить снова через ${Math.ceil((Date.parse(challenge.resendAt) - clock) / 1000)} с`
                : 'Отправить код снова'}
            </button>
            <button
              className="text-link"
              disabled={loading}
              onClick={() => {
                setChallenge(null);
                setCode('');
                setError('');
              }}
            >
              Изменить почту
            </button>
          </div>
        )}
        {mode === 'login' && (
          <button
            type="button"
            className="text-link legacy-toggle"
            disabled={loading}
            onClick={() => {
              setLegacy((value) => !value);
              setError('');
            }}
          >
            {legacy ? 'Войти по почте' : 'Старый аккаунт без почты? Войти по имени'}
          </button>
        )}
        <p className="auth-switch">
          {mode === 'login' ? 'Первый раз здесь?' : 'Уже есть аккаунт?'}{' '}
          <button
            type="button"
            className="text-link"
            disabled={loading}
            onClick={() => onModeChange(mode === 'login' ? 'register' : 'login')}
          >
            {mode === 'login' ? 'Присоединиться' : 'Войти'}
          </button>
        </p>
      </div>
    </div>
  );
}
