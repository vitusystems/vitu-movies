import { useState } from 'react';
import { motion } from 'framer-motion';
import { VituDevice } from '../AccountPhone';

export function Scene6() {
  return (
    <motion.section
      className="scene app-journey-scene"
      initial={{ opacity: 1, clipPath: 'circle(18% at 50% 56%)' }}
      animate={{ opacity: 1, clipPath: 'circle(120% at 50% 56%)' }}
      exit={{ opacity: 1 }}
      transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.p
        className="journey-caption-kicker"
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ delay: 0.32, duration: 0.4 }}
      >
        05 / PROFILE
      </motion.p>
      <motion.div
        className="journey-phone-slot journey-phone-profile"
        initial={{ scale: 0.99, y: 20 }}
        animate={{ scale: [0.99, 1, 1.008], y: [20, 0, -4] }}
        transition={{ duration: 3.77, ease: 'easeInOut', times: [0, 0.36, 1] }}
      >
        <VituDevice screen="profile" focus="profile-library" focusDelay={1.15} />
      </motion.div>
      <motion.div
        className="journey-caption"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: [0, 1, 1, 0], y: [10, 0, 0, -5] }}
        transition={{ delay: 2.1, duration: 1.35, times: [0, 0.18, 0.8, 1] }}
      >
        Your profile, subscription, and library.
      </motion.div>
    </motion.section>
  );
}
