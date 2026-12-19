import { motion } from 'framer-motion';
import { VituDevice } from '../AccountPhone';

export function Scene4() {
  return (
    <motion.section
      className="scene app-journey-scene"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, clipPath: 'inset(0 0 0 100%)', transition: { duration: 0.34 } }}
    >
      <motion.div
        className="journey-caption-kicker"
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.22, duration: 0.34 }}
      >
        03 / EXISTING ACCOUNT
      </motion.div>
      <motion.div
        className="journey-phone-slot journey-phone-profile"
        initial={{ scale: 0.985, y: 76, rotateZ: 0.4 }}
        animate={{ scale: [0.985, 1, 1.01], rotateZ: [0.4, 0, -0.25], y: [76, 0, -3] }}
        transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
      >
        <VituDevice
          screen="sign-in"
          focus="auth-identifier"
          focusDelay={0.8}
          extraFocus={{ area: 'auth-password', delay: 1.65, duration: 1.45 }}
        />
      </motion.div>
      <motion.div
        className="journey-caption"
        initial={{ opacity: 0, y: 9 }}
        animate={{ opacity: [0, 1, 1, 0], y: [9, 0, 0, -5] }}
        transition={{ delay: 2.0, duration: 1.35, times: [0, 0.2, 0.8, 1] }}
      >
        Use the email or username on your Vitu account.
      </motion.div>
    </motion.section>
  );
}
