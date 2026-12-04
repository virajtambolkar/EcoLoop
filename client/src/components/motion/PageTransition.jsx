import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocation, useOutlet } from 'react-router-dom';
import { cloneElement } from 'react';

export default function PageTransition({ children, transitionKey }) {
  const prefersReduced = useReducedMotion();
  const location = useLocation();
  const outlet = useOutlet();

  const resolvedKey = transitionKey || location.pathname;
  const content =
    children !== undefined
      ? children
      : outlet
      ? cloneElement(outlet, { key: resolvedKey })
      : null;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={resolvedKey}
        initial={
          prefersReduced
            ? { opacity: 1 }
            : { opacity: 0, y: 10, scale: 0.99 }
        }
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={
          prefersReduced
            ? { opacity: 1 }
            : { opacity: 0, y: -6, scale: 0.99 }
        }
        transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.75 }}
      >
        {content}
      </motion.div>
    </AnimatePresence>
  );
}
