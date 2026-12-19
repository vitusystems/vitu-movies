import { motion } from 'framer-motion';
import { VituDevice } from '../AccountPhone';

export function Scene3() {
  return (
    <motion.section
      className="scene app-journey-scene"
      initial={{ opacity: 1, scale: 1.04, clipPath: 'inset(0 0 100% 0)' }}
      animate={{ opacity: 1, scale: [1.04, 1, 1.012], clipPath: 'inset(0 0 0% 0)' }}
      exit={{ opacity: 0, y: -18, transition: { duration: 0.32 } }}
      transition={{
        default: { duration: 5.3, ease: 'easeOut' },
        clipPath: { duration: 0.62, ease: [0.16, 1, 0.3, 1] },
        scale: { duration: 5.3, ease: 'easeOut' },
      }}
    >
      <motion.div
        className="journey-caption-kicker"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.28, duration: 0.36 }}
      >
        02 / YOUR PROFILE
      </motion.div>
      <motion.div
        className="journey-phone-slot journey-phone-profile"
        initial={{ y: 28, scale: 1.02 }}
        animate={{ y: [28, 0, -6], scale: [1.02, 1, 1.01] }}
        transition={{ duration: 5.2, ease: 'easeInOut', times: [0, 0.32, 1] }}
      >
        <VituDevice screen="guest-profile" focus="guest-signin" focusDelay={0.88} />
      </motion.div>
      <motion.div
        className="journey-caption"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: [0, 1, 1, 0], y: [12, 0, 0, -7] }}
        transition={{ delay: 2.15, duration: 2.05, times: [0, 0.16, 0.8, 1] }}
      >
        Open Profile, then choose Sign in.
      </motion.div>
    </motion.section>
  );
}
