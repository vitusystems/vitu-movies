import { motion } from 'framer-motion';
import signInReference from '@assets/vitu-signin-reference.jpg';

export type SignInFocus = 'welcome' | 'google' | 'email' | 'continue' | 'signup';

const FOCUS_AREAS: Record<SignInFocus, { top: string; left: string; width: string; height: string }> = {
  welcome: { top: '29.8%', left: '24%', width: '52%', height: '5.4%' },
  google: { top: '38.6%', left: '12.5%', width: '75%', height: '5.6%' },
  email: { top: '53.8%', left: '12.5%', width: '75%', height: '4.7%' },
  continue: { top: '61%', left: '12.2%', width: '75.6%', height: '5.1%' },
  signup: { top: '70.8%', left: '24%', width: '53%', height: '3.4%' },
};

type FocusFrameProps = {
  area: SignInFocus;
  delay?: number;
  duration?: number;
};

export function FocusFrame({ area, delay = 0, duration = 2.2 }: FocusFrameProps) {
  return (
    <motion.div
      className="signin-focus-frame"
      style={FOCUS_AREAS[area]}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: [0, 1, 0.72, 1], scale: [0.97, 1, 1, 1] }}
      transition={{ delay, duration, times: [0, 0.18, 0.68, 1], ease: 'easeInOut' }}
      aria-hidden="true"
    />
  );
}

type SignInPhoneProps = {
  focus?: SignInFocus;
  extraFocus?: FocusFrameProps;
  className?: string;
  frameDelay?: number;
  appearImmediately?: boolean;
};

export function SignInPhone({
  focus,
  extraFocus,
  className = '',
  frameDelay = 0.15,
  appearImmediately = false,
}: SignInPhoneProps) {
  return (
    <motion.div
      className={`signin-device ${className}`}
      initial={appearImmediately
        ? { opacity: 1, y: 0, scale: 1, rotateY: 0 }
        : { opacity: 0, y: 72, scale: 0.97, rotateY: -4 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotateY: 0 }}
      transition={{ delay: appearImmediately ? 0 : frameDelay, duration: appearImmediately ? 0 : 0.78, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="signin-device-screen">
        <img
          src={signInReference}
          alt="Vitu Movies sign-in screen showing Continue with Google, an email address field, Continue, and Sign up."
          draggable="false"
        />
        {focus && <FocusFrame area={focus} duration={3.5} />}
        {extraFocus && <FocusFrame {...extraFocus} />}
        <div className="signin-camera-island" aria-hidden="true" />
      </div>
      <div className="signin-side-key signin-side-key-upper" aria-hidden="true" />
      <div className="signin-side-key signin-side-key-lower" aria-hidden="true" />
    </motion.div>
  );
}
