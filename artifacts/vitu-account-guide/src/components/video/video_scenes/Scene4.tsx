import { motion } from 'framer-motion';
import { SignInPhone } from '../AccountPhone';

export function Scene4() {
  return (
    <motion.section
      className="scene sign-in-scene"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, clipPath: 'inset(0 0 0 100%)', transition: { duration: 0.33 } }}
    >
      <motion.div
        className="signin-option-tag signin-option-tag-compact"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.34 }}
      >
        <span className="signin-option-index">B</span>
        <span>Use your email</span>
      </motion.div>
      <motion.div
        className="signin-phone-slot signin-phone-macro"
        initial={{ scale: 1.02, rotateZ: 1.4, y: 12 }}
        animate={{ scale: [1.02, 1, 1.015], rotateZ: [1.4, 0, -0.4], y: [12, 0, -6] }}
        transition={{ duration: 3.7, ease: 'easeInOut', times: [0, 0.42, 1] }}
      >
        <SignInPhone focus="email" frameDelay={0.05} appearImmediately />
      </motion.div>
      <motion.div
        className="signin-focus-caption signin-focus-caption-top"
        initial={{ opacity: 0, y: 9 }}
        animate={{ opacity: [0, 1, 1, 0], y: [9, 0, 0, -5] }}
        transition={{ delay: 1.35, duration: 1.35, times: [0, 0.2, 0.8, 1] }}
      >
        Enter your email address
      </motion.div>
      <motion.div
        className="signin-lens-glint signin-lens-glint-fast"
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: [0, 1, 0.12], opacity: [0, 0.72, 0] }}
        transition={{ delay: 2.85, duration: 0.76 }}
      />
    </motion.section>
  );
}
