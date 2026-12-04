import { useEffect, useState } from 'react';
import type { Announcement } from '../../../shared/admin';
import { api } from '../api';
import { useApp } from '../app-context';
export function SiteAnnouncement() {
  const { socket, user } = useApp();
  const [value, setValue] = useState<Announcement | null>(null);
  useEffect(() => {
    let active = true;
    let revision = 0;
    const load = () => {
      const request = ++revision;
      void api
        .announcement()
        .then((v) => {
          if (active && request === revision) setValue(v.announcement);
        })
        .catch(() => {});
    };
    load();
    socket?.on('announcement_update', load);
    socket?.on('connect', load);
    return () => {
      active = false;
      socket?.off('announcement_update', load);
      socket?.off('connect', load);
    };
  }, [socket, user?.id]);
  return value ? (
    <aside className="site-announcement" aria-label="Объявление сообщества">
      <strong>{value.title}</strong>
      {value.body}
    </aside>
  ) : null;
}
