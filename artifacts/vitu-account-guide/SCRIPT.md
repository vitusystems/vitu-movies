# Vitu Movies — App launch to profile

## Director's treatment
- **Promise:** Let a new viewer recognize the real Vitu app, move from its actual launch splash through Home and the guest Profile entry, sign in with an existing Vitu account, and arrive at the Profile page.
- **Identity:** Match the mobile app's own forest background `#0b1410`, panel `#111d17`, Vitu green `#22c35d`, muted green `#7e9a88`, and native Inter UI type. Outfit/DM Sans label only the film, never the reconstructed screens.
- **Hero:** One realistic 393:839 handset carries the entire journey. The exact Expo splash icon and in-app placeholder artwork come from the mobile app's own assets.
- **Motion:** A logo-to-device aperture, matched screen-space camera moves, and one precise focus frame migrating from Home's Profile tab to its sign-in action and finally the account destination.
- **Arc:** Launch → browse → open the guest Profile tab → reveal the real sign-in methods → show where a successful sign-in leads.
- **Payoff:** The actual profile features appear inside the same handset. Personal account data is left generic; no credentials, account identity, movie title, or successful auth response is fabricated.
- **Format:** 9:16 vertical; one front-facing graphite handset with a 393:839 screen ratio at approximately 75% of frame height. No hand, touch gesture, browser sign-in page, or invented app feature.

## Product source and interface inventory
- **Launch:** `artifacts/mobile/app.json` names `assets/images/icon.png` as the Expo icon and splash image, with `resizeMode: "contain"` and background `#0b1410`. `public/images/vitu-app-icon.webp` is a compressed, artwork-preserving copy for the film.
- **Home:** Faithfully use the app's real `VITU` wordmark, search affordance, featured-image area, “Browse Library”, “Stories worth staying up for”, and bottom tabs “Home”, “Plans”, “Translated”, “Clear copies”, “Profile”.
- **Featured image:** `artifacts/mobile/assets/images/hero-placeholder.png`, the app's existing image fallback; its compressed film copy is `public/images/vitu-home-placeholder.webp`. No movie name, genre, year, view count, or plan price is invented.
- **Guest Profile:** The actual unauthenticated state says “Welcome to Vitu”, “Sign in to track your subscription and manage your account.”, and “Sign in”.
- **Sign in:** The app's native `/sign-in` route shows “Welcome back”, “Use the same Vitu account you use on the website.”, “Email or username”, placeholder “you@example.com or username”, “Password”, placeholder “Enter your password”, “Sign in”, “Continue with Google”, “New to Vitu? Create an account”, and the cross-device account note.
- **Destination:** A successful Clerk/Google or password sign-in routes to `/(tabs)/profile` (`finish()` in the app source). The real page includes “Subscription”, “Library”, “Downloads”, “Download history”, “Account”, and “Sign out”. Profile name, email, subscription, and history are account-dependent, so the film uses a non-personal Vitu avatar/header and no fabricated values.
- **Method:** The native app screens are a source-driven composition in the handset, using the exact source strings and app colors/layout. They are not the unrelated website sign-in screenshot. Green outlines point to real controls; they are not simulated presses or extra controls. Dynamic Home/Profile data is intentionally not requested from an API. Download rows use the app's own literal empty-state text, not invented titles or records.

## Shot timeline

| Time | Viewer focus | Composition / motion | Handoff |
|---|---|---|---|
| 0.000–3.333 | Expo launch splash | Actual square Vitu Movies app icon resolves inside a true handset | Square icon opens into the full Home screen |
| 3.333–7.778 | Home and five real tabs | Featured-image area leads down to Browse Library; outline lands on Profile tab | Profile tab's icon persists as its screen expands |
| 7.778–13.333 | Guest Profile | Real welcome copy and Sign in action fill the device; outline tracks to CTA | CTA frame becomes the top edge of the sign-in modal |
| 13.333–17.222 | Native sign-in screen | Welcome, account guidance, username/email and password fields appear | Focus moves from account identifier to password |
| 17.222–21.111 | Choose a real sign-in method | Focus reaches actual Sign in CTA, then the existing Google alternative | CTA line becomes a full-screen aperture |
| 21.111–25.000 | Profile destination | Actual account sections settle in the same handset | Profile avatar closes back into the app-icon circle |

