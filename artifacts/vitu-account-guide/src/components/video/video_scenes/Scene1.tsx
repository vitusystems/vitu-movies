import { motion } from 'framer-motion';
import { FingerTap } from '../AccountPhone';

export function Scene1() {
  return (
    <motion.section
      className="scene"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.07, transition: { duration: 0.32 } }}
    >
      <div className="vignette" />
      <motion.div
        className="display"
        style={{ position: 'absolute', top: '8%', left: '-3%', fontSize: '22vmin', fontWeight: 900, color: '#f4f0df', lineHeight: '.82' }}
        initial={{ scale: 0.62, opacity: 0, x: -80 }}
        animate={{ scale: [0.62, 1.03, 1], opacity: 1, x: 0 }}
        transition={{ duration: 0.48, ease: [0.18, 1, 0.28, 1] }}
      >VITU</motion.div>
      <motion.div
        className="display"
        style={{ position: 'absolute', top: '24%', right: '-2%', fontSize: '13vmin', fontWeight: 800, color: '#48df92', lineHeight: '.9' }}
        initial={{ scale: 0.7, opacity: 0, x: 80 }}
        animate={{ scale: [0.7, 1.04, 1], opacity: 1, x: 0 }}
        transition={{ delay: 0.42, duration: 0.48, ease: [0.18, 1, 0.28, 1] }}
      >MOVIES</motion.div>
      <motion.p
        className="display"
        style={{ position: 'absolute', zIndex: 5, top: '39%', left: '8%', maxWidth: '82%', margin: 0, fontSize: '8vmin', lineHeight: '.97', fontWeight: 700 }}
        initial={{ opacity: 0, y: 40, clipPath: 'inset(100% 0 0)' }}
        animate={{ opacity: 1, y: 0, clipPath: 'inset(0 0 0)' }}
        transition={{ delay: 0.95, duration: 0.55 }}
      >YOUR NEXT<br/><span style={{ color: '#f1c96d' }}>STORY.</span></motion.p>
      <motion.p
        className="eyebrow"
        style={{ position: 'absolute', top: '57%', left: '8%', zIndex: 6, color: '#d8dfd5' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.5 }}
      >Create your account</motion.p>
      <motion.div
        style={{ position: 'absolute', zIndex: 2, left: '18%', bottom: '-3%', width: '64%', height: '30%', border: '.9vmin solid #668273', borderRadius: '7vmin 7vmin 0 0', background: '#1b2921', boxShadow: '0 0 0 1.3vmin #101914, 0 0 5vmin #48df9230', overflow: 'hidden' }}
        initial={{ y: '90%', scale: 0.82 }}
        animate={{ y: '2%', scale: 1 }}
        transition={{ delay: 1.2, duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
      >
        <div style={{ position: 'absolute', width: '32%', height: '2vmin', borderRadius: 99, background: '#101914', top: '1vmin', left: '34%' }} />
        <div style={{ position: 'absolute', left: '9%', right: '9%', top: '25%', height: '62%', borderRadius: '2.8vmin', background: 'linear-gradient(145deg,#244c37,#123022)' }} />
        <div style={{ position: 'absolute', left: '21%', top: '42%', color: '#48df92', fontSize: '5vmin', fontFamily: 'var(--font-display)', fontWeight: 800, letterSpacing: '-.06em' }}>VITU</div>
      </motion.div>
      <motion.div
        className="tap-ring"
        style={{ top: '69%', left: '46%' }}
        initial={{ opacity: 0, scale: 0.25 }}
        animate={{ opacity: [0, 1, 0], scale: [0.25, 1.15, 1.8] }}
        transition={{ delay: 2.35, duration: 0.7 }}
      />
      <FingerTap delay={1.75} />
    </motion.section>
  );
}
