import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, BookOpen, ThumbsUp, Sparkles } from 'lucide-react';
import type { MoveQuality } from '@/src/types';

interface EvaluationBadgeProps {
  quality: MoveQuality;
  compact?: boolean;
}

const CONFIG: Record<
  MoveQuality,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  BEST: {
    label: 'Best',
    className: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
    icon: CheckCircle2,
  },
  EXCELLENT: {
    label: 'Excellent',
    className: 'bg-teal-500/20 text-teal-300 border-teal-400/50',
    icon: Sparkles,
  },
  GOOD: {
    label: 'Good',
    className: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
    icon: ThumbsUp,
  },
  BOOK: {
    label: 'Book',
    className: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50',
    icon: BookOpen,
  },
  INACCURACY: {
    label: 'Inaccuracy',
    className: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    icon: AlertTriangle,
  },
  MISTAKE: {
    label: 'Mistake',
    className: 'bg-orange-500/25 text-orange-300 border-orange-400/50',
    icon: AlertTriangle,
  },
  BLUNDER: {
    label: 'Blunder',
    className: 'bg-rose-500/25 text-rose-300 border-rose-400/50',
    icon: XCircle,
  },
};

export const EvaluationBadge: React.FC<EvaluationBadgeProps> = ({ quality, compact = false }) => {
  const cfg = CONFIG[quality];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap shrink-0 ${cfg.className} ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <Icon className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      {cfg.label}
    </span>
  );
};