### Shot 01 / 0.000–3.333s / 3.333s — “THE APP OPENS.”
**Purpose:** Establish Vitu as the app itself from the first frame; this is a launch-to-profile walkthrough, not a sign-in-only promo.
**Exact content:** The entire screen displays the exact Vitu Movies app icon artwork from `artifacts/mobile/assets/images/icon.png` against the configured `#0b1410` Expo splash background. Do not add a second tagline or replace the artwork.
**Composition:** Near-black forest stage; single front-facing graphite handset centered at 12% from the top, 76% frame height, 0.46:1 outside aspect. Inside it, the square icon is centered at contain scale just as the Expo splash uses `resizeMode: "contain"`.
**Artistic idea:** A square emerald light aperture grows from the icon's existing play-mark, then reveals the real Home interface behind the artwork.
**Timed choreography:** 0.00–0.30s the app-icon square snaps on as the device silhouette resolves from a narrow graphite rail. 0.30–1.55s the logo artwork holds; the camera makes a restrained 1.04x move toward the Vitu mark. 1.55–2.38s the device settles into its centered splash framing with the thin outer rail fixed. 2.38–3.08s a small centered rectangular aperture opens from the play-mark into the same device's Home screen; the icon recedes behind the screen, never morphing into a different mark. 3.08–3.333s Home's VITU wordmark becomes the visual anchor for the cut.
**Transition contract:** Keep one device position, screen aspect, and graphite rail. Combine the logo aperture with a 6% camera settle; carry the icon's green highlight into the Home Profile-tab outline.
**Assets/technique:** Compressed artwork-preserving WebP sourced from the Expo icon at `artifacts/mobile/assets/images/icon.png`; native splash background from `app.json`; CSS handset only.
**Sound intent:** Preserve the existing 108 BPM instrumental; keep the 3.333s cut and original 25s runtime.

### Shot 02 / 3.333–7.778s / 4.445s — “HOME.”
**Purpose:** Show what the user sees after launch and point out the real route to Profile.
**Exact content:** App UI: “VITU”; search icon; featured-image area using the app's own `hero-placeholder.png`; “Browse Library”; “Stories worth staying up for”; tabs “Home”, “Plans”, “Translated”, “Clear copies”, “Profile”. No movie metadata or API-driven title is added.
**Composition:** Same handset, fully readable screen. A tall photographic featured panel occupies the top half; the real Home heading and subtitle sit below; the five-item app tab bar anchors the bottom. Only the external editorial label “HOME” appears in the open top margin.
**Artistic idea:** The green rule that ended the splash straightens into Home's selected tab indicator, guiding the eye across the real navigation rather than showing a touch.
**Timed choreography:** 0.00–0.48s the centered rectangular reveal completes; the VITU/search header and hero photo resolve as one Home page. 0.48–0.80s the Home view breathes, revealing the featured image and library copy. 0.80–1.45s a fine green frame identifies the real “Browse Library” heading and its exact subtitle. 1.45–2.45s that frame releases as the Home tab bar rises into view. 2.45–3.18s a new outline draws around the actual rightmost “Profile” item. 3.18–4.00s the selected Profile tab holds in view while the device continues its quiet camera drift. 4.00–4.445s a vertical screen aperture begins revealing the guest Profile screen beneath; the bottom navigation remains at the same physical screen position.
**Transition contract:** Keep the selected Profile tab fixed in screen-space while the guest page opens vertically behind it; combine that matched tab position with a restrained device lift. No cursor, hand, ripple, or tap animation.
**Assets/technique:** App logo and hero fallback packaged under `public/images/`; app-derived layout and exact copy; phone-screen content contained by the realistic handset.
**Sound intent:** Continue the existing bed; retain the 7.778s cut.

