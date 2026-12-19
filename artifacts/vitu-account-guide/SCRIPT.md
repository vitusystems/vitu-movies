# Vitu Movies — Website sign-in to My Profile

## Director's treatment
- **Promise:** Show a visitor exactly where website sign-in begins, which real methods the page offers, and how an authenticated viewer subsequently finds My Profile.
- **Identity:** Faithful Vitu website interface: forest-dark surfaces, Vitu green, Inter UI typography, and the source site's compact mobile-web navigation. Outfit marks the film's short editorial captions only.
- **Hero:** The responsive Vitu website itself, reconstructed from the supplied web screenshots and the Home, layout, sign-in, and Profile source files.
- **Motion:** A web-page reveal, source-control focus frames, and a menu-to-profile route reveal.
- **Arc:** Website Home → Sign In → choose Google or email → post-sign-in Home menu → My Profile.
- **Payoff:** The real website Profile form and subscription structure; account-specific values remain blank.
- **Format:** Preserve the existing 9:16 canvas and 25-second runtime. Show the site's portrait responsive web viewport, without handset hardware, app status chrome, splash screen, touch gesture, or cursor.

## Product fidelity and authentication boundary
- **Home reference:** `attached_assets/vitu-web-home-reference.jpg`, interpreted alongside `artifacts/vitu/src/pages/home.tsx` and `src/components/layout.tsx`. Match the responsive website's VITU / Sign In / Get Started header, Browse Library heading, search field, and fixed five-item web navigation.
- **Catalog restraint:** The screenshot includes temporary `test` movie records. Do not use, repeat, or invent movie titles, metadata, posters, counts, or account data. The homepage shows the source's actual “No featured movies available” state and unpopulated “Most Watched” loading placeholders; neither requires movie API data.
- **Sign-in reference:** `attached_assets/vitu-signin-reference.jpg` and `SignInPage` in `artifacts/vitu/src/App.tsx`. Preserve the actual web card sequence: VITU, “Welcome back to Vitu”, “Sign in to access premium African cinema”, “Continue with Google”, “or”, “Email address”, “Enter your email address”, “Continue”, “Don’t have an account? Sign up”, and “Development mode”. No email is entered and no password screen is fabricated.
- **Route:** Website sign-in defaults to `/`. Successful sign-in therefore returns to `/`; only then does the signed-in header menu expose “My Profile”. Unauthenticated visits to `/profile` redirect to `/sign-in`. Scene 05 is explicitly an **illustrative route guide**, not a recorded successful login or session. Scene 06 is the real Profile source UI structure presented without an identity or personal values.
- **Profile source:** `artifacts/vitu/src/pages/profile.tsx` and `src/components/layout.tsx`. Match “My Profile”, “Manage your account settings and preferences”, Account Info, Email Address, Subscription, and the actual blank input placeholders. Do not assert a plan, name, email, subscription status, or payment/history data.
- **Motion constraint:** Web interface elements are noninteractive film artwork. Green focus frames explain where to look; there are no buttons wired to clicks, credentials, authentication result, hand, or touch effect.

## Shot timeline

| Time | Viewer focus | Composition / motion | Handoff |
|---|---|---|---|
| 0.000–3.333 | Vitu website Home | Responsive website opens in a tall webpage viewport; actual empty hero state, Browse Library search, loading placeholders | Header's real “Sign In” label brightens and carries through |
| 3.333–7.778 | Where sign-in begins | Home holds while an outline settles over header “Sign In” | The website's sign-in panel opens through that exact header region |
| 7.778–13.333 | Available sign-in methods | Source Clerk card; focus moves from Google to the email option | Email field remains in the same on-screen position |
| 13.333–17.222 | Email route | Focus moves from “Email address” to “Continue”; no input is populated | Green CTA geometry opens to a labelled post-auth route |
| 17.222–21.111 | Home menu / My Profile | Editorial route guide and source header menu; no authentication result is shown | Actual “My Profile” menu item becomes the page reveal aperture |
| 21.111–25.000 | Website Profile | Source account form, blank identity values and subscription card | The instructional loop returns to the real website Home |

