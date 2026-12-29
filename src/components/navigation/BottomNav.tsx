import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, BookOpen, Swords, Trophy, User } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/lessons', label: 'Lessons', icon: BookOpen, end: false },
  { to: '/practice', label: 'Practice', icon: Swords, end: false },
  { to: '/achievements', label: 'Achievements', icon: Trophy, end: false },
  { to: '/profile', label: 'Profile', icon: User, end: false },
];

export const BottomNav: React.FC = () => {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-40 px-2 pt-3 pb-safe pointer-events-none bg-gradient-to-t from-[#060919] via-[#060919]/85 to-transparent"
    >
      <div className="max-w-lg mx-auto mm-nav-bar rounded-2xl px-1.5 py-1.5 flex items-stretch gap-0.5 sm:gap-1 pointer-events-auto">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-auto min-w-fit flex-col items-center justify-center min-h-[48px] rounded-xl px-1.5 sm:px-2.5 transition-colors duration-150 ${
                isActive
                  ? 'bg-gradient-to-b from-violet-500/45 to-indigo-600/35 text-white border border-violet-300/45 shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                  : 'text-slate-300/80 [@media(hover:hover)]:hover:text-white [@media(hover:hover)]:hover:bg-white/5 border border-transparent'
              }`
            }
          >
            <Icon className="w-5 h-5 shrink-0" />
            <span className="text-[10px] sm:text-[10.5px] font-semibold mt-0.5 leading-tight tracking-[-0.01em] whitespace-nowrap">
              {label}
            </span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
};
