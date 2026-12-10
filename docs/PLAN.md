> **Note:** the backend was later switched from Supabase to MongoDB + a Hono API. The Supabase-specific sections below (SQL migration, RLS) were replaced by `server/` — see README.

# Scout Scoring System — Plan

## Context
Scout leaders (up to 25) need one shared website to score children (50–200) in two age sections, **Ashbal** and **Kashafeen**. Children never log in. Scores come from three places: fixed meeting parameters (attendance etc.), weekly one-off parameters, manual points, and 1–5 star category ratings. All of them add up to one total per child per season. The admin (you) controls settings, the roster, and season resets. The UI is in English or Arabic (RTL), and each user picks their own. The project folder is empty, so this is a greenfield build.

## Decisions (from our Q&A)
| Topic | Decision |
|---|---|
| Users | Up to 25 leaders, all see all scouts. Roles: **Admin** (you) + **Leader** |
| Login | Email + password (bcrypt, HttpOnly session cookie). The admin creates leader accounts; there is no public sign-up |
| Structure | Sections: Ashbal and Kashafeen → Patrols (a label only, no patrol leaderboard) |
| Child info | Name, section, patrol, phone number. **Only the admin** adds, edits or removes children and patrols |
| Permanent parameters (admin-defined) | **Attended** (yes/no), **On time** (yes/no), **Uniform** (yes/no), **Perfect behaviour** (yes/no). Each gives fixed points when true. The admin can add more, edit points, or deactivate them |
| Weekly parameters | **Any leader** adds one inside a meeting (e.g. "Sportsmanship +5"). It exists **only in that meeting** |
| Manual points | Points (+ or −) and a reason, given from the child's profile |
| Ratings | Categories **Teamwork, Discipline, Kotayeb**, rated 1–5 stars, at any time, by any leader. **Points = stars × that category's multiplier** (set by the admin), added to the total |
| Entry modes | **Meeting sheets** (one section per meeting, a checklist grid of kids × parameters) + **per-child** entry |
| Corrections | Only the **author or the admin** can edit or delete an entry. All changes are recorded in an audit log |
| Seasons | The admin triggers a reset, which archives the current season (named, still viewable) and starts everyone at 0 |
| Reports | Leaderboard per section, child history, attendance %, **Download .xlsx** (opens in Google Sheets) |
| Devices | Responsive, phone and laptop equally |
| Hosting | Free tier: **MongoDB Atlas** (data) + **Vercel** (website + Hono API as serverless functions). *Changed from Supabase at the user's request on 2026-12-10.* |

## Tech stack
- **React + Vite + TypeScript**, **Tailwind CSS** (logical properties `ms-/me-` so RTL works automatically)
- **Supabase**: Postgres, Auth, Row Level Security (RLS) for permissions, and one Edge Function for invites
- **TanStack Query** for data fetching and caching, **React Router** for pages
- i18n: a small `en.json` / `ar.json` dictionary + a `useT()` hook. Each user's language choice is saved to their profile and sets `<html dir="rtl" lang="ar">`
- **SheetJS (`xlsx`)** for the Excel export
- **Vitest** for unit tests of the scoring logic

## Data model (Supabase migration `supabase/migrations/0001_init.sql`)
- `profiles` (id = auth user, full_name, is_admin, language)
- `sections` (id, name_en, name_ar). Seeded with Ashbal and Kashafeen
- `patrols` (id, section_id, name)
- `children` (id, full_name, section_id, patrol_id?, phone, active)
- `seasons` (id, name, started_at, ended_at?, is_current). Exactly one is current
- `parameters` (id, name_en, name_ar, points, active, sort). The permanent ones
- `rating_categories` (id, name_en, name_ar, points_per_star, active). Seeded with Teamwork, Discipline, Kotayeb
- `meetings` (id, section_id, season_id, date, title, created_by)
- `meeting_parameters` (id, meeting_id, name, points, created_by). The weekly one-offs
- `score_entries`: **one table for every point**. Columns: child_id, season_id, meeting_id?, `kind` (`parameter` | `meeting_parameter` | `manual` | `rating`), parameter_id? / meeting_parameter_id? / category_id?, stars?, **points (a snapshot)**, reason?, created_by, timestamps. A unique index stops the same parameter being ticked twice for one child in one meeting.
  - Points are **snapshotted** when an entry is created, so later changes to parameter values or multipliers don't rewrite history.
