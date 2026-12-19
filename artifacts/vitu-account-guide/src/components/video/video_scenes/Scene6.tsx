import { motion } from 'framer-motion';
import { CheckMark } from '../AccountPhone';

export function Scene6() {
  return (
    <motion.section className="scene ready-field" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 1 }}>
      <motion.div className="word-lockup" initial={{ opacity: 0, scale: 0.7, x: -35 }} animate={{ opacity: 1, scale: 1, x: 0 }} transition={{ duration: 0.64, ease: [0.16, 1, 0.3, 1] }}>VITU</motion.div>
      <motion.div className="check-seal" initial={{ opacity: 0, rotate: -35, scale: 0.2 }} animate={{ opacity: 1, rotate: 0, scale: 1 }} transition={{ delay: 0.45, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}><CheckMark size="8vmin" /></motion.div>
      <motion.h1 className="display ready-title" initial={{ opacity: 0, y: 50, clipPath: 'inset(100% 0 0)' }} animate={{ opacity: 1, y: 0, clipPath: 'inset(0 0 0)' }} transition={{ delay: 0.38, duration: 0.6 }}>YOU’RE<br/>IN.</motion.h1>
      <motion.p className="ready-copy" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.15, duration: 0.5 }}>
        Your account is ready.<br/><span style={{ color: '#d8f4df' }}>Sign in and start watching.</span>
      </motion.p>
      <motion.div className="ready-phone" initial={{ opacity: 0, scale: 1.8, rotate: -15 }} animate={{ opacity: [0, 0.5, 0.35], scale: [1.8, 1, 0.7], rotate: [-15, 0, 4] }} transition={{ delay: 0.7, duration: 1.4 }} />
      <motion.div style={{ position: 'absolute', left: '14%', right: '14%', bottom: '16%', height: '.7vmin', borderRadius: '99px', background: '#f4f0df' }} initial={{ scaleX: 0, transformOrigin: 'left' }} animate={{ scaleX: [0, 1, 0.45], x: [0, 0, 100] }} transition={{ delay: 2.75, duration: 1.1, ease: 'easeInOut' }} />
    </motion.section>
  );
}
