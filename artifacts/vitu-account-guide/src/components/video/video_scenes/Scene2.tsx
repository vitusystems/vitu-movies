import { motion } from 'framer-motion';
import { VituDevice } from '../AccountPhone';

export function Scene2() {
  return (
    <motion.section
      className="scene app-journey-scene"
      initial={{ opacity: 1, clipPath: 'inset(45% 38% 45% 38% round 12vmin)' }}
      animate={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0% round 0vmin)' }}
      exit={{ opacity: 0, y: -20, transition: { duration: 0.34 } }}
      transition={{ duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.p
        className="journey-caption-kicker"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.28, duration: 0.38 }}
      >
        01 / HOME
      </motion.p>
      <motion.div
        className="journey-phone-slot journey-phone-home"
        initial={{ scale: 1.025, y: 18 }}
        animate={{ scale: [1.025, 1, 1.018], y: [18, 0, -5] }}
        transition={{ duration: 4.2, ease: 'easeInOut', times: [0, 0.5, 1] }}
      >
        <VituDevice
          screen="home"
          focus="home-profile"
          focusDelay={2.55}
          extraFocus={{ area: 'home-browse', delay: 0.8, duration: 1.5 }}
        />
      </motion.div>
      <motion.div
        className="journey-caption"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: [0, 1, 1, 0], y: [12, 0, 0, -6] }}
        transition={{ delay: 2.15, duration: 1.72, times: [0, 0.2, 0.78, 1] }}
      >
        Find Profile in the bottom bar.
      </motion.div>
    </motion.section>
  );
}
