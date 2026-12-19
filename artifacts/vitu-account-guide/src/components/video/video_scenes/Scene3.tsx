import { motion } from 'framer-motion';
import { VituWebScreen } from '../WebAppScreens';

export function Scene3() {
  return (
    <motion.section
      className="scene web-journey-scene"
      initial={{ opacity: 1, clipPath: 'inset(0 46% 0 46%)' }}
      animate={{ opacity: 1, clipPath: 'inset(0 0 0 0)' }}
      exit={{ opacity: 0, y: -14, scale: 1.025, transition: { duration: 0.3 } }}
      transition={{ clipPath: { duration: 0.62, ease: [0.16, 1, 0.3, 1] } }}
    >
      <motion.p
        className="web-scene-kicker"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.3, duration: 0.34 }}
      >
        02 / SIGN IN TO VITU
      </motion.p>
      <motion.div
        className="web-screen-world"
        initial={{ scale: 0.985, y: 16 }}
        animate={{ scale: [0.985, 1, 1.01], y: [16, 0, -3] }}
        transition={{ duration: 5.1, ease: 'easeInOut', times: [0, 0.34, 1] }}
      >
        <VituWebScreen
          screen="sign-in"
          focus="sign-in-google"
          extraFocus={{ area: 'sign-in-email', delay: 1.9, duration: 1.5 }}
        />
      </motion.div>
      <motion.p
        className="web-scene-caption"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -5] }}
        transition={{ delay: 1.05, duration: 2.7, times: [0, 0.18, 0.82, 1] }}
      >
        Choose Google or enter your email address.
      </motion.p>
    </motion.section>
  );
}
