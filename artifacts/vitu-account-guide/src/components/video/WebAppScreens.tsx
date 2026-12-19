import {
  Award,
  Camera,
  ChevronRight,
  Film,
  House,
  Languages,
  Search,
  UserRound,
} from 'lucide-react';
import { motion } from 'framer-motion';

export type WebScreen = 'home' | 'sign-in' | 'home-menu' | 'profile';
export type WebFocus =
  | 'home-sign-in'
  | 'sign-in-google'
  | 'sign-in-email'
  | 'sign-in-continue'
  | 'menu-profile'
  | 'profile-account'
  | 'profile-subscription';

const FOCUS_AREAS: Record<WebFocus, { top: string; right?: string; bottom?: string; left?: string; width: string; height: string }> = {
  'home-sign-in': { top: '1.15%', left: '63.6%', width: '13.1%', height: '4.6%' },
  'sign-in-google': { top: '38.9%', left: '13.9%', width: '72.3%', height: '5.5%' },
  'sign-in-email': { top: '50.8%', left: '13.9%', width: '72.3%', height: '7.7%' },
  'sign-in-continue': { top: '60.6%', left: '13.9%', width: '72.3%', height: '5.3%' },
  'menu-profile': { top: '7.1%', left: '50.2%', width: '44%', height: '2.7%' },
  'profile-account': { top: '16.8%', left: '5.1%', width: '89.8%', height: '31.5%' },
  'profile-subscription': { top: '62.4%', left: '5.1%', width: '89.8%', height: '10.8%' },
};

function FocusFrame({ area, delay = 0, duration = 1.4 }: { area: WebFocus; delay?: number; duration?: number }) {
  return (
    <motion.div
      className="web-focus-frame"
      style={FOCUS_AREAS[area]}
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: [0, 1, 0.72, 1], scale: [0.985, 1, 1, 1] }}
      transition={{ delay, duration, times: [0, 0.18, 0.68, 1], ease: 'easeInOut' }}
      aria-hidden="true"
    />
  );
}

function GoogleMark() {
  return (
    <svg className="web-google-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.75 3.27-8.1Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.47-.98 7.3-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.73 1.06-2.87 0-5.3-1.93-6.17-4.53H2.14v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.83 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.14a11 11 0 0 0 0 9.9l3.69-2.84Z" />
      <path fill="#EA4335" d="M12 4.36c1.62 0 3.07.56 4.21 1.66l3.16-3.16C17.46 1.09 14.97 0 12 0a11 11 0 0 0-9.86 7.05l3.69 2.84C6.7 7.29 9.13 4.36 12 4.36Z" />
    </svg>
  );
}

function Brand() {
  return <span className="web-brand">VITU</span>;
}

function SiteMenu() {
  return (
    <div className="web-account-menu">
      <div className="web-menu-item web-menu-item-active">My Profile</div>
      <div className="web-menu-item">Subscription Plans</div>
      <div className="web-menu-divider" />
      <div className="web-menu-item web-menu-signout">Sign Out</div>
    </div>
  );
}

function SiteHeader({ signedIn = false, menuOpen = false }: { signedIn?: boolean; menuOpen?: boolean }) {
  return (
    <header className="web-site-header">
      <Brand />
      {signedIn || menuOpen ? (
        <div className="web-account-trigger" aria-label="Account menu">
          <UserRound aria-hidden="true" />
        </div>
      ) : (
        <div className="web-header-actions">
          <span className="web-signin-link">Sign In</span>
          <span className="web-get-started">Get Started</span>
        </div>
      )}
      {menuOpen && <SiteMenu />}
    </header>
  );
}

const WEB_TABS = [
  { label: 'Home', Icon: House },
  { label: 'Plans', Icon: Award },
  { label: 'Translated', Icon: Languages },
  { label: 'Clear copies', Icon: Film },
  { label: 'Profile', Icon: UserRound },
];

function SiteBottomNav({ active }: { active: 'Home' | 'Profile' }) {
  return (
    <nav className="web-bottom-nav" aria-label="Website navigation">
      {WEB_TABS.map(({ label, Icon }) => (
        <div className={`web-bottom-tab ${active === label ? 'web-bottom-tab-active' : ''}`} key={label}>
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </div>
      ))}
    </nav>
  );
}

