# Scout Scoring System

A shared website where scout leaders score the children in **Ashbal** and **Kashafeen**.
It works in English and Arabic, on phones and laptops.

- **Meeting sheets.** Tick Attended / On time / Uniform / Kotayeb for every child. Add one-off "weekly" parameters (such as *Sportsmanship +5*) that exist only in that meeting.
- **Per-child scoring.** Add manual points (plus or minus, with a reason) and give 1–5 star ratings (Teamwork, Discipline, Kotayeb). Each star is worth points.
- **Leaderboard, history and attendance %**, plus an **Excel download** that opens in Google Sheets.
- **Admin.** Manage children, patrols, point values and leader accounts, and start a new season (old seasons stay viewable).
- **Permissions.** Leaders can only edit or delete their own entries. Every change is kept in an activity log.

Tech: React + Vite + Tailwind for the website, a small **Hono** API (`server/`), and **MongoDB Atlas** (free) for data.
Everything is hosted on **Vercel** (free). The API runs as a serverless function.

---

## One-time setup (about 20 minutes)

### 1. Create the database (MongoDB Atlas)
1. Sign up at <https://www.mongodb.com/cloud/atlas/register> and create a **free M0 cluster**. Pick a region close to you.
2. **Database Access → Add new database user**: set a username and password and give it the *Read and write to any database* role.
3. **Network Access → Add IP address → Allow access from anywhere** (`0.0.0.0/0`). Vercel's servers don't have fixed IP addresses, so this is required. The database is still protected by the user's password.
4. Go to **Database → Connect → Drivers** and copy the connection string (`mongodb+srv://…`).

### 2. Configure the app
```bash
npm install
cp .env.example .env
```
Edit `.env`:
- `MONGODB_URI`: the connection string from step 1, with `<password>` replaced by your database user's password.
- `SESSION_SECRET`: a long random string. Generate one with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- `SMTP_*` (for emailed password-reset codes and sign-up notices): with Gmail, turn on 2-Step Verification, create an **App Password** at <https://myaccount.google.com/apppasswords>, and set `SMTP_USER` to your Gmail address and `SMTP_PASS` to the app password. If you leave these empty, nothing is emailed and the code is printed in the terminal instead.

### 3. Create the starting data and your admin account
```bash
npm run setup -- you@example.com "a-strong-password" "Your Name"
```
This adds the two sections, the four meeting parameters, the three rating categories and "Season 1", then creates your admin account.
If you forget your password, run the same command again to reset it.

### 3b. Import scouts from the "People" Excel export
```bash
npm run import-people -- "C:\path\to\PeopleNew.xlsx" --dry-run   # preview: sections, names, problems
npm run import-people -- "C:\path\to\PeopleNew.xlsx"             # save
```
- **Section:** there's no section column, so grade 7 or above goes to **Kashafeen** and anything below to **Ashbal**. If the grade is missing, age 12 or older counts as Kashafeen.
- **English names:** names are converted to English using `scripts/people-import.config.json`. That file holds real names, so it's kept out of git: copy [`scripts/people-import.config.example.json`](scripts/people-import.config.example.json) to create it. It's a word list you can correct, and any word it doesn't know is reported. The original Arabic name is also kept on each scout.
- **Skipping people:** to leave someone out (for example a leader), add their Arabic full name to `exclude` in the same file.
- **Re-running is safe:** a scout with the same Arabic name and birthdate is updated, not duplicated. Their section, patrol and active status are left as you set them in the app.

### 4. Run it on your computer
```bash
npm run dev          # opens http://localhost:5173 (the website and the API together)
```

### 5. Put it online (Vercel)
1. Push this folder to a GitHub repository.
2. On <https://vercel.com>, choose **Add New → Project**, then import the repo. Vercel detects Vite automatically.
3. Under **Environment Variables**, add `MONGODB_URI`, `MONGODB_DB`, `SESSION_SECRET` and the `SMTP_*` / `MAIL_FROM` values (the same values as in `.env`), then click **Deploy**.
4. Share the `https://….vercel.app` link with your leaders.

---

## Day-to-day use

| Who | What |
|---|---|
| Admin | **Admin → Children**: add kids one by one, or **Import from CSV** (columns: name, section, patrol, phone). |
| Admin | **Admin → Leaders → Add leader**: enter a name, email and temporary password, then send the leader those details. They can change the password under **My account**. |
| New leader | On the login page, **Request an account**. The admins get an email, and **Admin → Leaders** shows the request (with a red count on the Admin icon). Click **Approve** or **Reject**. |
| Admin | **Admin → Parameters / Rating categories**: change point values. Changes apply to new entries only, and past points stay as they were. |
| Any leader | **Meetings → New meeting**: pick a section and date, then tick the boxes. Use **Tick all** to mark the whole column at once. Use **+ Add weekly parameter** for one-off points. |
| Any leader | Open a child, then **Add points** (+ or −, with a reason) or **★ Rate**. |
| Any leader | **Reports**: view attendance %, then **Download Excel**. In Google Sheets, choose *File → Import → Upload*. |
| Admin | **Admin → Seasons → Start a new season**: everyone starts again at 0, and past seasons stay viewable from the season picker. |

**A leader forgot their password?** They click **Forgot password?** on the login page and get a 6-digit code by email (valid 10 minutes, 5 tries). The admin can also reset it in **Admin → Leaders → Reset password**.

---

## Development

```bash
npm run dev        # website + API on one port
npm test           # unit tests + API tests against an in-memory MongoDB
npm run build      # type-check + production build
```
The first `npm test` run downloads a MongoDB binary (about 100 MB) for the in-memory database.

Project layout:
```
src/              React website (pages, components, en/ar translations)
server/app.ts     API routes; every permission rule is checked here
server/scores.ts  scoring rules (point snapshots, audit log) and reports (leaderboard, attendance)
server/auth.ts    password hashing (bcrypt) and login sessions (signed, HttpOnly cookie)
api/              Vercel entry point that hands /api/* to server/app.ts
scripts/setup.ts  creates starting data and the admin account
docs/PLAN.md      the plan we agreed on
```

How points are stored: every point is one document in the `score_entries` collection. The **server** sets the points from the parameter or category value at that moment (a snapshot), so changing a value later doesn't rewrite history, and a leader can't send made-up point values.