### Shot 03 / 7.778–13.333s / 5.555s — “YOUR PROFILE.”
**Purpose:** Explain that the app's Profile tab first presents a guest with a direct Sign in route.
**Exact content:** Real guest screen: user icon, “Welcome to Vitu”, “Sign in to track your subscription and manage your account.”, green “Sign in” CTA, and active “Profile” tab. External caption: “Open Profile, then choose Sign in.”
**Composition:** Camera settles nearly front-on. The actual empty-profile layout and bottom tab bar remain visible within the screen; the selected Profile tab is at the lower-right. No invented subscription values appear.
**Artistic idea:** The home-to-profile move lands as a single scrolling panel, then the emerald CTA outline pulls the shot vertically toward the modal destination.
**Timed choreography:** 0.00–0.45s the profile panel resolves from the Home tab's upper edge. 0.45–1.35s the user icon and “Welcome to Vitu” resolve in order; the camera eases from the icon to the real explanatory sentence. 1.35–2.35s the “Sign in” button receives one screen-registered outline. 2.35–3.45s external instruction “Open Profile, then choose Sign in.” appears while the five-item tab row remains legible. 3.45–4.65s the button outline widens to become the opening edge of the native sign-in screen. 4.65–5.30s the screen beneath is visibly the app's “Welcome back” route; keep the outgoing Profile frame alive at the edge for the cut.
**Transition contract:** Match the existing Sign in button bounds to the opening form's safe-area edge; combine the screen-space button frame with a short upward modal reveal.
**Assets/technique:** Layout and strings from `app/(tabs)/profile.tsx`; familiar app tab bar; no fabricated logged-in identity.
**Sound intent:** Existing instrumental only; retain the 13.333s beat/cut.

### Shot 04 / 13.333–17.222s / 3.889s — “USE YOUR VITU ACCOUNT.”
**Purpose:** Show the actual native screen a viewer gets after selecting Sign in.
**Exact content:** “Welcome back”; “Use the same Vitu account you use on the website.”; field labels/placeholders “Email or username” / “you@example.com or username” and “Password” / “Enter your password”; primary “Sign in” and alternate “Continue with Google”; “New to Vitu? Create an account”.
**Composition:** The native-style sign-in view fills the same phone, with close icon at top-right, safe-area spacing, two bordered dark fields, green primary CTA, outlined Google option, and footer copy. Editorial caption: “Enter the email or username on your Vitu account.”
**Artistic idea:** One hairline focus box travels between the two genuine account fields; content is never typed or prefilled.
**Timed choreography:** 0.00–0.35s the guest CTA frame becomes the modal's leading edge. 0.35–0.90s “Welcome back” and its exact app subtitle settle. 0.90–1.75s the “Email or username” field receives the focus frame. 1.75–2.55s the frame descends to the “Password” field as the caption clarifies that both belong to the existing Vitu account. 2.55–3.25s the camera widens to bring the “Sign in” and Google buttons into a single useful view. 3.25–3.889s the primary button border becomes the lead stroke for Shot 05.
**Transition contract:** The two field outlines join into one vertical rail; camera pulls back to reveal both existing sign-in methods. No keyboard, typed credentials, or touch gesture.
**Assets/technique:** Native `/sign-in` source strings and route structure from `artifacts/mobile/app/sign-in.tsx`; mobile color tokens from `constants/colors.ts`; app UI type faithfully uses Inter.
**Sound intent:** Existing music continues; retain the 17.222s cut.

