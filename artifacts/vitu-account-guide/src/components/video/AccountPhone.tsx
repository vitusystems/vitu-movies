import {
  Award,
  ChevronRight,
  DownloadCloud,
  Film,
  Globe,
  House,
  Languages,
  LockKeyhole,
  LogOut,
  Mail,
  Search,
  Signal,
  UserRound,
  Wifi,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

const appIcon = `${import.meta.env.BASE_URL}images/vitu-app-icon.webp`;
const homeHero = `${import.meta.env.BASE_URL}images/vitu-home-placeholder.webp`;

export type VituFocus =
  | 'home-browse'
  | 'home-profile'
  | 'guest-signin'
  | 'auth-identifier'
  | 'auth-password'
  | 'auth-submit'
  | 'auth-google'
  | 'profile-library';

export type VituScreen = 'splash' | 'home' | 'guest-profile' | 'sign-in' | 'profile';

const FOCUS_AREAS: Record<VituFocus, { top: string; left: string; width: string; height: string }> = {
  'home-browse': { top: '64.3%', left: '4.3%', width: '91.4%', height: '9.2%' },
  'home-profile': { top: '90.3%', left: '80.6%', width: '18%', height: '7.3%' },
  'guest-signin': { top: '53.7%', left: '20%', width: '60%', height: '6.8%' },
  'auth-identifier': { top: '24.4%', left: '5.3%', width: '89.4%', height: '7.2%' },
  'auth-password': { top: '36.8%', left: '5.3%', width: '89.4%', height: '7.2%' },
  'auth-submit': { top: '49.2%', left: '5.3%', width: '89.4%', height: '7.1%' },
  'auth-google': { top: '56.6%', left: '5.3%', width: '89.4%', height: '7.2%' },
  'profile-library': { top: '51.1%', left: '4.3%', width: '91.4%', height: '10.3%' },
};

type FocusFrameProps = {
  area: VituFocus;
  delay?: number;
  duration?: number;
};

export function FocusFrame({ area, delay = 0, duration = 1.9 }: FocusFrameProps) {
  return (
    <motion.div
      className="app-journey-focus"
      style={FOCUS_AREAS[area]}
      initial={{ opacity: 0, scale: 0.975 }}
      animate={{ opacity: [0, 1, 0.78, 1], scale: [0.975, 1, 1, 1] }}
      transition={{ delay, duration, times: [0, 0.18, 0.7, 1], ease: 'easeInOut' }}
      aria-hidden="true"
    />
  );
}

function AppStatus() {
  return (
    <div className="app-status-row" aria-hidden="true">
      <span>9:41</span>
      <span className="app-status-symbols">
        <Signal />
        <Wifi />
        <span className="app-battery" />
      </span>
    </div>
  );
}

const TAB_ITEMS = [
  { label: 'Home', Icon: House },
  { label: 'Plans', Icon: Award },
  { label: 'Translated', Icon: Languages },
  { label: 'Clear copies', Icon: Film },
  { label: 'Profile', Icon: UserRound },
];

function AppTabBar({ active }: { active: 'Home' | 'Profile' }) {
  return (
    <>
      <motion.nav
        className="app-tab-bar"
        aria-label="App tabs"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.38, duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      >
        {TAB_ITEMS.map(({ label, Icon }) => (
          <div className={`app-tab ${active === label ? 'app-tab-active' : ''}`} key={label}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </div>
        ))}
      </motion.nav>
      <div className="app-home-indicator" aria-hidden="true" />
    </>
  );
}

function SplashScreen() {
  return (
    <div className="app-ui-screen app-splash-screen">
      <img className="app-splash-mark" src={appIcon} alt="Vitu Movies application splash artwork" draggable="false" />
    </div>
  );
}

function HomeScreen() {
  return (
    <div className="app-ui-screen app-home-screen">
      <AppStatus />
      <div className="app-home-brand-row">
        <p className="app-home-brand">VITU</p>
        <div className="app-search-mark"><Search aria-hidden="true" /></div>
      </div>
      <div className="app-home-featured">
        <img src={homeHero} alt="" draggable="false" />
        <div className="app-home-gradient" />
      </div>
      <h2 className="app-browse-heading">Browse Library</h2>
      <p className="app-browse-subtitle">Stories worth staying up for</p>
      <AppTabBar active="Home" />
    </div>
  );
}

function GuestProfileScreen() {
  return (
    <div className="app-ui-screen app-guest-profile">
      <AppStatus />
      <div className="app-empty-profile-avatar"><UserRound aria-hidden="true" /></div>
      <h1 className="app-guest-heading">Welcome to Vitu</h1>
      <p className="app-guest-copy">Sign in to track your subscription and manage your account.</p>
      <div className="app-native-button app-guest-signin">Sign in</div>
      <AppTabBar active="Profile" />
    </div>
  );
}

function SignInScreen() {
  return (
    <div className="app-ui-screen app-sign-in">
      <AppStatus />
      <div className="app-auth-close"><X aria-hidden="true" /></div>
      <h1 className="app-auth-heading">Welcome back</h1>
      <p className="app-auth-subtitle">Use the same Vitu account you use on the website.</p>
      <div className="app-auth-field app-auth-field-identifier">
        <span className="app-auth-label">Email or username</span>
        <div className="app-auth-input">you@example.com or username</div>
      </div>
      <div className="app-auth-field app-auth-field-password">
        <span className="app-auth-label">Password</span>
        <div className="app-auth-input">Enter your password</div>
      </div>
      <div className="app-native-button app-auth-submit">Sign in</div>
      <div className="app-auth-google"><Globe aria-hidden="true" /><span>Continue with Google</span></div>
      <p className="app-auth-switch">New to Vitu? <strong>Create an account</strong></p>
      <p className="app-auth-terms">Your Vitu account keeps your subscription, referrals, and downloads available across devices.</p>
    </div>
  );
}

function ProfileRow({
  Icon,
  title,
  detail,
  alert = false,
}: {
  Icon: typeof LockKeyhole;
  title: string;
  detail?: string;
  alert?: boolean;
}) {
  return (
    <div className={`app-profile-row ${alert ? 'app-profile-row-alert' : ''}`}>
      <Icon aria-hidden="true" />
      <div className="app-profile-row-copy">
        <p className="app-profile-row-name">{title}</p>
        {detail && <p className="app-profile-row-detail">{detail}</p>}
      </div>
      {!alert && <ChevronRight className="app-profile-chevron" aria-hidden="true" />}
    </div>
  );
}

function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="app-profile-section">
      <h2 className="app-profile-section-title">{title.toUpperCase()}</h2>
      {children}
    </section>
  );
}

