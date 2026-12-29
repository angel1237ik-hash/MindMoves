import React from 'react';

interface ProgressRingProps {
  percent: number;
  label: string;
  accent: 'chess' | 'cube';
  icon: React.ReactNode;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  percent,
  label,
  accent,
  icon,
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const size = 104;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const gradId = `mm-ring-${accent}`;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <defs>
            {accent === 'chess' ? (
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#6366F1" />
              </linearGradient>
            ) : (
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="100%" stopColor="#F97316" />
              </linearGradient>
            )}
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="rgba(12, 16, 44, 0.72)"
            stroke="rgba(51, 65, 115, 0.45)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500 ease-out"
            style={{
              filter:
                accent === 'chess'
                  ? 'drop-shadow(0 0 8px rgba(56, 189, 248, 0.55))'
                  : 'drop-shadow(0 0 8px rgba(249, 115, 22, 0.55))',
            }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="mb-0.5">{icon}</div>
          <span className="text-lg font-bold text-white tabular-nums leading-none">
            {clamped}%
          </span>
        </div>
      </div>
      <span className="text-sm font-semibold text-slate-200">{label}</span>
    </div>
  );
};
