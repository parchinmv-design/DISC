import { useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  LogOut,
  Settings,
  UserRound,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../app-context';
import { Avatar } from './ui';

const links = [
  { to: '/profile', label: 'Мой профиль', Icon: UserRound },
  { to: '/settings', label: 'Настройки сайта', Icon: Settings },
  { to: '/profile?tab=saved', label: 'Сохранённое', Icon: Bookmark },
  { to: '/profile?tab=aware', label: 'Оценки «Осознанно»', Icon: ArrowUp },
  { to: '/profile?tab=chaotic', label: 'Оценки «Хаотично»', Icon: ArrowDown },
];
export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { user, openAuth, logout } = useApp();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  if (!user)
    return (
      <button className={compact ? 'bottom-item' : 'button button-primary'} onClick={() => openAuth('login')}>
        <UserRound size={20} />
        <span>Войти</span>
      </button>
    );
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          className={compact ? 'bottom-item account-trigger-mobile' : 'account-trigger'}
          aria-label="Меню аккаунта"
        >
          <Avatar name={user.username} src={user.avatar_url} size="sm" />
          {compact ? (
            <span>Профиль</span>
          ) : (
            <>
              <span className="account-trigger-name">{user.username}</span>
              <ChevronDown size={14} />
            </>
          )}
        </button>
      </Popover.Trigger>
      <AnimatePresence>
        {open && (
          <Popover.Portal forceMount>
            <Popover.Content
              forceMount
              asChild
              align="end"
              side={compact ? 'top' : 'bottom'}
              sideOffset={10}
              collisionPadding={12}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                menu.current?.querySelector('a')?.focus();
              }}
            >
              <motion.div
                ref={menu}
                className="account-popover"
                aria-label="Аккаунт CSID"
                initial={{ opacity: 0, y: compact ? 8 : -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: compact ? 8 : -8, scale: 0.97 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="account-popover-person">
                  <Avatar name={user.username} src={user.avatar_url} />
                  <div>
                    <strong>{user.username}</strong>
                    <span>{user.philosophy || 'Ваше пространство в CSID'}</span>
                  </div>
                </div>
                <nav aria-label="Меню аккаунта">
                  {[
                    ...links,
                    ...(user.is_owner
                      ? [{ to: '/admin', label: 'Управление сайтом', Icon: ShieldCheck }]
                      : []),
                  ].map(({ to, label, Icon }) => (
                    <Link className="account-menu-item" key={to} to={to} onClick={() => setOpen(false)}>
                      <Icon size={18} />
                      <span>{label}</span>
                      <ArrowUpRight size={14} />
                    </Link>
                  ))}
                </nav>
                <button
                  className="account-menu-item account-logout"
                  onClick={() => {
                    setOpen(false);
                    logout();
                    navigate('/');
                  }}
                >
                  <LogOut size={18} />
                  Выйти из аккаунта
                </button>
              </motion.div>
            </Popover.Content>
          </Popover.Portal>
        )}
      </AnimatePresence>
    </Popover.Root>
  );
}
