import { motion } from 'framer-motion';
import { AccountPhone, FingerTap } from '../AccountPhone';

export function Scene2() {
  return (
    <motion.section className="scene" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: [1, 1.025] }} transition={{ duration: 4.25, ease: 'easeOut' }} exit={{ opacity: 0, scale: 1.06, transition: { duration: 0.35 } }}>
      <motion.div style={{ position: 'absolute', inset: '-10%', zIndex: 0, borderRadius: '50%', background: '#f4f0df' }} initial={{ scale: 0.3, rotate: -20 }} animate={{ scale: 1.5, rotate: 8 }} transition={{ duration: 1.2, ease: 'easeOut' }} />
      <motion.p className="eyebrow" style={{ position: 'absolute', top: '8%', left: '8%', zIndex: 5, color: '#18231d' }} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>01 / OPEN AN ACCOUNT</motion.p>
      <AccountPhone />
      <motion.div className="tap-ring" style={{ top: '69%', left: '45%' }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.05, 1.75], opacity: [0, 1, 0] }} transition={{ delay: 2.5, duration: 0.7 }} />
      <FingerTap delay={2.3} />
      <motion.div style={{ position: 'absolute', top: '68%', left: '19%', zIndex: 8, width: '62%', height: '9%', border: '.45vmin solid #48df92', borderRadius: '2.5vmin', pointerEvents: 'none' }} initial={{ opacity: 0, scale: 0.86 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.86, 1, 1.04, 1.2] }} transition={{ delay: 1.9, duration: 1.2 }} />
      <motion.p className="mini-note" style={{ color: '#18231d', bottom: '8%' }} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.25 }}>Tap <strong>Create account</strong> to begin.</motion.p>
    </motion.section>
  );
}
