import { BookOpen, History } from 'lucide-react';
import { NavLink } from 'react-router-dom';

export function ChroniclesNav() {
  return (
    <nav className="chronicles-nav" aria-label="Разделы хроник">
      <NavLink to="/chronicles" end>
        <History size={16} />
        Наблюдения
      </NavLink>
      <NavLink to="/philosophers">
        <BookOpen size={16} />
        Философы
      </NavLink>
    </nav>
  );
}
