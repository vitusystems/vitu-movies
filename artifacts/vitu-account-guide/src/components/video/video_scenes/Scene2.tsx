import { motion } from 'framer-motion';
import { SignInPhone } from '../AccountPhone';

export function Scene2() {
  return (
    <motion.section
      className="scene sign-in-scene"
      initial={{ opacity: 1, clipPath: 'inset(38% 14% 38% 14% round 10vmin)' }}
      animate={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0% round 0vmin)' }}
      exit={{ opacity: 0, scale: 1.045, transition: { duration: 0.34 } }}
      transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.p
        className="signin-eyebrow"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.28, duration: 0.38 }}
      >
        01 / OPEN SIGN IN
      </motion.p>
      <motion.div
        className="signin-phone-slot signin-phone-primary"
        initial={{ scale: 1.025, y: 10 }}
        animate={{ scale: [1.025, 1, 1.018], y: [10, 0, -5] }}
        transition={{ duration: 4.25, ease: 'easeInOut', times: [0, 0.5, 1] }}
      >
        <SignInPhone focus="welcome" frameDelay={0.08} appearImmediately />
      </motion.div>
      <motion.div
        className="signin-focus-caption"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: [0, 1, 1, 0], y: [12, 0, 0, -6] }}
        transition={{ delay: 2.6, duration: 1.48, times: [0, 0.22, 0.78, 1] }}
      >
        The welcome-back screen
      </motion.div>
      <motion.div
        className="signin-lens-glint"
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: [0, 1, 0.2], opacity: [0, 0.72, 0] }}
        transition={{ delay: 3.55, duration: 0.72, ease: 'easeInOut' }}
      />
    </motion.section>
  );
}
