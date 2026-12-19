import { motion } from 'framer-motion';
import { VituDevice } from '../AccountPhone';

export function Scene1() {
  return (
    <motion.section
      className="scene app-journey-scene"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.025, transition: { duration: 0.3 } }}
    >
      <motion.div
        className="signin-topline"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 0.24, duration: 0.58, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.p
        className="journey-caption-kicker"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.22, duration: 0.42 }}
      >
        APP LAUNCH
      </motion.p>
      <motion.div
        className="journey-phone-slot"
        initial={{ y: 72, scale: 0.94, rotateY: -5 }}
        animate={{ y: [72, 0, -8], scale: [0.94, 1, 1.012], rotateY: [-5, 0, 0] }}
        transition={{ duration: 3.12, ease: [0.16, 1, 0.3, 1], times: [0, 0.58, 1] }}
      >
        <VituDevice screen="splash" />
      </motion.div>
      <motion.div
        className="journey-launch-beam"
        initial={{ opacity: 0, scaleX: 0, y: '50%' }}
        animate={{ opacity: [0, 0.75, 0], scaleX: [0, 1, 0.25], y: ['50%', '0%', '-50%'] }}
        transition={{ delay: 2.35, duration: 0.8, ease: 'easeInOut' }}
      />
    </motion.section>
  );
}
