import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { SignInPhone } from '../AccountPhone';

export function Scene6() {
  const [guide, setGuide] = useState('Choose Google or use your email.');
  useSceneTimer([
    { time: 2110, callback: () => setGuide('Then follow the sign-in prompt.') },
    { time: 3510, callback: () => setGuide('') },
  ]);

  return (
    <motion.section
      className="scene sign-in-scene sign-in-outro"
      initial={{ opacity: 1, clipPath: 'circle(18% at 50% 56%)' }}
      animate={{ opacity: 1, clipPath: 'circle(120% at 50% 56%)' }}
      exit={{ opacity: 1 }}
      transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
    >
      <motion.p
        className="signin-outro-title"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.38 }}
      >
        SIGN IN TO VITU
      </motion.p>
      <AnimatePresence mode="sync">
        {guide && (
          <motion.p
            key={guide}
            className="signin-outro-copy"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 0.82, y: 0 }}
            exit={{ opacity: 0, y: -5, transition: { duration: 0.2 } }}
            transition={{ duration: 0.3 }}
          >
            {guide}
          </motion.p>
        )}
      </AnimatePresence>
      <motion.div
        className="signin-phone-slot signin-phone-primary"
        initial={{ scale: 0.99, y: 12 }}
        animate={{ scale: [0.99, 1, 1.008], y: [12, 0, -4] }}
        transition={{ duration: 3.78, ease: 'easeInOut', times: [0, 0.35, 1] }}
      >
        <SignInPhone frameDelay={0.08} appearImmediately />
      </motion.div>
      <motion.div
        className="signin-bottom-rail"
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: [0, 1, 0.92], opacity: [0, 0.6, 0.36] }}
        transition={{ delay: 0.28, duration: 3.35, ease: 'easeInOut' }}
      />
    </motion.section>
  );
}
