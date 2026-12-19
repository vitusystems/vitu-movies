import { motion } from 'framer-motion';
import { SparkleMark } from '../AccountPhone';

const digits = ['4', '8', '2', '1', '6', '3'];

export function Scene5() {
  return (
    <motion.section className="scene" style={{ background: '#18231d' }} initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.1, transition: { duration: 0.38 } }}>
      <motion.p className="eyebrow" style={{ position: 'absolute', top: '12%', left: '8%', zIndex: 5, color: '#f4f0df' }} initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>04 / VERIFY YOUR EMAIL</motion.p>
      <motion.div className="phone" style={{ top: '23%', height: '57%', width: '86%', left: '7%' }} initial={{ opacity: 0, scale: 0.8, y: 60 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
        <div className="screen" style={{ paddingTop: '12vmin' }}>
          <div className="screen-mark" style={{ marginBottom: '5vmin' }}><span className="vitu-word">VITU</span><SparkleMark /></div>
          <h2>Verify your email</h2>
          <p className="screen-sub">Enter the verification code we sent you.</p>
          <div className="field-label">Verification code</div>
          <div className="code-field">{digits.map((digit, i) => <motion.div className="code-cell" key={i} initial={{ opacity: 0.25, scale: 0.75, y: 18 }} animate={{ opacity: 1, scale: 1, y: 0, borderColor: '#208758' }} transition={{ delay: 0.32 + i * 0.24, duration: 0.32, ease: [0.18, 1, 0.28, 1] }}>{digit}</motion.div>)}</div>
          <motion.div className="button-art" initial={{ scale: 1 }} animate={{ scale: [1, 0.96, 1] }} transition={{ delay: 2.15, duration: 0.36 }}>Verify email</motion.div>
        </div>
      </motion.div>
      <motion.div style={{ position: 'absolute', zIndex: 12, right: '9%', bottom: '8%', width: '8vmin', height: '22vmin', borderRadius: '5vmin', background: 'linear-gradient(90deg,#d99468,#f1b17f 45%,#d58f65)', transform: 'rotate(-28deg)', boxShadow: '.7vmin 1.2vmin 2vmin #07100b80' }} initial={{ opacity: 0, y: 90 }} animate={{ opacity: 1, y: [90, 0, -12, 0] }} transition={{ delay: 1.9, duration: 0.65, times: [0, 0.6, 0.77, 1] }} />
      <motion.div style={{ position: 'absolute', zIndex: 13, top: '75%', left: '43%', width: '16vmin', height: '16vmin', border: '.55vmin solid #f1c96d', borderRadius: '50%' }} initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: [0, 1, 0], scale: [0.3, 1.2, 2.1] }} transition={{ delay: 2.12, duration: 0.65 }} />
      <motion.svg viewBox="0 0 180 160" style={{ position: 'absolute', width: '42vmin', height: '38vmin', right: '-7%', top: '38%', zIndex: 15, overflow: 'visible' }} initial={{ opacity: 0, scale: 0.5, rotate: -25 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1, 1.15, 4], rotate: [-25, 0, 0, 8] }} transition={{ delay: 3.13, duration: 0.78 }}>
        <circle cx="90" cy="80" r="67" fill="none" stroke="#48df92" strokeWidth="7"/>
        <path d="m51 82 26 25 54-57" fill="none" stroke="#f4f0df" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
      </motion.svg>
    </motion.section>
  );
}
