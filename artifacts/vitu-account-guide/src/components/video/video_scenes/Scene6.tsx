import { motion } from 'framer-motion';
import { VituWebScreen } from '../WebAppScreens';

export function Scene6() {
  return (
    <motion.section
      className="scene web-journey-scene"
      initial={{ opacity: 1, clipPath: 'circle(15% at 50% 49%)' }}
      animate={{ opacity: 1, clipPath: 'circle(120% at 50% 49%)' }}
      exit={{ opacity: 1 }}
      transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.p
        className="web-scene-kicker"
        initial={{ opacity: 0, x: -10 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.28, duration: 0.36 }}
      >
        05 / MY PROFILE
      </motion.p>
      <motion.div
        className="web-screen-world"
        initial={{ scale: 0.99, y: 17 }}
        animate={{ scale: [0.99, 1, 1.01], y: [17, 0, -3] }}
        transition={{ duration: 3.75, ease: 'easeInOut', times: [0, 0.34, 1] }}
      >
        <VituWebScreen
          screen="profile"
          focus="profile-account"
          extraFocus={{ area: 'profile-subscription', delay: 1.7, duration: 1.5 }}
        />
      </motion.div>
      <motion.p
        className="web-scene-caption web-scene-caption-small"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -5] }}
        transition={{ delay: 1.55, duration: 1.85, times: [0, 0.18, 0.82, 1] }}
      >
        My Profile: account info, email, and subscription.
      </motion.p>
    </motion.section>
  );
}