function HomeScreen({ menuOpen = false }: { menuOpen?: boolean }) {
  return (
    <div className="web-page web-home-page">
      <SiteHeader signedIn={menuOpen} menuOpen={menuOpen} />
      <section className="web-home-hero" aria-label="Featured movies">
        <p>No featured movies available</p>
      </section>
      <section className="web-browse-section">
        <h1>Browse Library</h1>
        <div className="web-search-box">
          <Search aria-hidden="true" />
          <span>Search by title, actor, year...</span>
        </div>
        <div className="web-loading-row">
          <h2>Most Watched</h2>
          <div className="web-loading-cards" aria-label="Movie library loading">
            <div className="web-loading-card" />
            <div className="web-loading-card" />
            <div className="web-loading-card" />
          </div>
        </div>
      </section>
      <SiteBottomNav active="Home" />
    </div>
  );
}

function SignInScreen() {
  return (
    <div className="web-page web-sign-in-page">
      <main className="web-sign-in-card" aria-label="Vitu sign-in page">
        <Brand />
        <h1>Welcome back to Vitu</h1>
        <p className="web-sign-in-subtitle">Sign in to access premium African cinema</p>
        <div className="web-google-button">
          <GoogleMark />
          <span>Continue with Google</span>
        </div>
        <div className="web-sign-in-divider"><span>or</span></div>
        <div className="web-email-field">
          <label>Email address</label>
          <div>Enter your email address</div>
        </div>
        <div className="web-continue-button">
          <span>Continue</span>
          <ChevronRight aria-hidden="true" />
        </div>
        <p className="web-sign-up-line">Don’t have an account? <strong>Sign up</strong></p>
        <p className="web-dev-mode">Development mode</p>
      </main>
    </div>
  );
}

function ProfileCardHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="web-profile-card-heading">
      <h2>{title}</h2>
      <p>{subtitle}</p>
    </div>
  );
}

function ProfileScreen() {
  return (
    <div className="web-page web-profile-page">
      <SiteHeader signedIn />
      <main className="web-profile-content">
        <div className="web-profile-title">
          <h1>My Profile</h1>
          <p>Manage your account settings and preferences</p>
        </div>

        <section className="web-profile-card web-account-info-card">
          <ProfileCardHeading title="Account Info" subtitle="Update your name, phone and profile picture" />
          <div className="web-profile-identity">
            <div className="web-profile-avatar"><UserRound aria-hidden="true" /></div>
            <div className="web-profile-identity-copy">
              <span className="web-blank-value" />
              <span className="web-blank-value web-blank-value-short" />
              <span>Click the camera icon to change your photo</span>
            </div>
            <div className="web-camera-button"><Camera aria-hidden="true" /></div>
          </div>
          <div className="web-profile-fields">
            <div><label>First Name</label><span>First name</span></div>
            <div><label>Last Name</label><span>Last name</span></div>
            <div><label>Phone Number</label><span>+256 7XX XXX XXX</span></div>
          </div>
          <div className="web-save-button">Save Changes</div>
        </section>

        <section className="web-profile-card web-email-card">
          <ProfileCardHeading title="Email Address" subtitle="Your verified email addresses" />
          <div className="web-empty-email-row" />
        </section>

        <section className="web-profile-card web-subscription-card">
          <ProfileCardHeading title="Subscription" subtitle="Your current plan and access level" />
        </section>
      </main>
      <SiteBottomNav active="Profile" />
    </div>
  );
}

export function VituWebScreen({
  screen,
  focus,
  extraFocus,
}: {
  screen: WebScreen;
  focus?: WebFocus;
  extraFocus?: { area: WebFocus; delay?: number; duration?: number };
}) {
  const screens = {
    home: <HomeScreen />,
    'sign-in': <SignInScreen />,
    'home-menu': <HomeScreen menuOpen />,
    profile: <ProfileScreen />,
  };

  return (
    <div className="web-window">
      {screens[screen]}
      {focus && <FocusFrame area={focus} />}
      {extraFocus && <FocusFrame {...extraFocus} />}
    </div>
  );
}