function MemberProfileScreen() {
  return (
    <div className="app-ui-screen app-member-profile">
      <AppStatus />
      <div className="app-profile-avatar">V</div>
      <h1 className="app-profile-heading">Your Vitu account</h1>
      <p className="app-profile-subline">Profile</p>
      <div className="app-profile-sections">
        <ProfileSection title="Subscription">
          <ProfileRow Icon={LockKeyhole} title="Current subscription" />
        </ProfileSection>
        <ProfileSection title="Library">
          <ProfileRow Icon={DownloadCloud} title="Downloads" detail="No movies downloaded" />
        </ProfileSection>
        <ProfileSection title="Download history">
          <ProfileRow Icon={Film} title="Download history" detail="Movies you request to download will appear here." />
        </ProfileSection>
        <ProfileSection title="Account">
          <ProfileRow Icon={Mail} title="Email" detail="Your Vitu account" />
          <ProfileRow Icon={LogOut} title="Sign out" alert />
        </ProfileSection>
      </div>
      <AppTabBar active="Profile" />
    </div>
  );
}

export function VituDevice({
  screen,
  focus,
  extraFocus,
  focusDelay = 0,
}: {
  screen: VituScreen;
  focus?: VituFocus;
  extraFocus?: FocusFrameProps;
  focusDelay?: number;
}) {
  const screens = {
    splash: <SplashScreen />,
    home: <HomeScreen />,
    'guest-profile': <GuestProfileScreen />,
    'sign-in': <SignInScreen />,
    profile: <MemberProfileScreen />,
  };

  return (
    <div className="app-device-shell">
      <div className="app-device-screen">
        {screens[screen]}
        {focus && <FocusFrame area={focus} delay={focusDelay} />}
        {extraFocus && <FocusFrame {...extraFocus} />}
        <div className="signin-camera-island" aria-hidden="true" />
      </div>
      <div className="signin-side-key signin-side-key-upper" aria-hidden="true" />
      <div className="signin-side-key signin-side-key-lower" aria-hidden="true" />
    </div>
  );
}
