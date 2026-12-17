import React from 'react';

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
      {/* Circular Gold DG Monogram Emblem */}
      <div
        className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center border transition-transform duration-200 ${
          dark
            ? 'border-[#C8A96B]/70 bg-[#111111] text-[#C8A96B]'
            : 'border-[#C8A96B] bg-[#FAF7F2] text-[#111111]'
        }`}
      >
        <span
          aria-hidden="true"
          className="font-display text-sm sm:text-base font-semibold tracking-tight leading-none"
        >
          DG
        </span>
        {/* Subtle inner decorative ring from Brand Manual */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[3px] rounded-full border border-[#C8A96B]/40"
        />

        {/* Invisible Admin Access Trigger embedded directly inside the DG emblem */}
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
