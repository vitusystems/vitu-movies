import { motion } from 'framer-motion';
import { VituWebScreen } from '../WebAppScreens';

export function Scene4() {
  return (
    <motion.section
      className="scene web-journey-scene"
      initial={{ opacity: 1, clipPath: 'inset(0 82% 0 0)' }}
      animate={{ opacity: 1, clipPath: 'inset(0 0 0 0)' }}
      exit={{ opacity: 0, scale: 1.055, transition: { duration: 0.32 } }}
      transition={{ clipPath: { duration: 0.52, ease: [0.16, 1, 0.3, 1] } }}
    >
      <motion.p
        className="web-scene-kicker"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.22, duration: 0.32 }}
      >
        03 / EMAIL SIGN IN
      </motion.p>
      <motion.div
        className="web-screen-world"
        initial={{ scale: 1.015 }}
        animate={{ scale: [1.015, 1.035, 1] }}
        transition={{ duration: 3.7, ease: 'easeInOut', times: [0, 0.45, 1] }}
      >
        <VituWebScreen
          screen="sign-in"
          focus="sign-in-email"
          extraFocus={{ area: 'sign-in-continue', delay: 1.3, duration: 1.35 }}
        />
      </motion.div>
      <motion.p
        className="web-scene-caption"
        initial={{ opacity: 0, y: 9 }}
        animate={{ opacity: [0, 1, 1, 0], y: [9, 0, 0, -5] }}
        transition={{ delay: 0.5, duration: 2.75, times: [0, 0.16, 0.8, 1] }}
      >
        Enter your email address, then choose <strong>Continue</strong>.
      </motion.p>
    </motion.section>
  );
}
