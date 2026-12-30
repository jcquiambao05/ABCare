# ABCare

Clinic management system for ABC MD Medical Clinic. It manages patient records, consultations, appointments, the queue, prescriptions and procedures, with access based on user role.

## Technology

| Part | Used |
|------|------|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js 20, Express, TypeScript |
| Database | PostgreSQL 15 in Docker, Supabase for local development |
| Sign in | JWT, TOTP authenticator codes (optional), Google OAuth (optional) |
| Email | SMTP through Nodemailer, for password reset codes |
| AI | Ollama (optional) |

## Install

### Linux

Requires Docker with the Compose plugin.

```bash
git clone https://github.com/jcquiambao05/ABC-Patient-s-Directory-.git
cd ABC-Patient-s-Directory-
bash manage.sh setup
```

The script creates `.env` with random secrets, builds the app and starts it. Open http://localhost:3100.

### Windows 11

See [docs/windows-setup.md](docs/windows-setup.md).

### Ubuntu server with Nginx and HTTPS

```bash
sudo bash scripts/deploy-ubuntu-server.sh
```

The script asks for the address of the app. The default is `https://abccare.internal`, which works inside the clinic network only. See [docs/local-dns.md](docs/local-dns.md) for the router and the devices.

Read [docs/security-audit.md](docs/security-audit.md) before using the system with real patient data.

### Slow PCs

Build the app on a fast PC and copy the result.

1. On the fast PC, run `bash manage.sh build`, then `bash manage.sh image-save`.
2. Copy `abccare-images.tar.gz` into the project folder on the slow PC.
3. On the slow PC, run `bash manage.sh image-load`, then `bash manage.sh setup`.

Use a current browser. The page styling needs Chrome 111 or later, or an equivalent version of another browser.

## First accounts

| Role | Sign in name |
|------|--------------|
| Superadmin | `adminabcare` |
| Doctor | `doctor@abcclinic.com` |
| Staff | `staff@abcclinic.com` |

The setup script gives each account a random temporary password and shows it once. Write them down. Each first sign in asks for two things:

1. Choose whether to use an authenticator app, such as Google Authenticator. If you use one, scan the QR code and enter the 6-digit code. Every later sign in then needs a code from that app. You can change this later in Settings.
2. Set a new password of at least 12 characters.

New accounts from the signup page cannot sign in until the superadmin approves them in Admin Panel, User Accounts.

If a user loses the phone, the superadmin selects Reset MFA in the same place. If the superadmin loses the phone, run `bash manage.sh reset-mfa adminabcare@abclinic.local`.

Five wrong passwords lock an account for 15 minutes. The superadmin can select Unlock in the same place. If the superadmin is locked, wait or run `bash manage.sh unlock adminabcare@abclinic.local`.

The superadmin can disable an account in the same place. A disabled account cannot sign in and does not use one of the 2 places of its role. A password set by the superadmin is temporary: the user must change it at the next sign in. Every password change ends the older sessions of that account.

If email is not set up, users who forget the password ask the superadmin for a temporary one. If the superadmin forgets the password, run `bash manage.sh reset-password adminabcare@abclinic.local`.

## Commands

| Command | Action |
|---------|--------|
| `bash manage.sh setup` | First time setup |
| `bash manage.sh start` | Start all services. Builds the app first if its files changed |
| `bash manage.sh stop` | Stop all services. Data is kept |
| `bash manage.sh restart` | Stop, then start |
| `bash manage.sh status` | Show containers, health, disk and backups |
| `bash manage.sh logs` | Follow the app logs |
| `bash manage.sh rebuild` | Rebuild the app after code changes, then restart |
| `bash manage.sh update` | Pull the latest code, rebuild and restart |
| `bash manage.sh backup` | Back up the database and patient files |
| `bash manage.sh backup-setup` | Schedule a daily backup at 2:00 AM. Backups are kept for 7 days |
| `bash manage.sh restore <file>` | Restore a database or patient files backup |
| `bash manage.sh reset-mfa <email>` | Remove a lost authenticator from an account |
| `bash manage.sh unlock <email>` | Unlock an account after 5 wrong passwords |
| `bash manage.sh reset-password <email>` | Set a temporary password for an account |
| `bash manage.sh first-passwords` | Give accounts that have no password of their own a random temporary one. `start` does this too |
| `bash manage.sh security` | Check for secrets before a git push |

Run `bash manage.sh help` for the full list. Backups are saved in `backups/`. They are also copied to a USB drive that has a folder named `ABCBACKUP`.

## Settings

Settings are in `.env`. See `.env.example` for the full list.

