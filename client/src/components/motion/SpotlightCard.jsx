import { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';

export default function SpotlightCard({
  children,
  className = '',
  lift = true,
  dark = false,
}) {
  const cardRef = useRef(null);
  const prefersReduced = useReducedMotion();

  const handleMouseMove = (e) => {
    if (prefersReduced || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    cardRef.current.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    cardRef.current.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  const spotlightGradient = dark
    ? 'radial-gradient(300px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(16, 185, 129, 0.22), rgba(255, 255, 255, 0.08) 45%, transparent 80%)'
    : 'radial-gradient(280px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(16, 185, 129, 0.16), rgba(255, 255, 255, 0.55) 45%, transparent 80%)';

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      whileHover={lift && !prefersReduced ? { y: -4 } : undefined}
      transition={{ type: 'spring', stiffness: 360, damping: 26 }}
      className={`group relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: spotlightGradient }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}
