import { Link } from "wouter";
import { ArrowRight, BookOpen, CircleHelp, Clapperboard, CreditCard, Tv, UserRound } from "lucide-react";
import { Layout } from "@/components/layout";

const sections = [
  ["Create an account", "#account"],
  ["Find a movie", "#browse"],
  ["Watch movies and series", "#watch"],
  ["Plans and payments", "#plans"],
  ["Your profile", "#profile"],
  ["VJ uploads and earnings", "#vj-uploads-earnings"],
  ["Downloads and help", "#downloads-help"],
];

function GuideSection({ id, title, icon: Icon, children }: {
  id: string;
  title: string;
  icon: typeof BookOpen;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-border/70 bg-card/60 p-5 sm:p-7">
      <h2 className="flex items-center gap-3 text-xl font-semibold sm:text-2xl">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon size={20} /></span>
        {title}
      </h2>
      <div className="mt-4 space-y-3 text-sm leading-7 text-muted-foreground">{children}</div>
    </section>
  );
}

export default function AppGuidePage() {
  return (
    <Layout>
      <article className="container mx-auto max-w-5xl px-4 py-10 md:px-8 md:py-16">
        <header className="mb-10">
          <p className="text-sm font-semibold uppercase tracking-widest text-primary">Vitu Movies help</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight md:text-5xl">App usage guide</h1>
          <p className="mt-4 max-w-3xl text-lg text-muted-foreground">Learn how to browse Vitu, watch movies and series, manage your subscription, and use your profile.</p>
        </header>

        <nav aria-label="App guide sections" className="mb-8 flex flex-wrap gap-2">
          {sections.map(([label, href]) => <a key={href} href={href} className="rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground hover:border-primary/50 hover:text-primary">{label}</a>)}
        </nav>

        <div className="space-y-5">
          <GuideSection id="account" title="Create an account and sign in" icon={UserRound}>
            <p>Select <strong className="text-foreground">Get Started</strong> or <strong className="text-foreground">Sign In</strong> in the header. A Vitu account lets you watch free titles, manage your profile and subscription, like movies, and join movie discussions. You need an active subscription for premium titles.</p>
            <p>Use the profile menu to open <strong className="text-foreground">My Profile</strong> or sign out. If you use a shared device, sign out when you finish.</p>
          </GuideSection>

          <GuideSection id="browse" title="Find a movie" icon={BookOpen}>
            <p>The home page highlights featured titles and offers a searchable library. Search by title, actor, or year; clear the search field to return to the library. Choose a title card to open its details.</p>
            <p>Use <Link href="/translated" className="text-primary underline">Translated</Link> to browse movies with VJ translation, or <Link href="/clear-copies" className="text-primary underline">Clear copies</Link> for movies without VJ translation. These collections include their own search and page controls.</p>
            <p>Movie detail pages show the synopsis and available details, related titles, likes, and comments. Use the share control on a movie page to share its movie link and details.</p>
          </GuideSection>

          <GuideSection id="watch" title="Watch movies and series" icon={Clapperboard}>
            <p>Open a title and select play. Free movies are marked as free; premium titles require a subscription. If prompted, sign in to watch or open <Link href="/subscribe" className="text-primary underline">Plans</Link> to choose access.</p>
            <p>Use the player controls for playback, volume, seeking, and fullscreen. Series pages show seasons and episodes after you have access. Choose an episode from its season or use Previous Episode and Next Episode to move through the series.</p>
            <p>When signed in, Vitu saves playback position on that device for the signed-in profile, so you can resume later on the same device. Like a movie with the heart button and open Comments to read or post in the movie discussion.</p>
          </GuideSection>

          <GuideSection id="plans" title="Plans and payments" icon={CreditCard}>
            <p>Open <Link href="/subscribe" className="text-primary underline">Plans</Link> to see currently available subscription options, prices, access periods, and device limits. Every active plan, including granted plans, includes unlimited downloads.</p>
            <p>Follow the secure payment instructions and approve the mobile-money prompt if one is sent. Vitu updates your subscription after the payment provider confirms it. You can check active access and payment history from your profile. Do not share payment PINs or passwords with anyone.</p>
            <p>Access may end when its plan expires. Choose a new plan from the Plans page to continue watching premium titles.</p>
          </GuideSection>

          <GuideSection id="profile" title="Manage your profile" icon={UserRound}>
            <p>Open <strong className="text-foreground">My Profile</strong> to update your name, phone number, and profile photo. Keep your phone number current for payment confirmations and account support.</p>
            <p>Your profile also contains subscription status, payment history and receipts, download history, signed-in devices, notification preferences, and referral information when available. Use the device section to review or sign out other sessions.</p>
            <p>Turn on browser notifications if you want Vitu alerts. Your browser may ask you to grant notification permission first.</p>
          </GuideSection>

          <GuideSection id="vj-uploads-earnings" title="VJ uploads and earnings" icon={Tv}>
            <p>Vitu VJs upload movies from the <strong className="text-foreground">VJ portal</strong>. VJ accounts are created by a Vitu admin. Sign in at <a href="/vj" className="text-primary underline">VJ sign in</a>, then open Upload to submit a movie and manage its details.</p>
            <p>Manual uploads remain available. If an admin enables ID-assisted uploads for your account, you can also use a TMDB or IMDb movie ID to fill in metadata. Save your TMDB API key and a 6–12 digit PIN once; the key is encrypted on your VJ profile, used automatically for lookups, and only revealed after PIN verification. IMDb ID lookups are resolved through TMDB.</p>
            <p>VJ rewards are based on qualified watch time from eligible paid titles watched by active subscribers, not simply on the number of uploads. The current program rate and withdrawal progress appear in your dashboard; withdrawals unlock after 1,000 pooled qualified hours. See the <a href="/earn-cash-on-vitu.html" className="text-primary underline">VJ earnings and movie upload guide</a> for details.</p>
          </GuideSection>

          <GuideSection id="downloads-help" title="Downloads and getting help" icon={CircleHelp}>
            <p>Every active subscription plan, including a plan granted by an admin, includes unlimited downloads. On a movie or episode page, use the download control in the player. You can review recorded downloads from your profile. Download availability may depend on your device and connection.</p>
            <p>For an account-specific issue, open <Link href="/help" className="text-primary underline">Help</Link> while signed in and send the team a subject and description. Never include your password, payment PIN, or full card/mobile-money credentials in a support message.</p>
            <p>For developers integrating the movie catalog, use the <Link href="/developer/api" className="text-primary underline">Developer API page</Link> and its <Link href="/docs/api" className="text-primary underline">full API documentation</Link>.</p>
          </GuideSection>
        </div>

        <div className="mt-8 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-7">
          <h2 className="text-lg font-semibold">Need more help?</h2>
          <p className="mt-2 text-sm text-muted-foreground">Contact support from the help page, or read the API reference if you are building an integration.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/help" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">Contact support <ArrowRight size={15} /></Link>
            <Link href="/docs/api" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">Developer API docs <ArrowRight size={15} /></Link>
          </div>
        </div>
      </article>
    </Layout>
  );
}
