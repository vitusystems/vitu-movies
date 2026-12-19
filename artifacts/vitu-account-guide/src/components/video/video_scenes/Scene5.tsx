import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { VituWebScreen } from '../WebAppScreens';

export function Scene5() {
  const [caption, setCaption] = useState('After sign-in, Vitu returns to Home.');
  useSceneTimer([
    { time: 1280, callback: () => setCaption('Open the account menu.') },
    { time: 2510, callback: () => setCaption('Choose My Profile.') },
  ]);

  return (
    <motion.section
      className="scene web-journey-scene"
      initial={{ opacity: 1, scale: 1.025, rotateZ: -0.18 }}
      animate={{ opacity: 1, scale: [1.025, 1, 0.998], rotateZ: [-0.18, 0, 0.12] }}
      exit={{ opacity: 0, clipPath: 'inset(0 0 100% 0)', transition: { duration: 0.32 } }}
      transition={{ duration: 3.72, ease: 'easeInOut' }}
    >
      <motion.p
        className="web-scene-kicker"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12, duration: 0.32 }}
      >
        04 / POST-SIGN-IN ROUTE
      </motion.p>
      <motion.div
        className="web-screen-world"
        initial={{ clipPath: 'inset(0 0 82% 0)' }}
        animate={{ clipPath: ['inset(0 0 82% 0)', 'inset(0 0 0 0)'] }}
        transition={{ duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
      >
        <VituWebScreen screen="home-menu" focus="menu-profile" />
      </motion.div>
      <motion.p
        className="web-scene-caption"
        key={caption}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -5] }}
        transition={{ duration: 1.05, times: [0, 0.18, 0.82, 1] }}
      >
        {caption}
      </motion.p>
    </motion.section>
  );
}
