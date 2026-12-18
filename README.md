# RUSH — Referral Update & Status Hub

**RUSH (Referral Update & Status Hub)** is a full-stack, real-time electronic patient referral and two-way care coordination platform built for Philippine Primary Healthcare (PHC) centers, Rural Health Units (RHUs), and specialized receiving hospitals. It replaces fragmented phone calls and paper referral slips with centralized live service availability, structured clinical intake and physiological validation, real-time dispatch tracking, direct inter-facility messaging, two-way back-referral discharge reporting, and role-based administrative governance.

---

## Project Objectives

- **Standardize Electronic Patient Referrals:** Capture structured demographics, PhilHealth numbers, clinical complaints, preliminary diagnoses, and validated vital signs (BP, HR, RR, temperature, SpO2) with urgency triage (`Emergent`, `Urgent`, `Routine`) and draft/submit workflows.
- **Coordinate Real-Time Facility Capacity:** Maintain live department availability (`Emergency room`, `ICU`, `OB-GYN`, `Pediatrics`, `Laboratory`, etc.) and overall intake status (`Accepting referrals`, `Limited intake`, `Not accepting`) across network facilities so referring clinicians can route patients accurately.
- **Provide End-to-End Transport & Two-Way Feedback:** Track ambulance/private transport status from dispatch through arrival (`Submitted`, `Accepted`, `Dispatched`, `Picked up`, `In transit`, `Arrived`, `Back-referral received`), enable live facility-to-facility messaging, and complete the clinical loop with structured back-referral discharge summaries.
- **Enforce Accountability, Access Control & Data Privacy:** Separate onboarding approval, clinical operations, and facility administration under strict role-based access control, immutable post-onboarding profile positions, and formal Data Privacy Act of 2012 (RA 10173) governance.

---

## Key Features

### For Referring Clinicians (PHC / RHU Staff)
- **Operational Dashboard & Notifications:** View live counts for active sent referrals, incoming referrals awaiting action, patients en route, and back-referrals to review, paired with search, recent referral tables, live service availability cards, and `99+`-capped unread notification alerts.
- **Facility Directory & Direct Routing:** Filter network hospitals by service line, distance, and availability status, inspect facility contact/service details, and initiate targeted referrals directly from a facility card.
- **New Referral Intake & Validation:** Create, save as draft, or submit referrals using a RUSH-themed date selector, automatic phone/PhilHealth formatting, attachment upload validation (up to 10 MB), and physiological bounds checking (e.g., systolic > diastolic BP, valid HR/RR/temperature/SpO2 ranges).
- **Live Referral Tracking & Messaging:** Monitor dispatch ETA, distance remaining, driver/plate info, step-by-step arrival timeline, and real-time text communication with the receiving facility.
- **Back-Referral Receipt & Acknowledgement:** Review returned final diagnoses, procedures, discharge medications, follow-up recommendations, and formally acknowledge patient return to primary care.

### For Receiving Hospital Staff (Specialized Facilities)
- **Incoming Referral Triage:** Review incoming referrals with clinical vitals and complaints, then **Accept**, **Request more information**, or **Decline** with structured clinical reasoning.
- **Dispatch & Arrival Updates:** Advance approved referrals through dispatch, pickup, in-transit, and facility arrival milestones with real-time timeline updates broadcast to the referring center.
- **Back-Referral Discharge Reporting:** Draft or transmit formal discharge reports back to the originating PHC facility, including follow-up dates via custom calendar picker, discharge condition, attending physician PRC details, and attachments.

### For Facility Administrators (`Administrator` / `Facility admin`)
- **Staff Onboarding & Role Governance:** Approve or reject pending PHC and specialized facility registrations (including uploaded PRC/Employee ID review), invite new staff, assign operational roles (`Clinician`, `Triage officer`, `Dispatcher`, `Facility admin`), and suspend or reactivate accounts.
- **Facility Configuration:** Update hospital contact details, address, intake status, and department service availability in real time across the referral network.
- **Cross-Facility Sync:** Live database persistence ensures referrals, messages, service statuses, and notifications remain synchronized across multiple devices and user sessions.

