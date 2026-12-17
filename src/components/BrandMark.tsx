import React from 'react';
import { OFFICIAL_LOGO_URL } from './CrestOrnaments';

interface BrandMarkProps {
  onInvisibleAdminTrigger?: () => void;
  onHomeClick?: () => void;
  dark?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  onInvisibleAdminTrigger,
  onHomeClick,
  dark = false,
}) => {
  return (
    <div className="relative inline-flex items-center gap-2 sm:gap-3 shrink-0 select-none">
      {/* Official Circular Gold DG Crest Emblem */}
      <div
        className={`relative w-10 h-10 sm:w-12 sm:h-12 rounded-full overflow-hidden flex items-center justify-center border bg-[#F5EFE7] transition-transform duration-200 hover:scale-[1.03] shrink-0 ${
          dark
            ? 'border-[#C8A96B]/85 ring-1 ring-[#C8A96B]/30'
            : 'border-[#C8A96B]/85 shadow-xs'
        }`}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt="Emblema oficial Diseños Guillermo — 100% Calidad"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-[50%_53%] scale-[1.15] pointer-events-none"
        />

        {/* Invisible Admin Access Trigger embedded directly inside the official DG emblem */}
        {onInvisibleAdminTrigger && (
          <button
            type="button"
            onClick={onInvisibleAdminTrigger}
            aria-label="Acceso privado administración"
            data-testid="invisible-admin-trigger"
            className="absolute inset-0 w-full h-full rounded-full opacity-0 cursor-default focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A96B]"
          >
            Acceso privado administración
          </button>
        )}
      </div>

      {/* Single-line Brand Wordmark */}
      {onHomeClick ? (
        <button
          type="button"
          onClick={onHomeClick}
          className={`font-display text-base sm:text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A96B] rounded-sm ${
            dark ? 'text-[#F5EFE7]' : 'text-[#111111]'
          }`}
        >
          Diseños Guillermo
        </button>
      ) : (
        <a
          href="#inicio"
          className={`font-display text-base sm:text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8A96B] rounded-sm ${
            dark ? 'text-[#F5EFE7]' : 'text-[#111111]'
          }`}
        >
          Diseños Guillermo
        </a>
      )}
    </div>
  );
};
