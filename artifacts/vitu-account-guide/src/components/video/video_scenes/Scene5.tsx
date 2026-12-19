import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { VituDevice } from '../AccountPhone';

export function Scene5() {
  const [caption, setCaption] = useState('Use your Vitu account details.');
  useSceneTimer([
    { time: 1450, callback: () => setCaption('Or continue with Google.') },
    { time: 2740, callback: () => setCaption('A successful sign-in opens Profile.') },
  ]);

  return (
    <motion.section
      className="scene app-journey-scene"
      initial={{ opacity: 1, scale: 1.025 }}
      animate={{ opacity: 1, scale: [1.025, 1, 0.995] }}
      exit={{ opacity: 0, scale: 1.065, transition: { duration: 0.32 } }}
      transition={{ duration: 3.76, ease: 'easeInOut' }}
    >
      <motion.h2
        className="journey-caption-kicker"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.24, duration: 0.4 }}
      >
        04 / CHOOSE HOW TO SIGN IN
      </motion.h2>
      <motion.div
        className="journey-phone-slot journey-phone-profile"
        initial={{ scale: 1.01, y: 16 }}
        animate={{ scale: [1.01, 1, 0.99], y: [16, 0, -7] }}
        transition={{ duration: 3.77, ease: 'easeInOut', times: [0, 0.45, 1] }}
      >
        <VituDevice
          screen="sign-in"
          focus="auth-submit"
          focusDelay={0.08}
          extraFocus={{ area: 'auth-google', delay: 1.45, duration: 1.25 }}
        />
      </motion.div>
      <motion.p
        className="journey-caption"
        key={caption}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: [0, 1, 1, 0], y: [10, 0, 0, -5] }}
        transition={{ duration: 1.0, times: [0, 0.2, 0.8, 1] }}
      >
        {caption}
      </motion.p>
    </motion.section>
  );
}
