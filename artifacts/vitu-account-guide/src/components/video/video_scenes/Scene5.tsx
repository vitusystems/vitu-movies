import { motion } from 'framer-motion';
import { SignInPhone } from '../AccountPhone';

export function Scene5() {
  return (
    <motion.section
      className="scene sign-in-scene"
      initial={{ opacity: 1, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.055, transition: { duration: 0.32 } }}
    >
      <motion.h2
        className="signin-step-title"
        initial={{ opacity: 0, y: 14, clipPath: 'inset(100% 0 0)' }}
        animate={{ opacity: 1, y: 0, clipPath: 'inset(0% 0 0)' }}
        transition={{ delay: 0.16, duration: 0.48 }}
      >
        SELECT CONTINUE
      </motion.h2>
      <motion.div
        className="signin-phone-slot signin-phone-compact"
        initial={{ scale: 1.015, y: 5 }}
        animate={{ scale: [1.015, 1, 1.01], y: [5, 0, -4] }}
        transition={{ duration: 3.65, ease: 'easeInOut', times: [0, 0.5, 1] }}
      >
        <SignInPhone
          focus="continue"
          frameDelay={0.05}
          appearImmediately
          extraFocus={{ area: 'signup', delay: 1.35, duration: 1.55 }}
        />
      </motion.div>
      <motion.p
        className="signin-signup-note"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -5] }}
        transition={{ delay: 1.78, duration: 1.65, times: [0, 0.2, 0.78, 1] }}
      >
        New to Vitu? Sign up is on this screen.
      </motion.p>
      <motion.div
        className="signin-end-stroke"
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: [0, 1, 0.4], opacity: [0, 0.75, 0] }}
        transition={{ delay: 3.15, duration: 0.62, ease: 'easeInOut' }}
      />
    </motion.section>
  );
}