### Security, Authentication & Compliance
- **Dual Authentication Support:** Supports both **Google Sign-In** (via Firebase Auth) and **Work Email / Username & Password** login (HMAC-SHA256 signed sessions + `scrypt` password hashing), including strict required-field checks and support for encoder testing accounts.
- **Immutable Staff Identity Fields:** Work email, assigned facility, and staff position are locked in user profiles after onboarding so clinical attribution remains auditable.
- **RA 10173 Data Privacy & Healthcare Policies Panel:** Accessible from Login, Registration, Workspace Sidebar, and Settings, detailing Data Privacy Act (RA 10173), Universal Health Care Act (RA 11223), Medical Confidentiality, Cybercrime Prevention Act (RA 10175), and NPC Circular 16-03 incident escalation procedures.

---

## Scope & Limitations

### Covered Scope
1. **End-to-End Referral Lifecycle:** Covers facility discovery, referral creation/drafting, receiving triage (`Accept` / `Request Info` / `Decline`), transport status progression, inter-facility messaging, and two-way back-referral acknowledgement.
2. **Database-Backed Governance & Real-Time Sync:** PostgreSQL relational persistence with Drizzle ORM, WebSocket (`/ws`) push broadcasts during Express runtime, and polling synchronization compatibility on serverless deployments.
3. **Input Integrity & Role Enforcement:** Shared client-and-server field length limits, vital sign range validation, RBAC route guards, and auth rate limiting.

### Current Limitations
1. **Simulated GPS Telemetry & Dispatch Feed:** Live ambulance ETA, distance remaining, and facility map previews represent dispatch state updates rather than live hardware GPS/AVL vehicle transponders.
2. **Attachment Metadata Storage:** File upload controls validate file types and enforce a 10 MB limit, recording attachment metadata and filenames without external cloud object bucket (S3/GCS) binary blob hosting.
3. **No External SMS/Email Gateway Integration:** In-app notification feeds, unread counters, and password-reset requests are handled inside RUSH rather than dispatched via paid external SMTP or telecom SMS providers.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Backend:** Node.js 22+, Express, WebSockets (`ws`), Firebase Admin SDK, `serverless-http` (Netlify Functions adapter)
- **Database & ORM:** PostgreSQL (`pg` + Drizzle ORM) — configured for **Supabase PostgreSQL** or **Google Cloud SQL**
- **Authentication & Security:** Firebase Authentication (Google SSO), `scrypt` password hashing, HMAC-SHA256 Bearer session tokens, shared client/server validation (`src/lib/validation.ts`)

---

## Project Structure

