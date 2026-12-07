import React from 'react';

interface EcoLogoProps {
  size?: number;
  className?: string;
}

export const EcoLogo: React.FC<EcoLogoProps> = ({ size = 44, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="EcoHub Mindoro emblem"
    >
      <rect width="64" height="64" rx="18" fill="#064E3B" />
      <circle cx="32" cy="32" r="22" stroke="#22C55E" strokeOpacity="0.28" strokeWidth="2" />
      {/* Recycling arc loop */}
      <path
        d="M21 24C24.5 18.5 31.8 16.5 37.8 19.2L35.5 22.8L45 24.5L43.5 15L40.8 17.5C33.2 13.5 23.2 15.8 18.5 23.2L21 24Z"
        fill="#22C55E"
      />
      <path
        d="M44.5 31.5C45 38.2 40.5 44.5 33.8 46.2L34.5 42.2L26.5 47.2L33.8 52.5L34 48.8C42.5 47 48.5 39.2 47.5 30.8L44.5 31.5Z"
        fill="#DCFCE7"
      />
      <path
        d="M22.5 43C17.8 38.2 17 30.8 20.5 25.2L23.8 27.5L23.5 18L14.5 21.5L17.8 23.5C13.5 30.5 14.5 39.8 20.5 45.5L22.5 43Z"
        fill="#15803D"
      />
      {/* Central Mindoro Leaf */}
      <path
        d="M32 23C27 27 26.5 34.5 32 39.5C37.5 34.5 37 27 32 23Z"
        fill="#22C55E"
      />
      <path
        d="M32 26V41"
        stroke="#064E3B"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
};
