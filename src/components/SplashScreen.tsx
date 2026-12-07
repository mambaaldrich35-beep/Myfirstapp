import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Leaf, Recycle } from 'lucide-react';
import { EcoLogo } from './EcoLogo';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const duration = 1750;
    const interval = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(pct);
      if (elapsed >= duration) {
        clearInterval(interval);
        onComplete();
      }
    }, 30);

    return () => clearInterval(interval);
  }, [onComplete]);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#064E3B] text-white flex flex-col items-center justify-center px-6">
      {/* Subtle environmental backdrop */}
      <img
        src="/src/assets/images/hero_mindoro_clean_1796635565556.jpg"
        alt="Oriental Mindoro lush coastal hills"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover opacity-20"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#064E3B]/85 via-[#064E3B]/75 to-[#064E3B]" />

      {/* Decorative botanical leaf corners */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 0.16, scale: 1 }}
        transition={{ duration: 0.8 }}
        className="pointer-events-none absolute -top-10 -left-10 text-[#22C55E]"
      >
        <Leaf className="w-56 h-56 rotate-45" />
      </motion.div>
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 0.14, scale: 1 }}
        transition={{ duration: 0.8, delay: 0.1 }}
        className="pointer-events-none absolute -bottom-12 -right-12 text-[#DCFCE7]"
      >
        <Recycle className="w-64 h-64 -rotate-12" />
      </motion.div>

      <div className="relative z-10 flex flex-col items-center text-center max-w-md">
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="mb-6 p-3 rounded-3xl bg-white/10 backdrop-blur-md border border-white/15 shadow-2xl"
        >
          <EcoLogo size={84} />
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.15 }}
          className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mb-2"
        >
          EcoHub Mindoro
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.25 }}
          className="text-sm sm:text-base text-[#DCFCE7] font-medium max-w-xs leading-relaxed"
        >
          Together for a Cleaner and Greener Mindoro.
        </motion.p>

        {/* Loading indicator */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
          className="mt-10 w-56"
        >
          <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#22C55E] transition-all duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-emerald-100/80">
            <span>Preparing Oriental Mindoro Hub</span>
            <span className="font-mono tabular-nums">{progress}%</span>
          </div>
        </motion.div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-8 px-4 py-2 text-xs font-medium text-emerald-100/80 hover:text-white transition-colors min-h-[40px]"
        >
          Continue
        </button>
      </div>
    </div>
  );
};