```text
rush/
├── netlify/
│   └── functions/
│       └── api.ts              # Netlify serverless Express handler (/.netlify/functions/api/*)
├── src/
│   ├── components/
│   │   ├── AuthViews.tsx           # Login, Forgot Password, and 3-step Staff Registration views
│   │   ├── BackReferralsView.tsx   # Discharge summaries, follow-up reports & PHC acknowledgement
│   │   ├── DashboardView.tsx       # Metrics overview, recent referrals & facility availability
│   │   ├── FacilityDirectoryView.tsx # Network directory, filters, map preview & facility service editor
│   │   ├── PrivacyPolicyModal.tsx  # RA 10173 Data Privacy Act & clinical governance policy modal
│   │   ├── ReferralsView.tsx       # Incoming, sent, draft & new referral composer with vitals validation
│   │   ├── RushBrand.tsx           # RUSH emblem, wordmark & Data Privacy disclaimer trigger
│   │   ├── RushDatePicker.tsx      # Custom RUSH-themed calendar popover with min/max & presets
│   │   ├── SettingsView.tsx        # Locked profile identity, security toggles, facility details & policies
│   │   ├── TrackingView.tsx        # Dispatch timeline, transport status & inter-facility chat
│   │   └── UsersRolesView.tsx      # Admin staff approvals, role assignments & invite modal
│   ├── db/
│   │   ├── drizzle.config.ts   # Drizzle Kit schema & migration configuration
│   │   ├── index.ts            # PostgreSQL connection pool (Supabase / Localhost / Cloud SQL)
│   │   ├── memory-store.ts     # Automatic in-memory fallback store when no DB is configured
│   │   ├── queries.ts          # Transactional referral, facility, chat & auth database queries
│   │   └── schema.ts           # Drizzle PostgreSQL schema definition
│   ├── lib/
│   │   ├── firebase-admin.ts   # Firebase Admin verification helper
│   │   ├── firebase.ts         # Client Firebase SDK initialization
│   │   ├── session.ts          # HMAC-SHA256 session signing & scrypt password verification
│   │   └── validation.ts       # Shared field limits, vital checks, sanitizers & 99+ badge formatter
│   ├── middleware/
│   │   └── auth.ts             # Unified Bearer token verification (Firebase ID token + RUSH session)
│   ├── server/
│   │   ├── app.ts              # Express API routes, RBAC checks, validation & sync triggers
│   │   └── ws.ts               # WebSocket live-sync hub with heartbeat & scoped delta frames
│   ├── types/
│   │   └── rush.ts             # Shared TypeScript interfaces for referrals, facilities & users
│   ├── App.tsx                 # Root workspace shell, navigation, notifications & WebSocket sync
│   ├── index.css               # Global Tailwind CSS v4 styles
│   └── main.tsx                # React application entry point
├── tests/
│   ├── unit.test.ts            # Validation, cryptography & domain formatter unit tests
│   ├── integration.test.ts     # Express API, RBAC & clinical validation integration tests
│   └── system.test.ts          # End-to-end staff approval, referral & notification isolation flows
├── .env.example                # Environment variable template
├── index.html                  # HTML entry point & metadata
├── metadata.json               # Application manifest & capabilities
├── netlify.toml                # Netlify build, redirects & Functions configuration
├── package.json                # Dependencies and npm scripts
├── server.ts                   # Express + WebSocket + Vite development/production server
├── tsconfig.json               # TypeScript configuration
└── vite.config.ts              # Vite bundler configuration
```

---

## Local Setup & Execution

### Prerequisites
- **Node.js `22.x`** (or `20.x+`)
- **npm**
- A **PostgreSQL** database instance (**Supabase PostgreSQL** recommended, or **Cloud SQL for PostgreSQL**)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your database and session configuration:
```bash
cp .env.example .env
```

Key variables in `.env.example`:
- `DATABASE_URL` (or `SUPABASE_DB_URL`) — PostgreSQL connection URI (e.g., Supabase Transaction/Session Pooler connection string). Alternatively, `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` can be used for Cloud SQL socket/TCP connections.
- `SESSION_SECRET` — Strong random string (32+ characters) used to sign RUSH credential session tokens.
- `APP_URL` — Public application base URL (default `http://localhost:3000` in local development).
- `GEMINI_API_KEY` — Server-side environment secret placeholder (not exposed to clients).

### 3. Push Database Schema & Run Locally
Synchronize the Drizzle PostgreSQL schema and start the Express + Vite server:
```bash
npm run db:push
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Testing, Type-Check, Production Build & Deployment

Run the automated Unit, Integration, and System tests, TypeScript check, and production bundle:
```bash
npm test
npm run lint
npm run build
```

Start the compiled Node/Express server locally:
```bash
npm start
```

#### Deploying to Netlify
The repository includes `netlify.toml` and `netlify/functions/api.ts` preconfigured to route `/api/*` requests to serverless functions and fallback SPA routes to `index.html`:
1. Connect the repository to Netlify (`Build command`: `npm run build`, `Publish directory`: `dist`).
2. Set `DATABASE_URL` (Supabase PostgreSQL pooler URI) and `SESSION_SECRET` in **Netlify Site Settings → Environment Variables**.
3. Deploy the site; the schema initializes and seeds facility/workflow baseline records cleanly on first database bootstrap.