### Shot 01 / 0.000–3.333s / 3.333s — “VITU / HOME.”
**Purpose:** Start on the requested web app, not the Expo splash or the mobile application's signed-out Profile page.
**Exact content:** Website header “VITU”, “Sign In”, and “Get Started”; hero fallback “No featured movies available”; “Browse Library”; search placeholder “Search by title, actor, year...”; “Most Watched” with unlabeled loading-card silhouettes; fixed web navigation “Home”, “Plans”, “Translated”, “Clear copies”, “Profile”.
**Composition:** A responsive web viewport with the same portrait proportions as the supplied mobile-web Home reference, centered in the 9:16 cinema. The page is a flat browser content plane with fine edge/radius and no physical device rails, camera island, status bar, home indicator, or app artwork. The heading and top controls remain source-readable.
**Artistic idea:** The black-green hero's central empty state resolves into the real site header and browse/search structure, rather than filling the page with temporary catalog content.
**Timed choreography:** 0.00–0.42s a vertical slice opens onto the already-present homepage, not an empty field. 0.42–1.05s VITU and the two signed-out header actions resolve in place. 1.05–1.75s the honest featured-movies empty state clarifies the dark hero. 1.75–2.55s the lower camera drifts to “Browse Library” and its real search placeholder. 2.55–3.10s the fixed web navigation becomes legible. 3.10–3.333s the Sign In label takes the green accent for the next shot.
**Transition contract:** Keep the Vitu header at fixed screen coordinates; its Sign In label becomes the focus-frame target in Shot 02. Combine a crop settle and a source-anchored green edge.
**Assets/technique:** Recompose the supplied web Home screenshot using actual JSX/source copy; no temporary title, movie poster, site API, app asset, or screenshot with test data is used.
**Sound intent:** Preserve the existing track and 3.333-second cut.

### Shot 02 / 3.333–7.778s / 4.445s — “OPEN SIGN IN.”
**Purpose:** Direct the visitor to the actual signed-out website action.
**Exact content:** Home page remains visible. Its header still reads “VITU”, “Sign In”, “Get Started”; caption: “Choose Sign In in the website header.”
**Composition:** Same web viewport and header; a thin green focus frame sits around “Sign In” only. Both actual header actions remain visible and distinguishable.
**Artistic idea:** A responsive nav label is isolated as a route, not disguised as a mobile-app tab or a fake button press.
**Timed choreography:** 0.00–0.35s the incoming Home aligns on the exact outgoing header position. 0.35–1.0s the Sign In frame traces around the source link. 1.0–1.7s the instructional caption enters beneath the viewport. 1.7–3.4s the actual homepage remains readable while the outline gently pulses once. 3.4–4.0s the focus frame narrows into a vertical edge. 4.0–4.445s the web sign-in card appears through that same edge.
**Transition contract:** The highlighted Sign In control defines the next frame's opening geometry; combine a short horizontal split reveal with a restrained 2% camera settle.
**Assets/technique:** Header labels/order from `artifacts/vitu/src/components/layout.tsx`; no interaction is simulated.
**Sound intent:** Preserve the bed and 7.778-second cut.

### Shot 03 / 7.778–13.333s / 5.555s — “SIGN IN TO VITU.”
**Purpose:** Show the actual website SignIn card and both available routes, rather than the app's separate two-field login screen.
**Exact content:** “VITU”; “Welcome back to Vitu”; “Sign in to access premium African cinema”; “Continue with Google”; divider “or”; label “Email address”; placeholder “Enter your email address”; “Continue”; “Don’t have an account? Sign up”; “Development mode”.
**Composition:** Match `attached_assets/vitu-signin-reference.jpg`: standalone centered rounded card on the site's deep forest background, no shared Home header or mobile bottom navigation. No email is typed.
**Artistic idea:** First isolate Google's official multicolor mark and button, then let one horizontal focus box travel downward to the actual email field and separator.
**Timed choreography:** 0.00–0.62s the panel opens through the outgoing header focus. 0.62–1.35s the real VITU lockup and “Welcome back to Vitu” settle. 1.35–2.10s the subtitle appears. 2.10–3.00s the frame identifies “Continue with Google”. 3.00–3.75s it descends past “or” and rests on “Email address”. 3.75–4.70s the complete card holds for reading. 4.70–5.25s the email input edge extends toward the CTA; keep all field contents empty for the cut.
**Transition contract:** The form's input frame passes its lower edge to the email-led framing in Shot 04; combine a gentle scale pull-back and green-rule continuation.
**Assets/technique:** Source Clerk localization in `artifacts/vitu/src/App.tsx` and the supplied sign-in screenshot. Render the Google mark as an SVG. The local development-mode badge is retained because it is visible in the supplied reference.
**Sound intent:** Preserve the bed and 13.333-second cut.

### Shot 04 / 13.333–17.222s / 3.889s — “EMAIL ADDRESS.”
**Purpose:** Make the email route's precise next action clear without fabricating a password, OTP, or successful form submission.
**Exact content:** The same real page copy and field; focus lands on “Email address” / “Enter your email address”, then “Continue”. Caption: “Enter your email address, then choose Continue.”
**Composition:** A modest push-in keeps the card edges, divider, Google option, email input, and Continue CTA in the same view.
**Artistic idea:** One thin green line traces the real email-field-to-Continue reading order without typing or pressing either control.
**Timed choreography:** 0.00–0.42s the incoming focus lands on the empty email field. 0.42–1.10s the caption appears. 1.10–1.78s the email input outline holds as an instruction, not a selected form control. 1.78–2.55s focus travels to “Continue”. 2.55–3.12s the complete panel stays legible. 3.12–3.889s the CTA outline opens into a distinct “post-sign-in route” composition.
**Transition contract:** CTA edge becomes the border of the route preview, but no submit action or auth-success transition is depicted.
**Assets/technique:** Source screenshot and source copy; empty illustrative form controls only.
**Sound intent:** Preserve the bed and 17.222-second cut.

