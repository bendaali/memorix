import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

const CONFETTI_COLORS = [
  '#7C3AED', // brand violet
  '#10B981', // emerald
  '#F59E0B', // amber
  '#38BDF8', // sky
  '#F472B6', // pink
  '#A78BFA', // lilac
];

interface ConfettiBurstProps {
  active: boolean;
  count?: number;
}

/** Compositor-only Duolingo-style confetti celebration burst */
export function ConfettiBurst({ active, count = 34 }: ConfettiBurstProps) {
  const particles = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const spread = 110 + Math.random() * 190;
        const x = Math.cos(angle) * spread;
        const y = Math.sin(angle) * spread - 90 - Math.random() * 70;
        const fallY = y + 190 + Math.random() * 130;
        return {
          id: i,
          x,
          y,
          fallY,
          rotate: (Math.random() - 0.5) * 720,
          scale: 0.7 + Math.random() * 0.65,
          delay: Math.random() * 0.18,
          duration: 1.15 + Math.random() * 0.55,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          isCircle: i % 3 === 0,
        };
      }),
    [count]
  );

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden"
    >
      <div className="relative w-1 h-1">
        {particles.map((p) => (
          <motion.span
            key={p.id}
            initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
            animate={{
              x: [0, p.x * 0.75, p.x],
              y: [0, p.y, p.fallY],
              scale: [0, p.scale, p.scale * 0.7],
              opacity: [1, 1, 0],
              rotate: p.rotate,
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              ease: [0.16, 1, 0.3, 1],
            }}
            className={p.isCircle ? 'absolute w-2.5 h-2.5 rounded-full' : 'absolute w-3 h-2 rounded-xs'}
            style={{ backgroundColor: p.color }}
          />
        ))}
      </div>
    </div>
  );
}

/** Quick radial sparkle burst around a celebrated badge or answer */
export function SparklePop({ triggerKey }: { triggerKey: string | number }) {
  const rays = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 8;
        return {
          id: i,
          x: Math.cos(angle) * 34,
          y: Math.sin(angle) * 34,
          color: i % 2 === 0 ? '#10B981' : '#F59E0B',
        };
      }),
    []
  );

  return (
    <span
      key={triggerKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      {rays.map((r) => (
        <motion.span
          key={r.id}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
          animate={{ x: r.x, y: r.y, scale: [0, 1.2, 0], opacity: [1, 1, 0] }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="absolute w-1.5 h-1.5 rounded-full"
          style={{ backgroundColor: r.color }}
        />
      ))}
    </span>
  );
}

/** Buoyant "+10 XP" / Streak floating toast on correct quiz answer */
export function FloatingRewardToast({
  reward,
}: {
  reward: { id: number; text: string } | null;
}) {
  return (
    <AnimatePresence>
      {reward && (
        <motion.div
          key={reward.id}
          initial={{ opacity: 0, y: 12, scale: 0.8 }}
          animate={{ opacity: 1, y: -18, scale: 1 }}
          exit={{ opacity: 0, y: -38, scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-emerald-500 text-white text-xs font-extrabold tracking-wide shadow-lg shadow-emerald-500/35"
        >
          {reward.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Smooth count-up number for quiz scores & mastery stats */
export function AnimatedNumber({
  value,
  durationMs = 650,
}: {
  value: number;
  durationMs?: number;
}) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(eased * value));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);

  return <>{display}</>;
}
