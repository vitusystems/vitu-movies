import { motion } from 'framer-motion';

type AccountPhoneProps = {
  className?: string;
  showForm?: boolean;
};

export function AccountPhone({ className = '', showForm = false }: AccountPhoneProps) {
  return (
    <motion.div
      className={`phone ${showForm ? 'form-phone' : ''} ${className}`}
      initial={{ opacity: 0, scale: 0.82, y: 70, rotate: -3 }}
      animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="screen">
        <div className="screen-mark">
          <span className="vitu-word">VITU</span>
          <SparkleMark />
        </div>
        <h2>Join Vitu Movies</h2>
        <p className="screen-sub">Create your account to start watching.</p>
        <div className="field-label">Email address</div>
        <div className="field">{showForm ? 'amara@example.com' : 'Your email address'}</div>
        {showForm && (
          <>
            <div className="field-label">Password</div>
            <div className="field">••••••••••</div>
            <div className="field-label">Confirm password</div>
            <div className="field">••••••••••</div>
          </>
        )}
        <div className="button-art">Create account</div>
      </div>
    </motion.div>
  );
}

export function FingerTap({ className = '', delay = 0 }: { className?: string; delay?: number }) {
  return (
    <motion.div
      className={`finger ${className}`}
      initial={{ opacity: 0, y: 100, scale: 0.85 }}
      animate={{ opacity: 1, y: [100, 0, -14, 0, -5], scale: [0.85, 1, 0.96, 1, 0.98] }}
      transition={{ duration: 1.1, delay, times: [0, 0.58, 0.68, 0.8, 1], ease: 'easeOut' }}
    />
  );
}

export function SparkleMark() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M12 2.5 14.5 9.5 21.5 12 14.5 14.5 12 21.5 9.5 14.5 2.5 12 9.5 9.5Z" fill="#d6aa45"/>
    </svg>
  );
}

export function EnvelopeGraphic({ size = '11vmin' }: { size?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 80 80" fill="none">
      <rect x="9" y="17" width="62" height="46" rx="5" stroke="currentColor" strokeWidth="4"/>
      <path d="m12 22 28 23 28-23" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

export function CheckMark({ size = '6vmin' }: { size?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 40 40" fill="none">
      <path d="m7 21 8.5 8.5L33 11" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}
