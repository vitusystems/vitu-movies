# Vitu Movies

## Overview

A movie streaming and selling platform targeting Ugandan film lovers. Built with React + Vite frontend and an Express API backend, with a PostgreSQL database.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **Frontend**: React + Vite + Tailwind CSS + Framer Motion + Wouter (routing)
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Features

- **Movie browsing** — Browse by genre, search, featured hero carousel
- **Custom video player** — No default browser controls; fully custom UI with no download affordance
- **Free movies** — Movies can be marked free (with FREE badge); non-subscribers cannot download
- **Subscription plans** — 8 tiers in UGX: 4hrs (800), 1 day (1,500), 3 days (3,000), 1 week (5,000), 3 weeks (10,000), 1 month (15,000), 1 year (50,000), Lifetime (110,000)
- **Refer & Earn** — Each user gets a unique 8-char referral code/link on profile. New signups via `?ref=CODE` get a free 4-hour pass; referrer earns a 3-day pass after 10 successful signups. Admin monitors at `/admin/referrals`.
- **Admin dashboard** — Password-protected (default: `admin123`) — post movies, manage payment links, grant subscriptions to users, monitor referrals
- **User identity** — Name + phone stored in localStorage, creates user record on first visit

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)

## Admin Access

- Navigate to `/admin`
- Default password: `admin123`
- Set `ADMIN_PASSWORD` environment variable to change it

## Architecture

- `artifacts/vitu/` — React + Vite frontend (served at `/`)
- `artifacts/api-server/` — Express API server (served at `/api`)
- `lib/db/` — Drizzle ORM schema + database connection
- `lib/api-spec/` — OpenAPI spec + Orval codegen config
- `lib/api-client-react/` — Generated React Query hooks
- `lib/api-zod/` — Generated Zod validation schemas

## Database Tables

- `movies` — Movie catalog with image URL, video URL, genre, free/featured flags
- `subscription_plans` — 8 plan tiers with payment links (admin-configurable)
- `users` — User records with subscription status, expiry, `last_seen_at` (presence), and referral fields (`referral_code`, `referred_by`, `referral_reward_granted`)
- `downloads` — Per-movie download events (movieId, userId, clerkUserId, createdAt)
- `signin_events` — Per-session sign-in events for analytics

## Analytics

- Online users = `users.lastSeenAt` within last 2 minutes (heartbeat every 45s + on tab visible)
- Admin dashboard shows live online count, total downloads, and time-series charts
  (downloads / sign-ups / sign-ins / new subscribers) over day/week/month/year
- Per-movie download counts visible on admin movies table and dashboard "Top Downloaded"

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
