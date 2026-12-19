import { motion } from 'framer-motion';
import { SignInPhone } from '../AccountPhone';

export function Scene1() {
  return (
    <motion.section
      className="scene sign-in-scene"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.035, transition: { duration: 0.28 } }}
    >
      <motion.div
        className="signin-topline"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.h1
        className="signin-hero-title"
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 0.18, duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
      >
        SIGN IN
      </motion.h1>
      <motion.p
        className="signin-hero-kicker"
        initial={{ opacity: 0, letterSpacing: '.28em' }}
        animate={{ opacity: 1, letterSpacing: '.14em' }}
        transition={{ delay: 0.63, duration: 0.46 }}
      >
        VITU MOVIES
      </motion.p>
      <motion.div
        className="signin-phone-slot signin-phone-primary"
        initial={{ y: 55, scale: 0.965, rotateY: -5 }}
        animate={{ y: 0, scale: 1, rotateY: 0 }}
        transition={{ delay: 0.08, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      >
        <SignInPhone frameDelay={0} focus="welcome" />
      </motion.div>
      <motion.div
        className="signin-edge-light"
        initial={{ opacity: 0, x: '-110%' }}
        animate={{ opacity: [0, 0.65, 0], x: ['-110%', '0%', '110%'] }}
        transition={{ delay: 1.95, duration: 1.05, ease: 'easeInOut' }}
      />
      <motion.p
        className="signin-bottom-note"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.15, duration: 0.35 }}
      >
        Welcome back to your Vitu sign-in.
      </motion.p>
    </motion.section>
  );
}
