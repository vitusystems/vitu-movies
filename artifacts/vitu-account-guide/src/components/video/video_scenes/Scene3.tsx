import { motion } from 'framer-motion';
import { FingerTap, SparkleMark } from '../AccountPhone';

const fields = [
  { label: 'Email address', value: 'amara@example.com', delay: 0.35 },
  { label: 'Password', value: '••••••••••', delay: 1.55 },
  { label: 'Confirm password', value: '••••••••••', delay: 2.65 },
];

export function Scene3() {
  return (
    <motion.section className="scene" style={{ background: '#18231d' }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: [1, 1.03] }} transition={{ duration: 5.3, ease: 'easeOut' }} exit={{ opacity: 0, scale: 1.1, transition: { duration: 0.35 } }}>
      <motion.p className="eyebrow" style={{ position: 'absolute', top: '7%', left: '8%', zIndex: 7, color: '#f4f0df' }} initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>02 / ADD YOUR DETAILS</motion.p>
      <motion.div className="phone phone-wide form-phone" initial={{ opacity: 0, scale: 0.92, rotate: -7, y: 45 }} animate={{ opacity: 1, scale: 1, rotate: -7, y: 0 }} transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}>
        <div className="screen">
          <div className="screen-mark"><span className="vitu-word">VITU</span><SparkleMark /></div>
          <h2>Join Vitu Movies</h2>
          <p className="screen-sub">Create your account to start watching.</p>
          {fields.map((field, i) => (
            <motion.div key={field.label} initial={{ opacity: 0.45 }} animate={{ opacity: 1 }} transition={{ delay: field.delay }}>
              <div className="field-label">{field.label}</div>
              <motion.div className="field" initial={{ borderColor: '#d5d9ca' }} animate={{ borderColor: ['#d5d9ca', '#208758', '#d5d9ca'] }} transition={{ delay: field.delay, duration: 0.8 }}>
                {field.value}
                {i === 0 && <motion.span style={{ display: 'inline-block', width: '.3vmin', height: '3vmin', marginLeft: '.4vmin', background: '#208758' }} animate={{ opacity: [1, 0, 1] }} transition={{ repeat: 3, duration: 0.7 }} />}
              </motion.div>
            </motion.div>
          ))}
          <motion.div className="button-art" initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} transition={{ delay: 3.65 }}>Create account</motion.div>
        </div>
      </motion.div>
      <motion.p className="mini-note" style={{ bottom: '8%' }} initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 3.1 }}>Use a password you can remember.</motion.p>
      <FingerTap className="" delay={3.55} />
      <motion.div className="tap-ring" style={{ top: '74%', left: '40%' }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.2, 2], opacity: [0, 1, 0] }} transition={{ delay: 3.9, duration: 0.65 }} />
    </motion.section>
  );
}