### Shot 05 / 17.222–21.111s / 3.889s — “HOME → MY PROFILE.”
**Purpose:** Explain the real sequence after authentication while making clear it is route guidance, not a logged-in browser capture.
**Exact content:** The signed-in Home header's generic source fallback avatar, account menu “My Profile”, “Subscription Plans”, “Sign Out”; fixed site Home navigation. Captions, in order: “After sign-in, Vitu returns to Home.” → “Open the account menu.” → “Choose My Profile.”
**Composition:** The same real Home view returns, marked by the explicit exterior kicker “04 / POST-SIGN-IN ROUTE”. A generic icon represents the menu trigger; no account name, email, sign-in form result, personal avatar, or success toast is shown.
**Artistic idea:** Home is the bridge between the sign-in route and the authenticated-only Profile page; the `My Profile` menu row physically opens the next page.
**Timed choreography:** 0.00–0.55s the route label resolves over the returning Home header. 0.55–1.20s the source menu opens under the generic account icon. 1.20–1.65s copy states that a real sign-in returns to Home. 1.65–2.25s the “My Profile” row receives the focus frame. 2.25–2.75s the menu's real “Subscription Plans” and “Sign Out” entries remain legible. 2.75–3.30s “Choose My Profile.” settles. 3.30–3.889s the actual My Profile row becomes the next scene's wipe edge.
**Transition contract:** Match the real menu item's location into the Profile title/card stack; use a row-origin wipe plus a light scale settle. The visuals are instructional source reconstructions, not proof of an authenticated session.
**Assets/technique:** Account dropdown and item strings from `artifacts/vitu/src/components/layout.tsx`; app route/redirect behavior from `src/App.tsx`. No auth API is called.
**Sound intent:** Preserve the bed and 21.111-second cut.

### Shot 06 / 21.111–25.000s / 3.889s — “MY PROFILE.”
**Purpose:** Show the true post-auth website destination and its account-management structure without inventing personal values.
**Exact content:** Signed-in website header with a neutral generic icon; page title “My Profile”; subtitle “Manage your account settings and preferences”; card heading “Account Info”; description “Update your name, phone and profile picture”; blank identity values; actual placeholders “First name”, “Last name”, “+256 7XX XXX XXX”; “Click the camera icon to change your photo”; “Save Changes”; “Email Address” / “Your verified email addresses”; “Subscription” / “Your current plan and access level”; fixed five-item web navigation with Profile active. No entered name/email, plan, expiry date, successful login indicator, payment, or download record.
**Composition:** Stay inside the same responsive website viewport. The real profile card/form dominates the page; the Email and Subscription source cards are also visible above the fixed navigation. The exterior caption reads: “My Profile: account info, email, and subscription.”
**Artistic idea:** The visitor's menu choice opens into the actual source form hierarchy; a neutral avatar silhouette and blank fields are truthful instead of made-up data.
**Timed choreography:** 0.00–0.56s a compact aperture at the Profile menu row opens onto `/profile`. 0.56–1.15s the real page title and account info card clarify. 1.15–1.85s the blank account fields receive a single focus frame. 1.85–2.55s focus moves to the real Subscription card. 2.55–3.15s Email Address and the bottom Profile tab settle into view. 3.15–3.889s the web page holds, then its page edge folds back into Shot 01's Home viewport on the loop.
**Transition contract:** The Profile page remains visible through its final frame; the loop returns to Home with a horizontal page fold and a 1% camera reset. No avatar-to-logo morph or authentication claim.
**Assets/technique:** Source labels, fields, and values/order from `artifacts/vitu/src/pages/profile.tsx` and `src/components/layout.tsx`. Dynamic personal values are intentionally omitted.
**Sound intent:** Preserve the 25-second music track and the loop boundary.

## Audio spec
- Runtime: 25 seconds; keep canonical durations 3333, 4445, 5555, 3889, 3889, 3889 ms.
- Music: Preserve `public/audio/bg_music.mp3`; existing cuts remain 3.333, 7.778, 13.333, 17.222, and 21.111 seconds. Do not regenerate the bed.
- Voiceover / SFX: Not requested; omitted.
- Playback file: `public/audio/bg_music.mp3`.
