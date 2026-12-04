import { motion } from 'motion/react';

export function LiquidNavPill({
  layoutId,
  className = 'rounded-xl bg-emerald-500/15 border border-emerald-500/25',
}) {
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
      className={`pointer-events-none absolute inset-0 z-0 ${className}`}
    />
  );
}

export default LiquidNavPill;
