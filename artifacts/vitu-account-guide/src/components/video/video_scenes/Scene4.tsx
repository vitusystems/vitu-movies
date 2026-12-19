import { motion } from 'framer-motion';
import { EnvelopeGraphic, FingerTap, SparkleMark } from '../AccountPhone';

export function Scene4() {
  return (
    <motion.section className="scene" style={{ background: '#101914' }} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.08, transition: { duration: 0.34 } }}>
      <motion.p className="eyebrow" style={{ position: 'absolute', top: '8%', left: '8%', zIndex: 8, color: '#f4f0df' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }}>03 / CREATE YOUR ACCOUNT</motion.p>
      <motion.div className="phone" style={{ top: '19%', height: '70%', transform: 'rotate(8deg)' }} initial={{ opacity: 0, rotate: -5, scale: 1.15 }} animate={{ opacity: 1, rotate: 8, scale: 1 }} transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}>
        <div className="screen">
          <div className="screen-mark"><span className="vitu-word">VITU</span><SparkleMark /></div>
          <h2>Join Vitu Movies</h2>
          <p className="screen-sub">Create your account to start watching.</p>
          <div className="field-label">Email address</div>
          <div className="field">amara@example.com</div>
          <div className="field-label">Password</div>
          <div className="field">••••••••••</div>
          <motion.div className="button-art" initial={{ scale: 1 }} animate={{ scale: [1, 0.96, 1] }} transition={{ delay: 0.5, duration: 0.42 }}>Create account</motion.div>
          <motion.div style={{ position: 'absolute', inset: 0, background: '#208758', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '9vmin', color: '#f4f0df' }} initial={{ clipPath: 'circle(0% at 50% 78%)' }} animate={{ clipPath: ['circle(0% at 50% 78%)', 'circle(150% at 50% 78%)'] }} transition={{ delay: 0.92, duration: 0.68, ease: 'easeInOut' }}>
            <div style={{ marginBottom: '2vmin' }}><EnvelopeGraphic /></div>
            <h2>Check your email</h2>
            <p className="screen-sub" style={{ color: '#e5f2e6' }}>We sent a verification code to amara@example.com</p>
          </motion.div>
        </div>
      </motion.div>
      <motion.div style={{ position: 'absolute', zIndex: 12, left: '43%', top: '65%', width: '16vmin', height: '16vmin', borderRadius: '3vmin', border: '.7vmin solid #f4f0df', background: '#208758', display: 'grid', placeItems: 'center', color: '#f4f0df' }} initial={{ opacity: 0, y: 30, scale: 0.3, rotate: -25 }} animate={{ opacity: [0, 1, 1, 0], y: [30, 0, -65, -130], scale: [0.3, 1, 1.1, 0.8], rotate: [-25, 0, 0, 20] }} transition={{ delay: 1.25, duration: 2.35 }}><EnvelopeGraphic size="10vmin" /></motion.div>
      <motion.p className="mini-note" style={{ bottom: '8%', maxWidth: '72%' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.0 }}>A verification code is on its way.</motion.p>
      <FingerTap delay={0.18} />
      <motion.div style={{ position: 'absolute', width: '86vmin', height: '86vmin', border: '.5vmin solid #48df92', borderRadius: '50%', left: '7%', top: '40%', zIndex: 0 }} initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: [0.2, 1.6], opacity: [0.65, 0] }} transition={{ delay: 0.72, duration: 1.25 }} />
    </motion.section>
  );
}
