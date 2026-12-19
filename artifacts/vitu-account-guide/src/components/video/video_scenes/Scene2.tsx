import { motion } from 'framer-motion';
import { VituWebScreen } from '../WebAppScreens';

export function Scene2() {
  return (
    <motion.section
      className="scene web-journey-scene"
      initial={{ opacity: 1, clipPath: 'inset(0 0 0 82%)' }}
      animate={{ opacity: 1, clipPath: 'inset(0 0 0 0%)' }}
      exit={{ opacity: 0, scale: 1.035, transition: { duration: 0.3 } }}
      transition={{ duration: 0.58, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.p
        className="web-scene-kicker"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.15, duration: 0.3 }}
      >
        01 / OPEN SIGN IN
      </motion.p>
      <motion.div
        className="web-screen-world"
        initial={{ scale: 1.035, y: 12 }}
        animate={{ scale: [1.035, 1, 1.018], y: [12, 0, -3] }}
        transition={{ duration: 4.1, ease: 'easeInOut', times: [0, 0.5, 1] }}
      >
        <VituWebScreen screen="home" focus="home-sign-in" />
      </motion.div>
      <motion.p
        className="web-scene-caption"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: [0, 1, 1, 0], y: [10, 0, 0, -5] }}
        transition={{ delay: 0.38, duration: 3.1, times: [0, 0.16, 0.82, 1] }}
      >
        Choose <strong>Sign In</strong> in the website header.
      </motion.p>
    </motion.section>
  );
}
