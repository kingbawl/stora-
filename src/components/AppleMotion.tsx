import {
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';

/**
 * Apple-inspired spring and deceleration tokens used throughout Stora.
 */
export const APPLE_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 32,
  mass: 0.85,
};

export const APPLE_GENTLE_SPRING = {
  type: 'spring' as const,
  stiffness: 220,
  damping: 26,
  mass: 0.95,
};

export const APPLE_EASE = [0.22, 1, 0.36, 1] as const;

interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  glare?: boolean;
}

/**
 * Pointer-tracked 3D perspective card inspired by Apple Card & visionOS hover depth.
 * Runs entirely on GPU transform/opacity layers with spring smoothing.
 */
export function Tilt3DCard({
  children,
  className = '',
  maxTilt = 7,
  glare = true,
}: Tilt3DCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const [hovered, setHovered] = useState(false);

  const rawRotateX = useTransform(mouseY, [0, 1], [maxTilt, -maxTilt]);
  const rawRotateY = useTransform(mouseX, [0, 1], [-maxTilt, maxTilt]);
  const rotateX = useSpring(rawRotateX, {stiffness: 220, damping: 24, mass: 0.6});
  const rotateY = useSpring(rawRotateY, {stiffness: 220, damping: 24, mass: 0.6});

  const glareX = useTransform(mouseX, [0, 1], ['0%', '100%']);
  const glareY = useTransform(mouseY, [0, 1], ['0%', '100%']);
  const glareBg = useMotionTemplate`radial-gradient(420px circle at ${glareX} ${glareY}, rgba(255,255,255,0.22), transparent 60%)`;

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    mouseX.set(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
    mouseY.set(Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)));
  };

  const handleLeave = () => {
    setHovered(false);
    mouseX.set(0.5);
    mouseY.set(0.5);
  };

  return (
    <div style={{perspective: 1100}} className="relative">
      <motion.div
        ref={ref}
        onMouseEnter={() => setHovered(true)}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        className={`relative will-change-transform ${className}`}
      >
        {children}
        {glare && (
          <motion.div
            aria-hidden="true"
            style={{
              background: glareBg,
              opacity: hovered ? 1 : 0,
            }}
            transition={{duration: 0.25}}
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          />
        )}
      </motion.div>
    </div>
  );
}

interface RevealInProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

/**
 * Scroll-linked entrance animation with Apple deceleration curve.
 */
export function RevealIn({
  children,
  className = '',
  delay = 0,
  y = 24,
}: RevealInProps) {
  return (
    <motion.div
      initial={{opacity: 0, y, scale: 0.98}}
      whileInView={{opacity: 1, y: 0, scale: 1}}
      viewport={{once: true, amount: 'some'}}
      transition={{duration: 0.65, delay, ease: APPLE_EASE}}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps {
  children: ReactNode;
  index?: number;
  className?: string;
}

export function StaggerItem({
  children,
  index = 0,
  className = '',
}: StaggerItemProps) {
  return (
    <motion.div
      initial={{opacity: 0, y: 18, scale: 0.97}}
      animate={{opacity: 1, y: 0, scale: 1}}
      transition={{
        duration: 0.42,
        delay: Math.min(index * 0.045, 0.36),
        ease: APPLE_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Tactile spring button press attributes for interactive CTAs.
 */
export const tapSpringProps = {
  whileHover: {scale: 1.018},
  whileTap: {scale: 0.96},
  transition: APPLE_SPRING,
};