### Shot 05 / 17.222–21.111s / 3.889s — “SIGN IN.”
**Purpose:** Give the clear final action, preserve Google as a real alternate, and set up the correct post-auth destination.
**Exact content:** The native screen keeps “Sign in” and “Continue with Google” verbatim. External step one: “Use your Vitu account details.” Step two: “Or continue with Google.” Final caption: “After a successful sign-in, your Profile opens.” No credentials, spinner result, or authentication outcome is shown.
**Composition:** A 1.08x close framing keeps the actual primary and Google buttons inside the handset screen, with device edges visible; no UI is reconstructed outside the screen.
**Artistic idea:** The fine focus line makes a decisive two-stop route: first the app's existing Sign in button, then its real Google option. The screen's green CTA becomes a full-device iris.
**Timed choreography:** 0.00–0.45s the incoming field rail resolves around “Sign in”. 0.45–1.18s the primary CTA holds under the line; “Use your Vitu account details.” appears in the exterior caption field. 1.18–2.05s the guide shifts to the real “Continue with Google” button; the caption changes to “Or continue with Google.” 2.05–2.85s the complete screen is legible again, with both real methods and the sign-up link still visible. 2.85–3.45s “After a successful sign-in, your Profile opens.” appears; this is an instruction, not a fabricated success result. 3.45–3.889s the CTA outline opens into the next screen.
**Transition contract:** Combine a widening CTA aperture with the dissolve of the sign-in sheet; only the actual Profile destination appears inside it.
**Assets/technique:** App source screen composition, actual button copy, no typed sample account and no fake busy state.
**Sound intent:** Preserve the track and 21.111s cut.

### Shot 06 / 21.111–25.000s / 3.889s — “PROFILE.”
**Purpose:** Finish at the user's real in-app destination so the full journey is explicit.
**Exact content:** “Profile” tab selected; non-personal “Your Vitu account” header; actual sections “Subscription”, “Library”, “Downloads”, “Download history”, “Account”, and “Sign out”. Display no invented person's name, email, plan, or movie records. The download rows use the app's own literal empty-state strings. External label: “Your profile, subscription, and library.”
**Composition:** Same straight-on handset and native app palette. The user avatar uses a neutral Vitu mark; the scrollable profile stack clearly shows the page title/head, Subscription, Downloads and Account sections. Native five-tab navigation remains fixed at the bottom with “Profile” selected.
**Artistic idea:** A square green aperture from Shot 05 opens to the whole page; the original app avatar and active Profile tab are the two quiet endpoints. The page holds long enough to recognize the destination.
**Timed choreography:** 0.00–0.48s the Profile page opens from the sign-in CTA aperture; the same phone rails remain fixed. 0.48–1.15s the neutral account header and green avatar resolve, without personal data. 1.15–2.20s the camera drifts down the “Subscription” then “Library / Downloads” hierarchy. 2.20–2.90s “Download history” and “Account” section labels land in the visible scroll crop. 2.90–3.45s exterior caption “Your profile, subscription, and library.” holds while the active Profile tab remains visible. 3.45–3.889s the Profile screen holds cleanly; the next autoplay loop returns to the real splash icon.
**Transition contract:** Keep the same device position and app colors through the final hold. At the loop boundary the authenticated Profile screen dissolves back to the actual app launch icon; no false account-success animation.
**Assets/technique:** Profile copy/order from `artifacts/mobile/app/(tabs)/profile.tsx`; tab names/order from `(tabs)/_layout.tsx`; app colors and logo asset from the Expo configuration.
**Sound intent:** Existing 108 BPM bed and 25-second loop preserved; the last frame returns to the real launch icon.

## Audio spec
- Runtime: 25 s; canonical durations remain 3333, 4445, 5555, 3889, 3889, 3889 ms.
- Music: Preserve `public/audio/bg_music.mp3`; existing cuts at 3.333, 7.778, 13.333, 17.222, and 21.111s stay locked. Do not regenerate or replace the bed.
- Voiceover / SFX: Not requested; omitted.
- Playback file: `public/audio/bg_music.mp3`.
