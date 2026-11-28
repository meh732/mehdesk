import React from 'react';
import { normalizeDeskId } from '../utils/webrtc';

interface DeskIdDisplayProps {
  id: string | null | undefined;
  className?: string;
}

/**
 * BiDi-proof Desk ID renderer.
 * Splits any 9-digit Desk ID into three separate flex items inside an explicit
 * LTR-isolated flex-row container so RTL browsers/OS engines can NEVER reverse
 * the 3-digit groups (e.g., 737 539 258 always renders left-to-right as 737 539 258).
 */
export const DeskIdDisplay: React.FC<DeskIdDisplayProps> = ({ id, className = '' }) => {
  const raw = (id || '').toString().trim();
  const digits = normalizeDeskId(raw);

  if (/^\d{9}$/.test(digits)) {
    const g1 = digits.slice(0, 3);
    const g2 = digits.slice(3, 6);
    const g3 = digits.slice(6, 9);
    return (
      <span
        dir="ltr"
        data-desk-id={digits}
        className={`inline-flex flex-row items-center gap-[0.32em] font-mono tabular-nums [direction:ltr] [unicode-bidi:isolate] ${className}`}
      >
        <span>{g1}</span>
        <span>{g2}</span>
        <span>{g3}</span>
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      data-desk-id={digits || raw}
      className={`inline-block font-mono [direction:ltr] [unicode-bidi:isolate] ${className}`}
    >
      {raw}
    </span>
  );
};
