import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Crown, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';

type Tab = 'learn' | 'practice' | 'play';

export const ChessAcademyScreen: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Tab>('learn');

  const cards = [
    {
      key: 'learn',
      title: 'Learn Chess',
      description: 'Master the basics to advanced strategies.',
      cta: 'Start Learning',
      image: '/src/assets/images/chess_learn_hd_1798177940158.jpg',
      objectPos: 'object-top',
      onClick: () => navigate('/chess/lessons'),
    },
    {
      key: 'practice',
      title: 'Practice Chess',
      description: 'Solve puzzles and improve your skills.',
      cta: 'Start Practice',
      image: '/src/assets/images/chess_practice_hd_1798177937881.jpg',
      objectPos: 'object-center',
      onClick: () => navigate('/chess/practice'),
    },
    {
      key: 'play',
      title: 'Play Against Computer',
      description: 'Challenge AI with different difficulty levels.',
      cta: 'Play Now',
      image: '/src/assets/images/chess_bot_hd_1798177940547.jpg',
      objectPos: 'object-center',
      onClick: () => navigate('/chess/opponents'),
    },
    {
      key: 'two-player',
      title: 'Two Player Chess',
      description: 'Play local or online on a wooden board with clocks & post-game review.',
      cta: 'Play 2P',
      image: '/src/assets/images/two_player_chess_hd_1798178395136.jpg',
      objectPos: 'object-center',
      onClick: () => navigate('/chess/two-player'),
    },
    {
      key: 'arena-3d',
      title: '3D Wood Chess',
      description: 'Play on a realistic landscape 3D board with side trays & AI.',
      cta: 'Play 3D',
      image: '/src/assets/images/chess_3d_wood_1798359727205.jpg',
      objectPos: 'object-center',
      onClick: () => navigate('/chess/3d'),
    },
  ];

  const handleTabClick = (tab: Tab) => {
    setActiveTab(tab);
    if (tab === 'learn') {
      // keep overview visible or navigate on card click
    } else if (tab === 'practice') {
      navigate('/chess/practice');
    } else {
      navigate('/chess/opponents');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Back to home"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white tracking-tight">Chess Academy</h1>
        <Crown className="w-7 h-7 text-amber-400 fill-amber-400 mr-1" />
      </header>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-5">
        {(['learn', 'practice', 'play'] as Tab[]).map((tab) => {
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabClick(tab)}
              className={`h-10 rounded-xl text-sm font-semibold capitalize cursor-pointer transition-all whitespace-nowrap ${
                active
                  ? 'mm-btn-primary text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Three Academy Cards matching reference */}
      <div className="space-y-4">
        {cards.map((card) => (
          <div
            key={card.key}
            className="mm-card rounded-3xl p-3 flex items-stretch gap-3.5 overflow-hidden"
          >
            <div className="w-28 sm:w-32 aspect-square self-center rounded-2xl overflow-hidden shrink-0 border border-indigo-400/30 bg-[#0D1336]">
              <img
                src={card.image}
                alt={card.title}
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${card.objectPos}`}
              />
            </div>
            <div className="flex-1 flex flex-col justify-between py-1 min-w-0">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
                  {card.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-snug">
                  {card.description}
                </p>
              </div>
              <button
                type="button"
                onClick={card.onClick}
                className="mt-3 h-10 px-4 rounded-xl mm-btn-primary text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 self-start cursor-pointer transition-transform active:scale-95 whitespace-nowrap"
              >
                {card.cta}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
};
