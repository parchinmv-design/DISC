import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Palette, Shield, UserRound } from 'lucide-react';
import { useApp } from '../app-context';
import { useAppearance } from '../appearance-context';
import { api, ApiError } from '../api';
import { EmptyState, Spinner } from '../components/ui';
import { defaultAppearance } from '../../../shared/settings';
import { AppearanceControls } from '../components/AppearanceControls';
import { ProfileDetailsFields } from '../components/ProfileDetailsFields';
import { AvatarSettings } from '../components/AvatarSettings';
import { interestError } from '../../../shared/profile';
import type { ProfilePatch, RegistrationChallenge } from '../../../shared/types';
import * as Switch from '@radix-ui/react-switch';
import { type AppearanceSettings, type PrivacySettings, type UserSettings } from '../../../shared/types';

const date = (value: string) =>
  new Date(value).toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'long' });
const message = (reason: unknown) =>
  reason instanceof Error ? reason.message : 'Не удалось сохранить изменения. Повторите попытку.';
export default function SettingsPage() {
  const { user, requireAuth } = useApp();
  const [params, setParams] = useSearchParams();
  const section = ['profile', 'appearance', 'privacy'].includes(params.get('section') ?? '')
    ? params.get('section')!
    : 'profile';
  if (!user)
    return (
      <EmptyState
        title="Настройки вашего пространства"
        description="Войдите, чтобы изменить профиль, оформление и приватность."
        action={
          <button className="button button-primary" onClick={requireAuth}>
            Войти
          </button>
        }
      />
    );
  return (
    <div className="settings-page" key={user.id}>
      <Link className="back-link" to="/profile">
        <ArrowLeft size={16} /> Моё отражение
      </Link>
      <header className="page-header">
        <div className="eyebrow">Личное пространство</div>
        <h1>Настройки сайта</h1>
        <p className="page-description">Профиль, оформление и общение.</p>
      </header>
      <nav className="settings-tabs" aria-label="Разделы настроек">
        {(
          [
            ['profile', 'Профиль', UserRound],
            ['appearance', 'Оформление', Palette],
            ['privacy', 'Конфиденциальность', Shield],
          ] as const
        ).map(([key, title, Icon]) => (
          <button
            key={key}
            className={`button ${section === key ? 'button-primary' : 'button-secondary'}`}
            aria-current={section === key ? 'page' : undefined}
            aria-label={title}
            onClick={() => setParams({ section: key })}
          >
            <Icon size={17} />
            {key === 'privacy' ? 'Приватность' : title}
          </button>
        ))}
      </nav>
      {section === 'profile' ? (
        <ProfileSettings />
      ) : (
        <PreferenceSettings kind={section as 'appearance' | 'privacy'} key={section} />
      )}
    </div>
  );
}
function ProfileSettings() {
  const { user, updateUser } = useApp();
  const [username, setUsername] = useState(user?.username ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [interestDraft, setInterestDraft] = useState('');
  const [details, setDetails] = useState<Required<Pick<ProfilePatch, 'philosophy' | 'gender' | 'interests'>>>(
    { philosophy: user?.philosophy ?? '', gender: user?.gender ?? null, interests: user?.interests ?? [] },
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailChallenge, setEmailChallenge] = useState<RegistrationChallenge | null>(null);
  const [emailCode, setEmailCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [nextChangeAt, setNextChangeAt] = useState(user?.next_username_change_at ?? '');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  if (!user) return null;
  const canRename = now >= Date.parse(nextChangeAt);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!user || busy) return;
    const pendingInterest = interestDraft.trim().replace(/\s+/gu, ' ');
    if (pendingInterest) {
      const reason = interestError(pendingInterest, details.interests);
      if (reason) {
        setError(reason);
        return;
      }
    }
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const value = await api.updateProfile({
        ...(username !== user.username ? { username: username.trim() } : {}),
        bio,
        ...details,
        interests: pendingInterest ? [...details.interests, pendingInterest] : details.interests,
      });
      updateUser(value);
      if (alive.current) {
        setUsername(value.username);
        setInterestDraft('');
        setBio(value.bio);
        setDetails({
          philosophy: value.philosophy ?? '',
          gender: value.gender ?? null,
          interests: value.interests ?? [],
        });
        setNextChangeAt(value.next_username_change_at);
        setStatus('Профиль сохранён.');
      }
    } catch (reason) {
      if (alive.current) {
        setError(message(reason));
        if (
          reason instanceof ApiError &&
          reason.code === 'USERNAME_COOLDOWN' &&
          typeof reason.details?.nextUsernameChangeAt === 'string'
        )
          setNextChangeAt(reason.details.nextUsernameChangeAt);
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function bind(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (!emailChallenge) {
        const challenge = await api.bindEmail(email.trim(), password);
        if (alive.current) {
          setEmailChallenge(challenge);
          setPassword('');
          setStatus('Введите код из письма, чтобы привязать почту.');
        }
        return;
      }
      const value = await api.verifyBoundEmail(emailChallenge.challengeId, emailCode);
      updateUser(value);
      if (alive.current) {
        setPassword('');
        setStatus('Почта привязана. Теперь используйте её для входа.');
      }
    } catch (reason) {
      if (alive.current) setError(message(reason));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div className="settings-stack">
      <AvatarSettings />
      <form className="surface settings-panel" onSubmit={save}>
        <h2>О себе</h2>
        <div className="field">
          <label htmlFor="settings-username">Имя пользователя</label>
          <input
            id="settings-username"
            autoComplete="username"
            minLength={3}
            maxLength={30}
            required
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setStatus('');
            }}
            disabled={busy || !canRename}
            aria-describedby="rename-hint"
          />
          <p id="rename-hint" className="field-hint">
            Имя можно менять раз в 30 дней, начиная с регистрации.{' '}
            {canRename ? (
              'Смена имени доступна.'
            ) : (
              <>
                Следующая смена: <time dateTime={nextChangeAt}>{date(nextChangeAt)}</time>.
              </>
            )}
          </p>
        </div>
        <div className="field">
          <label htmlFor="settings-bio">Описание профиля</label>
          <textarea
            id="settings-bio"
            rows={3}
            maxLength={300}
            value={bio}
            onChange={(event) => {
              setBio(event.target.value);
              setStatus('');
            }}
            disabled={busy}
            aria-describedby="bio-count"
          />
          <p className="field-hint" id="bio-count">
            {bio.length} / 300 символов. Видимость задаётся в разделе приватности.
          </p>
        </div>
        <ProfileDetailsFields
          value={details}
          onChange={(value) => {
            setDetails(value);
            setStatus('');
          }}
          disabled={busy}
          draft={interestDraft}
          onDraftChange={setInterestDraft}
        />
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить изменения'}
        </button>
      </form>
      <section className="surface settings-panel">
        <h2>Почта для входа</h2>
        {user.email ? (
          <>
            <p className="private-email">{user.email}</p>
            <p className="field-hint">Ваша почта видна только вам.</p>
          </>
        ) : (
          <form onSubmit={bind} className="settings-stack">
            <p>Привяжите почту к старому аккаунту. После этого вход будет доступен по почте и паролю.</p>
            <div className="field">
              <label htmlFor="bind-email">Почта</label>
              <input
                id="bind-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy || !!emailChallenge}
              />
            </div>
            {!emailChallenge && (
              <div className="field">
                <label htmlFor="bind-password">Текущий пароль</label>
                <input
                  id="bind-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={100}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={busy}
                />
              </div>
            )}
            {emailChallenge && (
              <div className="field">
                <label htmlFor="bind-code">Код из письма</label>
                <input
                  id="bind-code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  required
                  value={emailCode}
                  disabled={busy}
                  onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, ''))}
                />
                <button
                  type="button"
                  className="text-link"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      const next = await api.resendCode(emailChallenge.challengeId);
                      if (alive.current) {
                        setEmailChallenge(next);
                        setEmailCode('');
                        setStatus('Новый код отправлен.');
                      }
                    } catch (reason) {
                      if (alive.current) setError(message(reason));
                    } finally {
                      if (alive.current) setBusy(false);
                    }
                  }}
                >
                  Отправить новый код
                </button>
              </div>
            )}
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Подождите…' : emailChallenge ? 'Подтвердить почту' : 'Получить код'}
            </button>
          </form>
        )}
      </section>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
