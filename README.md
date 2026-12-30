# MUBARIZ BOXING CLUB — Live Server v4.6

All phones with this server link in the app see the **same live data**:
student registers on his phone → coach approves on his phone → student
logs in. Coach posts photo/video → students Like / Comment / Save.
Fees, attendance, assistants & permissions, credential requests, reset,
English / Pashto / Dari — same as app v4.5, now shared.

First login: username `owner`, code `owner123` — change it in Settings.

## Deploy (GitHub + Render, free)

### په پښتو کې ګامونه
1. **GitHub**: نوی Repository جوړ کړئ (نوم: `mubariz-boxing-club`)،
   د دې ZIP ټول فایلونه هلته Upload کړئ.
2. **Render.com**: Sign up with GitHub → **New +** → **Web Service** →
   خپل Repository وټاکئ. Render به `render.yaml` پخپله ولولي.
   که وپوښتي: Build Command `npm install`، Start Command `npm start`،
   Plan: **Free**. بیا **Deploy** ووهئ.
3. څو دقیقې وروسته Render یو لینک درکوي، لکه:
   `https://mubariz-boxing-club.onrender.com`
4. **په هر موبایل کې اپ خلاص کړئ** → د Login لاندې **Live Server**
   بکس کې همدا لینک واچوئ → **Save & Test** → 🟢 لایف به ښکاره شي.
5. استاد په `owner` / `owner123` ننوځي او کوډ بدلوي.
   شاګردان Register کوي، استاد یې په Approvals کې مني.

### English steps
1. GitHub: create repo `mubariz-boxing-club`, upload all files from this ZIP.
2. Render.com: New + → Web Service → pick the repo (render.yaml is read
   automatically; Build `npm install`, Start `npm start`, Free plan) → Deploy.
3. Copy your Render URL, e.g. `https://mubariz-boxing-club.onrender.com`.
4. In the app on **every phone**: Login screen → Live Server box → paste
   URL → Save & Test → green LIVE. Then log in / register as normal.
5. Coach: `owner` / `owner123`, change code in Settings, approve students
   in More → Approvals.

The server URL also works in any browser — same app, live.

## ⚠️ Keep the data permanent (important)

Render **free disk is temporary**: on restart/redeploy, disk files are
erased and club data resets. Choose one:

- **A) Free Postgres (recommended):** create a free database at
  [neon.tech](https://neon.tech), copy the connection string, and in
  Render → your service → **Environment** add
  `DATABASE_URL = postgresql://...`. Redeploy. Data is then permanent.
- **B) Paid Render disk:** uncomment the `disk:` block in `render.yaml`
  (~$0.25/GB/month), mounted at `/var/data`.
- **Always:** coach exports a backup regularly
  (app Settings → Export Backup) and keeps the file safe.

Note: Render free services sleep after ~15 min idle; the first open can
take ~30–60 seconds to wake. The app keeps working offline and syncs
when the server answers.

## How sync works

- App polls the server every 8 seconds; changes save automatically.
- Students only ever receive their own record + feed/public content.
- Assistants only change sections the coach allowed (server-enforced).
- Username/code changes: request → coach approves in Settings.
- Reset (owner only, code + type RESET) clears club data on all phones.
- No server URL set = offline mode on that phone only (old behaviour).
