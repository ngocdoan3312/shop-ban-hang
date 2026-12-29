import React from 'react';

const PETALS = [
  { id: 1, type: 'flower', left: '4%', size: 15, duration: 15, delay: -2, drift: 34, opacity: 0.58 },
  { id: 2, type: 'speck', left: '11%', size: 5, duration: 12, delay: -6, drift: -20, opacity: 0.5 },
  { id: 3, type: 'petal', left: '19%', size: 11, duration: 17, delay: -1, drift: 26, opacity: 0.52 },
  { id: 4, type: 'speck', left: '27%', size: 4, duration: 14, delay: -9, drift: 18, opacity: 0.42 },
  { id: 5, type: 'flower', left: '35%', size: 13, duration: 18, delay: -4, drift: -30, opacity: 0.48 },
  { id: 6, type: 'petal', left: '43%', size: 10, duration: 16, delay: -11, drift: 22, opacity: 0.45 },
  { id: 7, type: 'speck', left: '52%', size: 5, duration: 13, delay: -3, drift: -24, opacity: 0.48 },
  { id: 8, type: 'petal', left: '61%', size: 12, duration: 19, delay: -8, drift: 32, opacity: 0.5 },
  { id: 9, type: 'speck', left: '68%', size: 4, duration: 12.5, delay: -5, drift: 16, opacity: 0.45 },
  { id: 10, type: 'flower', left: '76%', size: 14, duration: 16.5, delay: -12, drift: -28, opacity: 0.54 },
  { id: 11, type: 'petal', left: '84%', size: 10, duration: 15.5, delay: -7, drift: -22, opacity: 0.46 },
  { id: 12, type: 'speck', left: '89%', size: 5, duration: 13.5, delay: -2.5, drift: 20, opacity: 0.42 },
  { id: 13, type: 'petal', left: '94%', size: 12, duration: 18.5, delay: -10, drift: -26, opacity: 0.5 },
  { id: 14, type: 'speck', left: '48%', size: 3.5, duration: 16, delay: -13, drift: 28, opacity: 0.4 },
];

export default function TetPetals({ enabled = true }) {
  if (!enabled) return null;

  return (
    <div className="tet-petals-layer" aria-hidden="true">
      {PETALS.map((p) => (
        <span
          key={p.id}
          className={`tet-petal tet-petal-${p.type}`}
          style={{
            left: p.left,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            '--petal-drift': `${p.drift}px`,
          }}
        >
          {p.type === 'flower' && (
            <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none">
              <circle cx="12" cy="6.2" r="4.1" fill="#f0d998" />
              <circle cx="17.5" cy="10.2" r="4.1" fill="#ebd084" />
              <circle cx="15.4" cy="16.7" r="4.1" fill="#f0d998" />
              <circle cx="8.6" cy="16.7" r="4.1" fill="#ebd084" />
              <circle cx="6.5" cy="10.2" r="4.1" fill="#f0d998" />
              <circle cx="12" cy="12" r="2.1" fill="#c59a45" />
            </svg>
          )}
          {p.type === 'petal' && (
            <svg viewBox="0 0 20 20" width="100%" height="100%" fill="none">
              <path
                d="M10 2C14.2 3.2 16.4 8.2 13.8 13.4C12.2 16.5 9.8 18 9.8 18C9.8 18 6.4 15.6 5.2 11.7C3.8 7.2 6 3 10 2Z"
                fill="#eed58e"
              />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}
