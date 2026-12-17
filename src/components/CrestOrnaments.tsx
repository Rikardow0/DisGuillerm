import React from 'react';
import { resolveAssetUrl } from '../utils/assetUrl';

export const OFFICIAL_LOGO_URL = resolveAssetUrl('/assets/aistudio/image_6b9bb1b4.png');

interface CrestSealProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  dark?: boolean;
  className?: string;
  decorative?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<CrestSealProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-10 h-10',
  md: 'w-16 h-16',
  lg: 'w-32 h-32 sm:w-40 sm:h-40',
};

export const CrestSeal: React.FC<CrestSealProps> = ({
  size = 'sm',
  dark = false,
  className = '',
  decorative = false,
}) => {
  return (
    <div
      className={`relative rounded-full overflow-hidden shrink-0 select-none bg-[#F5EFE7] border transition-transform duration-200 ${
        dark
          ? 'border-[#C8A96B]/85 ring-1 ring-[#C8A96B]/30'
          : 'border-[#C8A96B]/80 ring-1 ring-[#E8DCCF]'
      } ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={OFFICIAL_LOGO_URL}
        alt={decorative ? '' : 'Emblema oficial Diseños Guillermo — 100% Calidad'}
        aria-hidden={decorative || undefined}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover object-[50%_53%] scale-[1.15]"
      />
    </div>
  );
};

interface FiligreeDividerProps {
  label?: string;
  className?: string;
}

/**
 * Fine-line gold ornamental divider echoing the circular logo's filigree scrollwork
 * and four cardinal gold bead accents.
 */
export const FiligreeDivider: React.FC<FiligreeDividerProps> = ({ label, className = '' }) => {
  return (
    <div
      aria-hidden={!label}
      className={`flex items-center justify-center gap-3 text-[#9C6B43] ${className}`}
    >
      <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#C8A96B]/60 to-[#C8A96B]" />
      <svg
        width="18"
        height="12"
        viewBox="0 0 18 12"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#C8A96B]"
      >
        <path
          d="M1 6C4.2 6 5.8 2 9 2C12.2 2 13.8 6 17 6C13.8 6 12.2 10 9 10C5.8 10 4.2 6 1 6Z"
          stroke="currentColor"
          strokeWidth="1.15"
        />
        <circle cx="9" cy="6" r="1.5" fill="currentColor" />
      </svg>
      {label && (
        <span className="text-[11px] font-medium tracking-[0.22em] uppercase text-[#9C6B43] whitespace-nowrap">
          {label}
        </span>
      )}
      {label && (
        <svg
          width="18"
          height="12"
          viewBox="0 0 18 12"
          fill="none"
          aria-hidden="true"
          className="shrink-0 text-[#C8A96B]"
        >
          <path
            d="M1 6C4.2 6 5.8 2 9 2C12.2 2 13.8 6 17 6C13.8 6 12.2 10 9 10C5.8 10 4.2 6 1 6Z"
            stroke="currentColor"
            strokeWidth="1.15"
          />
          <circle cx="9" cy="6" r="1.5" fill="currentColor" />
        </svg>
      )}
      <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#C8A96B]/60 to-[#C8A96B]" />
    </div>
  );
};

interface AtelierIconMotifProps {
  type: 'handbag' | 'heel' | 'crest';
  className?: string;
}

/**
 * Custom fine-line gold silhouettes directly referencing the handbag, heeled shoe,
 * and filigree emblem motifs inside the official Diseños Guillermo crest.
 */
export const AtelierIconMotif: React.FC<AtelierIconMotifProps> = ({
  type,
  className = 'w-6 h-6',
}) => {
  if (type === 'handbag') {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <path
          d="M11.5 11V9.2C11.5 6.8 13.5 5 16 5C18.5 5 20.5 6.8 20.5 9.2V11"
          stroke="#C8A96B"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M7.5 11H24.5L26 24.5C26.1 25.6 25.2 26.5 24.1 26.5H7.9C6.8 26.5 5.9 25.6 6 24.5L7.5 11Z"
          stroke="#C8A96B"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M7.4 14.8C10.1 17 13 18 16 18C19 18 21.9 17 24.6 14.8"
          stroke="#C8A96B"
          strokeWidth="1.3"
        />
        <rect
          x="14.2"
          y="16.4"
          width="3.6"
          height="3.8"
          rx="1"
          fill="#FAF7F2"
          stroke="#C8A96B"
          strokeWidth="1.4"
        />
      </svg>
    );
  }

  if (type === 'heel') {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <path
          d="M6.5 10.5C8.5 13.5 10.8 17.8 13.8 20.5C16.2 22.6 19.6 23.2 24.6 22.8C26 22.7 26.7 23.5 26.2 24.5C25.7 25.3 24.4 25.6 22.4 25.6H15.2C13 25.6 11.4 24.1 10.1 21.6L8.2 18.2V25.6H6.5V10.5Z"
          stroke="#C8A96B"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d="M11 16.5C13.6 18.8 16.7 19.8 20.6 19.8"
          stroke="#C8A96B"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="16" cy="16" r="11" stroke="#C8A96B" strokeWidth="1.4" />
      <circle cx="16" cy="16" r="8.2" stroke="#C8A96B" strokeWidth="1" strokeDasharray="2 2" />
      <circle cx="16" cy="5" r="1.4" fill="#C8A96B" />
      <circle cx="27" cy="16" r="1.4" fill="#C8A96B" />
      <circle cx="16" cy="27" r="1.4" fill="#C8A96B" />
      <circle cx="5" cy="16" r="1.4" fill="#C8A96B" />
      <path
        d="M12.5 16.2L15 18.7L20 13.5"
        stroke="#C8A96B"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