function PreferenceSettings({ kind }: { kind: 'appearance' | 'privacy' }) {
  const { settings, loading, error, reload } = useAppearance();
  if (!settings)
    return loading ? (
      <Spinner />
    ) : (
      <EmptyState
        title="Настройки пока недоступны"
        description={error || 'Не удалось загрузить настройки.'}
        action={
          <button className="button button-secondary" onClick={() => void reload()}>
            Повторить загрузку
          </button>
        }
      />
    );
  return <PreferenceForm kind={kind} initial={settings} />;
}
function rebaseFields<T extends object>(draft: T, previous: T, next: T): T {
  const rebased = { ...next };
  for (const key of Object.keys(draft) as (keyof T)[]) {
    if (draft[key] !== previous[key]) rebased[key] = draft[key];
  }
  return rebased;
}
function PreferenceForm({ kind, initial }: { kind: 'appearance' | 'privacy'; initial: UserSettings }) {
  const { preview, rollback, saveSettings, reload } = useAppearance();
  const [base, setBase] = useState(initial);
  const [appearance, setAppearance] = useState<AppearanceSettings>({ ...initial.appearance });
  const [privacy, setPrivacy] = useState<PrivacySettings>({ ...initial.privacy });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [conflict, setConflict] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    if (initial.version <= base.version) return;
    // A save started by a previous form (or another tab) can finish while this form is edited.
    // Advance CAS and untouched fields; keep every locally changed field and its preview.
    setAppearance((draft) => rebaseFields(draft, base.appearance, initial.appearance));
    setPrivacy((draft) => rebaseFields(draft, base.privacy, initial.privacy));
    setBase(initial);
    setError('');
    setConflict(false);
    setStatus('Сохранённые настройки обновились. Ваши изменения остались в форме.');
  }, [initial, base]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      rollback();
    };
  }, [rollback]);
  useEffect(() => {
    if (kind === 'appearance') preview(appearance);
  }, [kind, appearance, preview]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    setConflict(false);
    try {
      const value = await saveSettings({
        version: base.version,
        ...(kind === 'appearance' ? { appearance } : { privacy }),
      });
      if (alive.current && value) {
        setBase(value);
        setAppearance({ ...value.appearance });
        setPrivacy({ ...value.privacy });
        setStatus('Настройки сохранены.');
      }
    } catch (reason) {
      if (alive.current) {
        setError(message(reason));
        setConflict(
          reason instanceof ApiError && reason.status === 409 && reason.code === 'SETTINGS_CONFLICT',
        );
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function loadLatest() {
    setBusy(true);
    const value = await reload();
    if (alive.current) {
      if (value) {
        setBase(value);
        setAppearance({ ...value.appearance });
        setPrivacy({ ...value.privacy });
        setError('');
        setConflict(false);
        setStatus('Загружены сохранённые настройки.');
      } else
        setError(
          'Не удалось загрузить текущие настройки. Ваши изменения остались в форме. Повторите загрузку.',
        );
      setBusy(false);
    }
  }
  const update = (key: keyof AppearanceSettings, value: string | number) => {
    setAppearance((previous) => ({ ...previous, [key]: value }));
    setStatus('');
  };
  return (
    <form className={`settings-stack ${kind === 'appearance' ? 'appearance-form' : ''}`} onSubmit={save}>
      {kind === 'appearance' ? (
        <AppearanceControls value={appearance} disabled={busy} onChange={update} />
      ) : (
        <section className="surface settings-panel">
          <h2>Что видно в вашем профиле</h2>
          <p className="field-hint">
            Вы всегда видите собственные разделы. Доступность диалога не зависит от видимости списка
            собеседников.
          </p>
          {(
            [
              [
                'showPersonalInfo',
                'Личная информация',
                'Описание, философская позиция, интересы, пол, дата регистрации и статистика.',
              ],
              ['showAchievements', 'Достижения и ранг', 'Открытые достижения и прогресс.'],
              ['showReflexions', 'Рефлексии', 'Ваши ответы со ссылками на наблюдения.'],
              ['showInterlocutors', 'Собеседники', 'Список ваших собеседников.'],
              ['allowInvitations', 'Приглашения к диалогу', 'Новые приглашения от других участников.'],
            ] as const
          ).map(([key, label, hint]) => (
            <div className="privacy-option" key={key}>
              <Switch.Root
                id={`privacy-${key}`}
                className="privacy-switch"
                checked={privacy[key]}
                disabled={busy}
                onCheckedChange={(checked) => {
                  setPrivacy((previous) => ({ ...previous, [key]: checked }));
                  setStatus('');
                }}
              >
                <Switch.Thumb className="privacy-switch-thumb" />
              </Switch.Root>
              <span>
                <label htmlFor={`privacy-${key}`}>
                  <strong>{label}</strong>
                </label>
                <span className="field-hint">{hint}</span>
              </span>
            </div>
          ))}
          <div className="field">
            <label htmlFor="daily-limit">Входящих приглашений за сутки</label>
            <input
              id="daily-limit"
              type="number"
              min={1}
              max={50}
              step={1}
              required
              value={privacy.incomingDailyLimit}
              disabled={busy}
              onChange={(event) => {
                setPrivacy((previous) => ({ ...previous, incomingDailyLimit: Number(event.target.value) }));
                setStatus('');
              }}
            />
            <p className="field-hint">
              От 1 до 50. Получено сегодня: {base.invitationUsage.receivedToday}. Счётчик обновляется в 00:00
              UTC. По вашему времени:{' '}
              <time dateTime={base.invitationUsage.resetsAt}>{date(base.invitationUsage.resetsAt)}</time>.
            </p>
          </div>
        </section>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error} Изменения остались в форме.
        </p>
      )}
      {status && <p role="status">{status}</p>}
      {conflict && (
        <div className="surface settings-panel">
          <p>
            Настройки изменились в другой вкладке. Можно сохранить свои значения в форме или загрузить текущие
            сохранённые настройки, заменив эту форму.
          </p>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => void loadLatest()}
          >
            Загрузить сохранённые и заменить форму
          </button>
        </div>
      )}
      <div className="settings-actions">
        <button className="button button-primary" disabled={busy}>
          {busy ? 'Сохраняем…' : 'Сохранить изменения'}
        </button>
        {kind === 'appearance' && (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => {
              setAppearance({ ...defaultAppearance });
              setStatus('Предпросмотр настроек по умолчанию. Сохраните, чтобы применить.');
            }}
          >
            Вернуть исходные настройки
          </button>
        )}
      </div>
    </form>
  );
}