- `audit_log` (table, row_id, action, old, new, user_id, at), filled by a trigger on `score_entries`
- View `child_totals` (child_id, season_id, total, rating averages per category). View `attendance_stats` (meetings held in the section vs. "Attended" ticks)

### RLS rules
- Read: any signed-in user who has a profile
- `score_entries` insert: any leader. Update or delete: `created_by = auth.uid()` OR admin
- `meeting_parameters` / `meetings` insert: any leader
- `children`, `patrols`, `parameters`, `rating_categories`, `seasons`, `profiles.is_admin`: write is **admin only**
- Season reset: a Postgres function `start_new_season(name)` (admin only). It closes the current season and opens a new one. Old entries stay attached to the old season.

## Pages / screens (`src/pages/`)
1. **Login**: email and password, a language toggle, and "forgot password"
2. **Leaderboard** (home): tabs for Ashbal and Kashafeen, a ranked list with total and star averages, and a season picker for past seasons
3. **Children**: search and filter by section or patrol → **Child profile**: total, rating averages, attendance %, the full history (who, when, why, points), plus **Add points** (± with reason) and **Rate** (stars per category). Edit and delete show only on your own entries, or on all entries for the admin.
4. **Meetings**: a list, and **New meeting** (section, date, title) → **Meeting sheet**: rows are that section's kids, columns are the active permanent parameters + this meeting's weekly ones. Tap a cell to tick or untick. "+ Add weekly parameter" (name, points). Sticky header, a search box, and a mobile layout of one card per child with toggles. A cell ticked by another leader shows their name and is locked, unless you are the admin.
5. **Reports**: attendance % per child (section and date range) and **Download Excel**. The workbook has sheets for Leaderboard, All entries and Attendance, for the selected season and section.
6. **Admin settings** (admin only): permanent parameters (CRUD, points, active, order) · rating categories & multipliers · patrols · children (CRUD + CSV import for the first 50–200 kids) · leaders (invite by email, deactivate) · seasons (**Start new season** with a confirmation that requires typing the season name)

## Project layout
```
src/
  lib/supabase.ts        client
  lib/scoring.ts         pure functions: rating points, totals, attendance % (unit-tested)
  lib/export.ts          xlsx builder
  i18n/{en,ar}.json, i18n/useT.ts
  hooks/                 useChildren, useMeeting, useEntries… (TanStack Query)
  components/            StarRating, ToggleCell, SectionTabs, ConfirmDialog, EntryList
  pages/                 Login, Leaderboard, Children, ChildProfile, Meetings, MeetingSheet, Reports, admin/*
supabase/migrations/0001_init.sql, supabase/seed.sql
supabase/functions/invite-leader/   (uses the service role to send the Supabase invite email; admin only)
```

## Build order
1. Scaffold Vite + TS + Tailwind, i18n + RTL, Supabase client, auth and a route guard
2. SQL migration: tables, RLS, views, audit trigger, `start_new_season`, seed data
3. Admin settings: children, patrols, parameters, categories, leader invites
4. Child profile: manual points, ratings, history with edit and delete
5. Meetings + meeting sheet (the core weekly workflow)
6. Leaderboard, attendance report, Excel export
7. Seasons: reset and past-season viewing
8. Deploy: Supabase project + Vercel. Then a short README with your setup steps (create the free accounts, paste in the keys, make yourself admin)

## What you'll need to do
- Create free **Supabase** and **Vercel** accounts (I'll walk you through it), and paste the two Supabase keys into `.env`
- Provide the children list (a CSV or Excel file with name, section, patrol, phone) and the leaders' emails
- Decide the starting point values (e.g. Attended +10, On time +5, Uniform +3, Perfect behaviour +5, stars × 2)

## Verification
- `npm run test`: Vitest on `lib/scoring.ts` (rating → points, totals with negatives, attendance %)
- RLS checks with two test accounts (admin and leader): the leader can't edit another leader's entry, can't edit children or parameters, and can't start a season. The admin can do all of these.
- Manual end-to-end with `npm run dev`: create a meeting for Ashbal → tick attendance/uniform for kids → add a weekly "Sportsmanship" parameter → confirm it doesn't appear in the next meeting → give manual −5 and a 4-star Discipline rating → check the leaderboard total → switch to Arabic and check the RTL layout on a phone-sized viewport → export to .xlsx and open it in Google Sheets → start a new season and confirm totals are 0 and the old season is still viewable
