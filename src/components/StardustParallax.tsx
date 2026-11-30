import { motion, useScroll, useTransform } from 'framer-motion';

interface Particle {
  id: number;
  x: string;
  y: string;
  size: number;
  opacity: number;
  layer: 'slow' | 'medium' | 'fast';
  duration: number;
  delay: number;
}

const PARTICLES: Particle[] = [
  { id: 1, x: '8%', y: '12%', size: 2, opacity: 0.45, layer: 'slow', duration: 9, delay: 0 },
  { id: 2, x: '22%', y: '28%', size: 3, opacity: 0.3, layer: 'fast', duration: 7, delay: 1.2 },
  { id: 3, x: '37%', y: '18%', size: 1.5, opacity: 0.55, layer: 'medium', duration: 11, delay: 0.5 },
  { id: 4, x: '54%', y: '9%', size: 2.5, opacity: 0.35, layer: 'slow', duration: 10, delay: 2.1 },
  { id: 5, x: '71%', y: '22%', size: 2, opacity: 0.5, layer: 'fast', duration: 8, delay: 0.8 },
  { id: 6, x: '86%', y: '15%', size: 3, opacity: 0.25, layer: 'medium', duration: 12, delay: 1.5 },
  { id: 7, x: '14%', y: '52%', size: 2, opacity: 0.4, layer: 'fast', duration: 9, delay: 2.4 },
  { id: 8, x: '31%', y: '64%', size: 1.5, opacity: 0.45, layer: 'slow', duration: 13, delay: 0.3 },
  { id: 9, x: '48%', y: '46%', size: 2.5, opacity: 0.3, layer: 'medium', duration: 8, delay: 1.8 },
  { id: 10, x: '66%', y: '58%', size: 2, opacity: 0.5, layer: 'slow', duration: 10, delay: 0.9 },
  { id: 11, x: '82%', y: '48%', size: 3, opacity: 0.28, layer: 'fast', duration: 7, delay: 2.8 },
  { id: 12, x: '92%', y: '68%', size: 1.5, opacity: 0.45, layer: 'medium', duration: 11, delay: 1.1 },
  { id: 13, x: '19%', y: '84%', size: 2.5, opacity: 0.35, layer: 'medium', duration: 9, delay: 0.6 },
  { id: 14, x: '44%', y: '88%', size: 2, opacity: 0.4, layer: 'fast', duration: 8, delay: 2.0 },
  { id: 15, x: '75%', y: '82%', size: 2, opacity: 0.45, layer: 'slow', duration: 12, delay: 1.4 },
];

export function StardustParallax() {
  const { scrollY } = useScroll();
  const ySlow = useTransform(scrollY, [0, 3000], [0, -160]);
  const yMedium = useTransform(scrollY, [0, 3000], [0, -340]);
  const yFast = useTransform(scrollY, [0, 3000], [0, -560]);

  const getLayerY = (layer: Particle['layer']) => {
    if (layer === 'slow') return ySlow;
    if (layer === 'medium') return yMedium;
    return yFast;
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      {PARTICLES.map((p) => (
        <motion.div
          key={p.id}
          style={{
            left: p.x,
            top: p.y,
            y: getLayerY(p.layer),
          }}
          className="absolute"
        >
          <motion.span
            animate={{
              y: [0, -18, 0],
              x: [0, 8, -5, 0],
              opacity: [p.opacity * 0.4, p.opacity, p.opacity * 0.4],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            style={{
              width: `${p.size}px`,
              height: `${p.size}px`,
            }}
            className="block rounded-full bg-[#E0E6ED] shadow-[0_0_8px_rgba(224,230,237,0.75)]"
          />
        </motion.div>
      ))}
    </div>
  );
}
