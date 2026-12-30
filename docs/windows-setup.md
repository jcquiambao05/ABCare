# Windows 11 Setup Guide

This guide installs ABCare OmniFlow on Windows 11 with Docker. Node.js and PostgreSQL do not need to be installed.

## 1. Install the required software

1. Open PowerShell as Administrator, run `wsl --install`, then restart the PC.
2. Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and select WSL 2 when asked.
3. Install Git from https://git-scm.com/download/win with the default options.
4. Open Docker Desktop and wait until the engine is running.

Check the installation in a new PowerShell window:

```powershell
docker compose version
git --version
```

## 2. Get the application

```powershell
git clone https://github.com/jcquiambao05/ABC-Patient-s-Directory-.git
cd ABC-Patient-s-Directory-
```

If the PC is slow, copy `abccare-images.tar.gz` from a faster PC into this folder first. The setup script then loads it and does not build the app.

## 3. Run the setup

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
```

The script does the following:

1. Checks Docker.
2. Creates `.env` with random secrets, if the file does not exist.
3. Builds or loads the app, then starts it.
4. Shows a temporary password for each account.
5. Opens http://localhost:3100 when the app is ready.

The first run downloads files from the internet and takes longer than later runs.

## 4. Sign in and change the passwords

| Role | Sign in name |
|------|--------------|
| Superadmin | `adminabcare` |
| Doctor | `doctor@abcclinic.com` |
| Staff | `staff@abcclinic.com` |

The setup script gives each account a random temporary password and shows it once. Write them down. Each first sign in asks for two things:

1. Choose whether to use an authenticator app, such as Google Authenticator. If you use one, scan the QR code and enter the 6-digit code. Every later sign in then needs a code from that app. You can change this later in Settings.
2. Set a new password of at least 12 characters.

## 5. Optional settings

Open the settings file with `notepad .env`. Email, SMS and Google sign in are described in the file. After a change, run:

```powershell
docker compose up -d
```

AI features need Ollama for Windows. When Ollama is off, AI chat and the morning briefing are off and the rest of the app works.

## Daily use

Run these commands in the project folder.

| Task | Command |
|------|---------|
| Start | `docker compose up -d` |
| Stop | `docker compose down` |
| Show status | `docker compose ps` |
| Show logs | `docker compose logs -f app` |

To install an update:

```powershell
git pull origin main
docker compose up -d --build
```

Do not add `-v` to `docker compose down`. That option deletes all patient data.

## Back up

```powershell
mkdir backups -Force
docker compose exec -T postgres pg_dump -U postgres --clean --if-exists -f /tmp/db.sql postgres
docker compose cp postgres:/tmp/db.sql backups/db.sql
docker compose cp app:/app/uploads backups/uploads
```

Copy the `backups` folder to another drive. Running the commands again replaces the earlier copy of `db.sql`. The backup contains patient data and must be stored securely.

## Restore

These commands replace the current database with the backup.

```powershell
docker compose stop app
docker compose cp backups/db.sql postgres:/tmp/db.sql
docker compose exec -T postgres psql -q -U postgres --single-transaction -v ON_ERROR_STOP=1 -f /tmp/db.sql postgres
docker compose start app
docker compose cp backups/uploads app:/app/
```

If the database command shows an error, the previous data is kept.

## Troubleshooting

| Problem | Action |
|---------|--------|
| Docker does not start | Run `wsl --status` and check that WSL 2 is installed |
| Port 3100 is in use | Set another `APP_PORT` in `.env`, then run `docker compose up -d` |
| Port 5433 is in use | Set another `POSTGRES_PORT` in `.env`, then run `docker compose up -d` |
| The app does not open | Run `docker compose logs app` |
| The app cannot connect to the database | Run `docker compose logs postgres` |

## Access from other computers

Open `http://<address of this PC>:3100` on a computer in the same network. Windows Firewall may ask for permission. Do not forward this port on the router to the internet, because the connection is not encrypted.

Use this for test patients only. For real patients, use the Ubuntu server, which adds HTTPS. See [local-dns.md](local-dns.md).

## Verification status

The backup and restore commands were tested on Linux. The setup script and this guide are unverified on Windows 11.
