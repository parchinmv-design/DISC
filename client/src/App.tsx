import { lazy, Suspense, useEffect } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import {
  Aperture,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Compass,
  History,
  MessageCircle,
  Plus,
  Settings,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from './app-context';
import { AccountMenu } from './components/AccountMenu';
import { EmptyState, Spinner } from './components/ui';
import FeedPage from './pages/FeedPage';
import { SiteAnnouncement } from './components/SiteAnnouncement';
import { PhilosophyNews } from './components/PhilosophyNews';
const ObjectPage = lazy(() => import('./pages/ObjectPage'));
const CreatePage = lazy(() => import('./pages/CreatePage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const DialogsPage = lazy(() => import('./pages/DialogsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ChroniclesPage = lazy(() => import('./pages/ChroniclesPage'));
const ChronicleManagePage = lazy(() => import('./pages/ChronicleManagePage'));
const PhilosophersPage = lazy(() => import('./pages/PhilosophersPage'));
const PhilosopherPage = lazy(() => import('./pages/PhilosopherPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));

export default function App() {
  const { loading, requireAuth, user } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);
  const create = () => {
    if (requireAuth()) navigate('/create');
  };
  const nav = [
    { to: '/', label: 'Наблюдения', Icon: Compass },
    { to: '/chronicles', label: 'Хроники наблюдений', Icon: History },
    { to: '/philosophers', label: 'Хроники философов', Icon: BookOpen },
    { to: '/dialogs', label: 'Диалоги', Icon: MessageCircle },
    { to: '/profile?tab=saved', label: 'Сохранённое', Icon: Bookmark },
    { to: '/news', label: 'Философия сегодня', Icon: Sparkles },
    { to: '/settings', label: 'Настройки сайта', Icon: Settings },
    ...(user?.is_owner ? [{ to: '/admin', label: 'Управление сайтом', Icon: ShieldCheck }] : []),
  ];
  return (
    <MotionConfig reducedMotion="user">
      <div className="community-shell">
        <a className="skip-link" href="#main">
          Перейти к содержимому
        </a>
        <aside className="community-sidebar">
          <Link to="/" className="community-brand" aria-label="CSID — на главную">
            <Aperture size={28} strokeWidth={1.6} />
            <span>csid</span>
          </Link>
          <span className="sidebar-caption">Место для вашего взгляда</span>
          <nav aria-label="Основная навигация">
            {nav.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `community-nav-item ${isActive && (to.indexOf('?') < 0 || location.search.includes('tab=saved')) ? 'active' : ''}`
                }
              >
                <Icon size={20} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <button className="button button-primary community-create" onClick={create}>
            <Plus size={18} />
            Наблюдение
          </button>
          <div className="sidebar-bottom">
            <Link className="community-nav-item" to="/about">
              <BookOpen size={18} />
              Об идее CSID
              <ArrowUpRight size={14} />
            </Link>
            <p>
              Замечать и размышлять
              <br />
              Быть в диалоге
            </p>
          </div>
        </aside>
        <div className="community-workspace">
          <header className="community-topbar">
            <Link to="/" className="community-brand mobile-brand" aria-label="CSID — на главную">
              <Aperture size={24} />
              <span>csid</span>
            </Link>
            <PhilosophyNews compact />
            <div className="community-topbar-actions">
              <Link className="topbar-about" to="/about">
                О сообществе
              </Link>
              <AccountMenu />
            </div>
          </header>
          <main id="main" className="community-main">
            {!loading && <SiteAnnouncement />}
            <Suspense fallback={<Spinner />}>
              {loading ? (
                <Spinner />
              ) : (
                <Routes>
                  <Route path="/" element={<FeedPage />} />
                  <Route path="/chronicles" element={<ChroniclesPage />} />
                  <Route path="/chronicles/manage" element={<ChronicleManagePage />} />
                  <Route path="/philosophers" element={<PhilosophersPage />} />
                  <Route path="/philosophers/:slug" element={<PhilosopherPage />} />
                  <Route path="/observations/:id" element={<ObjectPage />} />
                  <Route path="/create" element={<CreatePage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/people/:id" element={<ProfilePage />} />
                  <Route path="/dialogs" element={<DialogsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                  <Route path="/news" element={<PhilosophyNews />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/rules" element={<RulesPage />} />
                  <Route
                    path="*"
                    element={
                      <EmptyState
                        icon={<Compass />}
                        title="Такой страницы нет"
                        action={
                          <Link className="button button-primary" to="/">
                            К наблюдениям <ArrowRight size={16} />
                          </Link>
                        }
                      />
                    }
                  />
                </Routes>
              )}
            </Suspense>
          </main>
          <footer className="community-footer">
            <span>© {new Date().getFullYear()} CSID</span>
            <Link to="/about">
              Замечать больше <ArrowUpRight size={13} />
            </Link>
          </footer>
        </div>
        <nav className="bottom-navigation" aria-label="Мобильная навигация">
          <NavLink to="/" end className="bottom-item">
            <Compass size={21} />
            <span>Лента</span>
          </NavLink>
          <NavLink to="/dialogs" className="bottom-item">
            <MessageCircle size={21} />
            <span>Диалоги</span>
          </NavLink>
          <button className="bottom-item bottom-create" onClick={create} aria-label="Создать наблюдение">
            <span>
              <Plus size={24} />
            </span>
          </button>
          <NavLink
            to="/chronicles"
            aria-label="Хроники наблюдений и философов"
            className={({ isActive }) =>
              `bottom-item ${isActive || location.pathname.startsWith('/philosophers') ? 'active' : ''}`
            }
          >
            <History size={21} />
            <span>Хроники</span>
          </NavLink>
          <AccountMenu compact />
        </nav>
      </div>
    </MotionConfig>
  );
}
function AboutPage() {
  return (
    <div className="about-page page-enter">
      <span className="eyebrow">CSID · пространство для мысли</span>
      <h1>
        Замечать
        <br />
        Размышлять
        <br />
        <em>Быть в диалоге</em>
      </h1>
      <p className="about-intro">
        CSID — место, где небольшое наблюдение может стать началом большого разговора.
      </p>
      <div className="about-points">
        {[
          {
            icon: Compass,
            title: 'Обращайте внимание',
            text: 'Делитесь моментами, вопросами и идеями, которые задержали ваш взгляд.',
          },
          {
            icon: BookOpen,
            title: 'Оставляйте рефлексии',
            text: 'Здесь важен не быстрый ответ, а ваш собственный взгляд. Необязательно соглашаться, чтобы услышать.',
          },
          {
            icon: MessageCircle,
            title: 'Находите собеседников',
            text: 'Если мысли отозвались — пригласите человека в личный диалог. Разговор начнётся после его согласия.',
          },
        ].map((item) => (
          <section key={item.title}>
            <item.icon size={25} />
            <h2>{item.title}</h2>
            <p>{item.text}</p>
          </section>
        ))}
      </div>
      <div className="about-end">
        <Sparkles size={20} />
        <p>Без гонки за вниманием. В своём темпе.</p>
      </div>
      <Link className="button button-primary" to="/">
        Посмотреть наблюдения <ArrowRight size={17} />
      </Link>
    </div>
  );
}
function RulesPage() {
  return (
    <article className="rules-page surface">
      <span className="eyebrow">Культура разговора</span>
      <h1>Правила CSID</h1>
      <p>
        CSID — пространство для наблюдений и обсуждений в философском ключе. Участники вправе задавать
        вопросы, аргументированно спорить и придерживаться разных взглядов. Эти правила помогают сохранять
        разговор содержательным и безопасным для его участников.
      </p>
      <ol>
        <li>
          <strong>Обсуждайте мысль, а не человека</strong>
          <p>
            Критика идей и аргументов допустима; оскорбления, травля, унижение, угрозы, преследование и
            дискриминация участников недопустимы.
          </p>
        </li>
        <li>
          <strong>Соблюдайте корректный тон</strong>
          <p>
            Не используйте нецензурную лексику, завуалированные ругательства и уничижительные обозначения.
            Требование распространяется на наблюдения, рефлексии, ответы, личные сообщения и предложения тем.
          </p>
        </li>
        <li>
          <strong>Уважайте приватность участников</strong>
          <p>
            Не публикуйте чужие контактные данные, переписку, изображения и иные личные сведения без согласия
            человека. Не выдавайте себя за другого участника.
          </p>
        </li>
        <li>
          <strong>Соблюдайте авторство и указывайте источники</strong>
          <p>
            Отделяйте собственные формулировки от цитат, указывайте автора и источник заимствованного
            материала. Не размещайте материалы, права на которые вам не принадлежат, если публикация
            запрещена.
          </p>
        </li>
        <li>
          <strong>Не размещайте спам и навязчивую рекламу</strong>
          <p>
            Массовые однотипные публикации, повторные приглашения, нежелательные ссылки и продвижение товаров
            или услуг без согласования с владельцем сайта не допускаются.
          </p>
        </li>
        <li>
          <strong>Поддерживайте предмет обсуждения</strong>
          <p>
            Публикуйте материалы, относящиеся к наблюдению, философской мысли или открытому вопросу. Не
            подменяйте обсуждение провокациями и намеренным срывом разговора.
          </p>
        </li>
        <li>
          <strong>Пользуйтесь функциями сайта добросовестно</strong>
          <p>
            Не мешайте работе сайта, не пытайтесь получить доступ к чужим аккаунтам и не обходите действующие
            ограничения. Не публикуйте вредоносные ссылки и инструкции, создающие непосредственную угрозу.
          </p>
        </li>
        <li>
          <strong>Сообщайте о нарушениях через жалобу</strong>
          <p>
            Если материал нарушает правила, воспользуйтесь кнопкой «Пожаловаться» и укажите причину. Не
            используйте жалобы для давления на участников или подавления несогласия.
          </p>
        </li>
        <li>
          <strong>Меры применяются с учётом обстоятельств</strong>
          <p>
            Владелец сайта рассматривает обращения и вправе удалить нарушающий материал, ограничить отдельные
            возможности аккаунта или временно либо постоянно закрыть доступ. Учитываются характер и
            повторность нарушения.
          </p>
        </li>
      </ol>
    </article>
  );
}
