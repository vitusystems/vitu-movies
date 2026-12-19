import { motion } from 'framer-motion';
import { SignInPhone } from '../AccountPhone';

export function Scene3() {
  return (
    <motion.section
      className="scene sign-in-scene"
      initial={{ opacity: 1, scale: 1.04 }}
      animate={{ opacity: 1, scale: [1, 1.025] }}
      exit={{ opacity: 0, scale: 1.06, transition: { duration: 0.3 } }}
      transition={{ duration: 5.3, ease: 'easeOut' }}
    >
      <motion.div
        className="signin-option-tag"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.15, duration: 0.35 }}
      >
        <span className="signin-option-index">A</span>
        <span>Continue with Google</span>
      </motion.div>
      <motion.div
        className="signin-phone-slot signin-phone-primary"
        initial={{ y: 18 }}
        animate={{ y: [18, 0, -8] }}
        transition={{ duration: 5.25, ease: 'easeInOut', times: [0, 0.3, 1] }}
      >
        <SignInPhone focus="google" frameDelay={0.05} appearImmediately />
      </motion.div>
      <motion.div
        className="signin-focus-caption"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: [0, 1, 1, 0], scale: [0.96, 1, 1, 1.015] }}
        transition={{ delay: 1.55, duration: 1.5, times: [0, 0.18, 0.82, 1] }}
      >
        Choose this option to use Google.
      </motion.div>
      <motion.div
        className="signin-screen-sweep"
        initial={{ opacity: 0, y: '38%' }}
        animate={{ opacity: [0, 0.66, 0], y: ['38%', '52%', '58%'] }}
        transition={{ delay: 4.35, duration: 0.9, ease: 'easeInOut' }}
      />
    </motion.section>
  );
}
