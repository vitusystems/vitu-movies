import { motion } from 'framer-motion';
import { VituWebScreen } from '../WebAppScreens';

export function Scene1() {
  return (
    <motion.section
      className="scene web-journey-scene"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.025, transition: { duration: 0.28 } }}
    >
      <motion.p
        className="web-scene-kicker"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.12, duration: 0.34 }}
      >
        VITU / HOME
      </motion.p>
      <motion.div
        className="web-screen-world"
        initial={{ opacity: 0, scale: 0.96, y: 28 }}
        animate={{ opacity: 1, scale: [0.96, 1, 1.012], y: [28, 0, -5] }}
        transition={{ duration: 3.15, ease: [0.16, 1, 0.3, 1], times: [0, 0.66, 1] }}
      >
        <VituWebScreen screen="home" />
      </motion.div>
      <motion.p
        className="web-scene-caption"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.55, duration: 0.38 }}
      >
        Start on the Vitu Movies website.
      </motion.p>
    </motion.section>
  );
}
