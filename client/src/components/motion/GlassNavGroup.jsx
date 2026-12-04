import { createContext, useContext, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const GlassNavContext = createContext({
  hoveredId: null,
  setHoveredId: () => {},
  hoverLayoutId: 'sidebar-glass-hover',
  activeLayoutId: 'sidebar-glass-active',
  variant: 'light',
});

const GLASS_SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.7,
};

/**
 * Container for navigation links, filter bars, and sidebar toggles that
 * smoothly slides a frosted-glass hover capsule and active glass pill across items.
 */
export function GlassNavGroup({
  children,
  hoverLayoutId = 'sidebar-glass-hover',
  activeLayoutId = 'sidebar-glass-active',
  variant = 'light',
  className = '',
  as: Component = 'div',
}) {
  const [hoveredId, setHoveredId] = useState(null);

  return (
    <GlassNavContext.Provider
      value={{
        hoveredId,
        setHoveredId,
        hoverLayoutId,
        activeLayoutId,
        variant,
      }}
    >
      <Component
        onMouseLeave={() => setHoveredId(null)}
        className={className}
      >
        {children}
      </Component>
    </GlassNavContext.Provider>
  );
}

/**
 * Individual glassmorphic nav/toggle surface with clipped cursor-tracking internal
 * light-refraction sheen, shared layoutId hover/active pills, and spring tap feedback.
 */
export function GlassNavItem({
  id,
  isActive = false,
  roundedClass = 'rounded-xl',
  hoverClassName = '',
  activeClassName = '',
  className = '',
  children,
}) {
  const {
    hoveredId,
    setHoveredId,
    hoverLayoutId,
    activeLayoutId,
    variant,
  } = useContext(GlassNavContext);
  const prefersReduced = useReducedMotion();
  const itemRef = useRef(null);

  const isHovered = hoveredId === id;
  const isDark = variant === 'dark';

  const resolvedHoverClass =
    hoverClassName || (isDark ? 'glass-pill-dark' : 'glass-pill');
  const resolvedActiveClass =
    activeClassName ||
    (isDark ? 'glass-pill-dark-active' : 'glass-pill-active');

  const sheenGradient = isDark
    ? 'radial-gradient(150px circle at var(--gx, 50%) var(--gy, 50%), rgba(255, 255, 255, 0.24), rgba(16, 185, 129, 0.14) 48%, transparent 78%)'
    : 'radial-gradient(150px circle at var(--gx, 50%) var(--gy, 50%), rgba(255, 255, 255, 0.78), rgba(16, 185, 129, 0.16) 50%, transparent 80%)';

  const handleMouseMove = (e) => {
    if (prefersReduced || !itemRef.current) return;
    const rect = itemRef.current.getBoundingClientRect();
    itemRef.current.style.setProperty('--gx', `${e.clientX - rect.left}px`);
    itemRef.current.style.setProperty('--gy', `${e.clientY - rect.top}px`);
  };

  return (
    <motion.div
      ref={itemRef}
      onMouseEnter={() => setHoveredId(id)}
      onMouseMove={handleMouseMove}
      whileTap={prefersReduced ? undefined : { scale: 0.97 }}
      transition={GLASS_SPRING}
      className={`group/glass relative ${roundedClass} ${className}`}
    >
      {/* Clipped Glass Background & Internal Light-Refraction Layer */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden ${roundedClass}`}
      >
        {/* Sliding Frosted-Glass Hover Pill */}
        <AnimatePresence>
          {isHovered && (
            <motion.span
              key="hover-pill"
              layoutId={hoverLayoutId}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={GLASS_SPRING}
              className={`absolute inset-0 z-0 ${roundedClass} ${resolvedHoverClass}`}
            />
          )}
        </AnimatePresence>

        {/* Active Elevated Emerald Glass Pill */}
        {isActive && (
          <motion.span
            layoutId={activeLayoutId}
            transition={GLASS_SPRING}
            className={`absolute inset-0 z-[1] ${roundedClass} ${resolvedActiveClass}`}
          />
        )}

        {/* Clipped Internal Light-Refraction Sheen */}
        <span
          className={`absolute inset-0 z-[2] opacity-0 transition-opacity duration-200 group-hover/glass:opacity-100 ${roundedClass}`}
          style={{ background: sheenGradient }}
        />
      </div>

      {/* Item Content */}
      <div className="relative z-10 h-full w-full">{children}</div>
    </motion.div>
  );
}

/**
 * Liquid-Glass Toggle Switch with frosted track, luminous emerald glow when ON,
 * and glossy spring-animated thumb.
 */
export function GlassSwitch({ checked = false, className = '' }) {
  const prefersReduced = useReducedMotion();

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex h-5 w-9 shrink-0 items-center overflow-hidden rounded-full border p-0.5 backdrop-blur-md transition-all duration-300 ${
        checked
          ? 'justify-end border-emerald-300/70 bg-emerald-500/35 shadow-[inset_0_0_12px_rgba(16,185,129,0.65),0_2px_10px_rgba(16,185,129,0.35)]'
          : 'justify-start border-white/20 bg-slate-800/70 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]'
      } ${className}`}
    >
      <motion.span
        layout
        whileTap={prefersReduced ? undefined : { scaleX: 1.18 }}
        transition={{ type: 'spring', stiffness: 500, damping: 28 }}
        className={`inline-block h-3.5 w-3.5 rounded-full shadow-md ${
          checked
            ? 'bg-gradient-to-b from-white to-emerald-100 ring-1 ring-white/80'
            : 'bg-gradient-to-b from-slate-100 to-slate-300'
        }`}
      />
    </span>
  );
}

export default GlassNavGroup;