| Setting | Purpose |
|---------|---------|
| `APP_PORT` | Port of the web app. Default 3100 |
| `APP_BIND` | Network address that opens the app port. Empty means all. The Ubuntu server script sets `127.0.0.1`, so users reach the app only through Nginx |
| `TRUST_PROXY` | Address of the web server in front of the app. The Ubuntu server script sets it. Leave it empty when users open the app port directly |
| `POSTGRES_PORT` | Database port, open on this PC only. Default 5433 |
| `JWT_SECRET`, `SESSION_SECRET` | Created by the setup script. The app does not start if `JWT_SECRET` has fewer than 32 characters |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | Email for password reset codes |
| `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_NAME` | SMS reminders through Semaphore. Without a key, messages are only logged |
| `CLINIC_ADDRESS`, `CLINIC_PHONE`, `DOCTOR_NAME`, `DOCTOR_PRC_NUMBER`, `DOCTOR_PTR_NUMBER`, `DOCTOR_S2_NUMBER` | Printed on prescriptions. Empty settings print as blank lines. Doctor details are printed only when the clinic has one doctor account |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Google sign in |
| `GOOGLE_ALLOWED_EMAILS` | First list of Google addresses, added as staff. Read once, when the app creates the list in the database. Later changes are made in Admin panel, Google sign in |
| `OLLAMA_HOST`, `DOCKER_OLLAMA_HOST`, `DEFAULT_MODEL`, `OLLAMA_TIMEOUT_MS` | AI |

The Google callback URL must match the one registered in Google Console. The default is `http://localhost:3100/api/auth/google/callback`.

## AI (optional)

AI chat and the morning briefing need Ollama. When Ollama is off, both are off and the rest of the app works.

```bash
ollama pull llama3.2
```

When the app runs in Docker on Linux, start Ollama on the Docker network address so the app can reach it:

```bash
OLLAMA_HOST=172.17.0.1:11434 ollama serve
```

To use Ollama on another PC, set `DOCKER_OLLAMA_HOST=http://<address>:11434` in `.env` and restart the app.

Chart scanning (`ocr_service.py`) is a separate Python service. It is not part of the Docker setup.

## Local development

Requires Linux, Node.js 20.19 or later, Docker and the Supabase CLI.

```bash
npm install
cp .env.example .env     # set JWT_SECRET and SESSION_SECRET
bash manage.sh dev       # starts Supabase and the app
bash manage.sh dev-stop  # stops the app. Add --all to stop Supabase
```

Run the tests with `npm test`, and the browser tests with `npm run test:browser`. They need Docker, and use a temporary database that is removed afterwards. The browser tests also need a test browser, installed once with `npx playwright install --only-shell chromium`.

On a new Supabase database, load the schema once:

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f database/full_schema.sql
npm run first-passwords   # shows a temporary password for each account
```

## Database files

| File | Purpose |
|------|---------|
| `database/full_schema.sql` | All 20 tables, indexes and first accounts. Docker loads it on first start |
| `database/seed_demo_data.sql` | Fictional demo patients |
| `database/seed_demo_activity.sql` | Fictional visits, appointments and records that fill the dashboard. Run it after `seed_demo_data.sql`. Run it again to refresh the dates |
| `database/old/schema-2026-05-13.sql` | Tables as of 13 May 2026, used by the upgrade tests only |
| `database/patient_verification_migration.sql` | Earlier manual changes. Not needed: the app upgrades databases created since 13 May 2026 when it starts |

## Roles

| Role | Access |
|------|--------|
| Staff | Patient directory, queue, appointments, consultations, chart images |
| Doctor (`admin`) | Prescriptions, doctor notes, patient verification, audit log |
| Superadmin | User management, archived patients, admin panel |

## Features

* Patient directory grouped A to Z, with search, photos and medical history
* Patient verification by the doctor
* Consultation records with vitals, findings, assessment and review
* Procedures with signed consent
* Typed or photo prescriptions, with a printable A5 page and allergy warnings
* Queue with ordering and status
* Appointments with confirmation links, SMS reminders 48 and 24 hours before, and no show detection
* Patient record printing with filters
* Audit log
* Password reset by email code

## Project structure

```
├── manage.sh             Setup, start, stop, backup and development commands
├── scripts/              Windows setup, server deployment, local DNS, secret check
├── docs/                 Windows guide, clinic network guide and security audit
├── server.ts             Express server and API routes
├── src/ai/               Ollama client
├── src/auth/             Sign in, signup and password routes
├── src/components/       React pages and components
├── database/             Schema, demo data and migration
├── ocr_service.py        Optional chart scanning service
├── Dockerfile            App image
└── docker-compose.yml    App and database containers
```

## License

Apache License 2.0. See [LICENSE](LICENSE).
