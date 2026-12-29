import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Swords } from 'lucide-react';
import { motion } from 'framer-motion';

export const PracticeHubScreen: React.FC = () => {
  const navigate = useNavigate();

  const items = [
    {
      title: 'Chess Tactical Puzzles',
      desc: 'Daily checkmates, forks, pins, and endgame challenges.',
      cta: 'Solve Puzzles',
      image: '/src/assets/images/chess_practice_hd_1798177937881.jpg',
      to: '/chess/practice',
    },
    {
      title: 'Play Against Computer',
      desc: 'Challenge Leo, Raven, or Magnus with live move commentary.',
      cta: 'Choose Opponent',
      image: '/src/assets/images/chess_bot_hd_1798177940547.jpg',
      to: '/chess/opponents',
    },
    {
      title: '3D Rubik\'s Cube Practice',
      desc: 'Interactive 3D cube with scramble, timer, notation & solver hints.',
      cta: 'Open 3D Cube',
      image: '/src/assets/images/cube_method_hd_1798177942822.jpg',
      to: '/cube/solve',
    },
    {
      title: 'Sudoku Logic Puzzles',
      desc: 'Unique-solution 9×9 boards with pencil notes, Daily Sudoku & smart hints.',
      cta: 'Play Sudoku',
      image: '/src/assets/images/sudoku_academy_hd_1798365002330.jpg',
      to: '/sudoku',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-5 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center gap-2.5 mb-5">
        <Swords className="w-6 h-6 text-violet-400" />
        <h1 className="text-2xl font-bold text-white">Practice</h1>
      </header>

      <div className="space-y-3.5">
        {items.map((item) => (
          <button
            key={item.title}
            type="button"
            onClick={() => navigate(item.to)}
            className="w-full mm-card rounded-3xl p-3 flex items-center gap-3.5 text-left cursor-pointer hover:border-violet-400/80 transition-colors"
          >
            <img
              src={item.image}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-2xl object-cover object-center border border-indigo-400/35 shrink-0 bg-[#080B20]"
            />
            <div className="flex-1 min-w-0">
              <h2 className="text-base font-bold text-white leading-snug">{item.title}</h2>
              <p className="text-xs text-slate-300 mt-1 line-clamp-2">{item.desc}</p>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-violet-300">
                {item.cta} <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </button>
        ))}
      </div>
    </motion.div>
  );
};
