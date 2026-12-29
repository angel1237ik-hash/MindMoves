import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Crown, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';

type Tab = 'learn' | 'practice' | 'solve';

export const CubeAcademyScreen: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Tab>('learn');

  const cards = [
    {
      key: 'basics',
      title: 'Cube Basics',
      description: 'Learn the structure, colors and notation.',
      cta: 'Start Lesson',
      image: '/src/assets/images/cube_basics_hd_1798177940706.jpg',
      onClick: () => navigate('/cube/lessons?tier=basics'),
    },
    {
      key: 'method',
      title: 'Solving Method',
      description: 'Step-by-step beginner method (Layer by Layer).',
      cta: 'Start Practice',
      image: '/src/assets/images/cube_method_hd_1798177942822.jpg',
      onClick: () => navigate('/cube/lessons?tier=method'),
    },
    {
      key: 'advanced',
      title: 'Advanced Techniques',
      description: 'CFOP method and speed solving.',
      cta: 'Learn More',
      image: '/src/assets/images/cube_advanced_hd_1798177941855.jpg',
      onClick: () => navigate('/cube/lessons?tier=advanced'),
    },
  ];

  const handleTab = (tab: Tab) => {
    setActiveTab(tab);
    if (tab === 'solve' || tab === 'practice') {
      navigate('/cube/solve');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="px-4 pt-4 pb-24 max-w-md mx-auto lg:max-w-3xl"
    >
      <header className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="Back to home"
          className="w-11 h-11 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-xl font-bold text-white tracking-tight">Rubik&apos;s Cube Academy</h1>
        <Crown className="w-7 h-7 text-amber-400 fill-amber-400 mr-1" />
      </header>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#121638] border border-indigo-400/25 mb-5">
        {(['learn', 'practice', 'solve'] as Tab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => handleTab(tab)}
            className={`h-10 rounded-xl text-sm font-semibold capitalize cursor-pointer transition-all ${
              activeTab === tab ? 'mm-btn-primary text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Three Cube Cards matching reference */}
      <div className="space-y-4">
        {cards.map((card) => (
          <div
            key={card.key}
            className="mm-card rounded-3xl p-3 flex items-stretch gap-3.5 overflow-hidden"
          >
            <div className="w-24 sm:w-28 aspect-square self-center rounded-2xl overflow-hidden shrink-0 border border-indigo-400/30 bg-[#0D1336]">
              <img
                src={card.image}
                alt={card.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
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
