#!/bin/bash
# ============================================================
# ABCare OmniFlow — Management Script
# Single entry point for setup, Docker, local dev and backups.
# Usage: bash manage.sh help
#
# Safety rule: this script never kills a process by port or by name.
# It only stops its own Docker project and the dev process it started.
# ============================================================
set -eo pipefail

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd -P )"
ENV_FILE="$SCRIPT_DIR/.env"
BACKUP_DIR="$SCRIPT_DIR/backups"
PID_FILE="$SCRIPT_DIR/.webapp_pid"
DEV_LOG="$SCRIPT_DIR/.webapp_dev.log"
KEEP_DAYS=7
IMAGE_FILE="$SCRIPT_DIR/abccare-images.tar.gz"

ok()   { echo -e "${GREEN}✓  $1${NC}"; }
warn() { echo -e "${YELLOW}⚠  $1${NC}"; }
info() { echo -e "${CYAN}   $1${NC}"; }
die()  { echo -e "${RED}✗  $1${NC}" >&2; exit 1; }

banner() {
  local line="━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo -e "${BOLD}${CYAN}${line}\n   ABCare OmniFlow — $1\n${line}${NC}"
}

# ── Shared helpers ─────────────────────────────────────────────────────────

# Read one value from .env. Prints nothing if the file or key is missing.
env_value() {
  [ -f "$ENV_FILE" ] || return 0
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | tr -d "\"'\r" | sed 's/[[:space:]]*\(#.*\)\{0,1\}$//'
}

APP_PORT="${APP_PORT:-$(env_value APP_PORT)}"
APP_PORT="${APP_PORT:-3100}"
APP_URL="http://localhost:${APP_PORT}"

# Docker Compose, always run against this project's compose file.
dc() {
  if docker compose version &>/dev/null; then
    docker compose -f "$SCRIPT_DIR/docker-compose.yml" "$@"
  elif command -v docker-compose &>/dev/null; then
    docker-compose -f "$SCRIPT_DIR/docker-compose.yml" "$@"
  else
    die "Docker Compose not found. Install Docker first: https://docs.docker.com/get-docker/"
  fi
}

service_running() {
  [ -n "$(dc ps --status running -q "$1" 2>/dev/null)" ]
}

port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

require_free_port() {
  if port_in_use "$APP_PORT"; then
    die "Port $APP_PORT is used by another program. Nothing was stopped. Set a free APP_PORT in .env and try again."
  fi
}

new_secret() {
  openssl rand -hex 32 2>/dev/null || od -An -tx1 -N32 /dev/urandom | tr -d ' \n'
}

# Create .env with random secrets on first use. Never changes an existing file.
ensure_env() {
  if [ -f "$ENV_FILE" ]; then return 0; fi
  (
    umask 077
    sed -e "s/CHANGE_ME_generate_a_random_64_char_hex_string/$(new_secret)/" \
        -e "s/CHANGE_ME_generate_another_random_64_char_hex_string/$(new_secret)/" \
        "$SCRIPT_DIR/.env.example" > "$ENV_FILE"
  )
  ok ".env created with random secrets"
  warn "Edit .env to add email, SMS and Google OAuth settings"
}

wait_healthy() {
  info "Waiting for the app to be ready..."
  for _ in {1..60}; do
    if curl -sf -m 3 "$APP_URL/api/health" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

# One value for the current app files. It changes when any of them changes.
source_id() {
  (cd "$SCRIPT_DIR" && find Dockerfile package.json package-lock.json tsconfig.json vite.config.ts \
    index.html server.ts src public -type f -exec cksum {} + | LC_ALL=C sort | cksum | tr ' ' '-')
}

# The image carries the source_id it was built from, see docker-compose.yml.
image_current() {
  [ "$(docker image inspect abccare-app:latest --format '{{index .Config.Labels "abccare.source"}}' 2>/dev/null)" = "$(source_id)" ]
}

build_app() {
  ABCCARE_SOURCE="$(source_id)" dc build "$@" app
}

# Build only when the image is missing or older than the app files.
ensure_image() {
  if image_current; then ok "App image is up to date"; return 0; fi
  info "The app image is missing or older than the app files. Building (may take several minutes)..."
  build_app || die "Build failed. Nothing was started."
}

# Accounts without their own password get a random temporary one, shown once. Does nothing otherwise.
first_passwords() {
  dc exec -T app node build/first-passwords.js || warn "The first passwords were not set. Try again: bash manage.sh first-passwords"
}

print_ready() {
  echo ""
  ok "ABCare OmniFlow is ready"
  echo -e "   ${BOLD}Open in browser:${NC}  $APP_URL"
  echo -e "   ${BOLD}Stop:${NC}             bash manage.sh $1"
  echo -e "   ${BOLD}Logs:${NC}             $2"
  echo ""
}

# ── Docker commands ────────────────────────────────────────────────────────

cmd_setup() {
  banner "First-time setup"
  dc version >/dev/null || die "Docker is not available"
  ensure_env
  cmd_start
}

cmd_start() {
  banner "Starting"
  ensure_env
  if ! service_running app; then require_free_port; fi
  ensure_image
  dc up -d
  wait_healthy || die "App did not start in time. Check: bash manage.sh logs"
  print_ready stop "bash manage.sh logs"
  first_passwords
}

cmd_stop() {
  dc down
  ok "All services stopped"
}

cmd_status() {
  echo "=== Container Status ==="
  dc ps
  echo ""
  echo "=== Health Check ==="
  if curl -sf -m 5 "$APP_URL/api/health"; then
    echo ""; ok "App is healthy ($APP_URL)"
  else
    echo -e "${RED}✗  App is not responding on $APP_URL${NC}"
  fi

  echo ""
  echo "=== Disk Usage ==="
  local used avail total summary
  read -r total avail used < <(df -hP "$SCRIPT_DIR" | awk 'NR==2 {sub("%","",$5); print $2, $4, $5}')
  summary="Disk: ${used}% used (${avail} free of ${total})"
  if   [ "$used" -ge 90 ]; then echo -e "${RED}✗  ${summary} — CRITICAL: clean up now!${NC}"
  elif [ "$used" -ge 75 ]; then warn "${summary} — consider cleaning old backups"
  else ok "$summary"
  fi

  echo ""
  echo "=== Backup Status ==="
  local latest
  latest=$(find "$BACKUP_DIR" -maxdepth 1 -name 'db_*.sql.gz' 2>/dev/null | sort | tail -1)
  if [ -n "$latest" ]; then
    ok "Latest backup: $(basename "$latest") ($(du -h "$latest" | cut -f1))"
    echo "   Database backups stored: $(find "$BACKUP_DIR" -maxdepth 1 -name 'db_*.sql.gz' | wc -l)"
  else
    warn "No backups found. Run: bash manage.sh backup"
  fi
}

cmd_update() {
  git -C "$SCRIPT_DIR" pull --ff-only origin "$(git -C "$SCRIPT_DIR" branch --show-current)"
  # exec: run the updated copy of this script, not the one already loaded
  exec bash "$SCRIPT_DIR/manage.sh" rebuild
}

cmd_rebuild() {
  build_app
  dc down
  cmd_start
}

# ── Copy the app to another PC without building there ──────────────────────

cmd_image_save() {
  docker image inspect abccare-app:latest &>/dev/null || die "App image not found. Run: bash manage.sh build"
  docker image inspect postgres:15-alpine &>/dev/null || docker pull postgres:15-alpine
  info "Saving images..."
  trap 'rm -f "$IMAGE_FILE.partial"' EXIT
  docker save abccare-app:latest postgres:15-alpine | gzip > "$IMAGE_FILE.partial"
  mv "$IMAGE_FILE.partial" "$IMAGE_FILE"
  ok "Saved: $IMAGE_FILE ($(du -h "$IMAGE_FILE" | cut -f1))"
  echo "   Copy this file into the project folder on the other PC, then run there:"
  echo "   bash manage.sh image-load"
}

cmd_image_load() {
  local file="${1:-$IMAGE_FILE}"
  [ -f "$file" ] || die "File not found: $file"
  gzip -t "$file" || die "Image file is damaged. Copy it again."
  gzip -dc "$file" | docker load
  ok "Images loaded. Run: bash manage.sh setup"
}

# ── Backup and restore ─────────────────────────────────────────────────────

# Copy files into an ABCBACKUP folder on a mounted USB drive, if there is one.
copy_to_usb() {
  local dir
  for dir in /media/*/ABCBACKUP /media/*/abcbackup /media/*/*/ABCBACKUP /media/*/*/abcbackup \
             /mnt/*/ABCBACKUP /mnt/*/abcbackup /mnt/ABCBACKUP; do
    if [ -d "$dir" ]; then
      if cp "$@" "$dir/"; then ok "Copied to USB: $dir"
      else warn "USB copy failed — check drive space and permissions"; fi
      return 0
    fi
  done
  warn "No USB backup drive found. Create a folder named ABCBACKUP on the drive and plug it in."
}

cmd_backup() {
  service_running postgres || die "PostgreSQL container is not running. Start the app first."
  umask 077   # backups contain patient data
  mkdir -p "$BACKUP_DIR"
  local stamp db uploads
  stamp=$(date +%Y%m%d_%H%M%S)
  db="$BACKUP_DIR/db_${stamp}.sql.gz"
  uploads="$BACKUP_DIR/uploads_${stamp}.tar.gz"
  # Write to .partial first so a failed backup never looks like a good one
  trap 'rm -f "$BACKUP_DIR"/*.partial' EXIT

  info "Backing up database..."
  dc exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "$db.partial" \
    || die "Database backup failed"
  mv "$db.partial" "$db"
  ok "Database: backups/$(basename "$db") ($(du -h "$db" | cut -f1))"

  # Uploads live in a Docker volume, not in the project folder
  info "Backing up patient files..."
  dc cp app:/app/uploads - | gzip > "$uploads.partial" || die "Patient files backup failed"
  mv "$uploads.partial" "$uploads"
  ok "Patient files: backups/$(basename "$uploads") ($(du -h "$uploads" | cut -f1))"

  copy_to_usb "$db" "$uploads"

  if [ "${1:-}" = "--prune" ]; then
    find "$BACKUP_DIR" -maxdepth 1 \( -name 'db_*.sql.gz' -o -name 'uploads_*.tar.gz' \) \
      -mtime +"$KEEP_DAYS" -delete
  fi
  ok "Backup complete"
}

cmd_backup_list() {
  if [ -z "$(find "$BACKUP_DIR" -maxdepth 1 -name '*.gz' 2>/dev/null)" ]; then
    warn "No backups found. Run: bash manage.sh backup"
    return 0
  fi
  echo -e "${BOLD}Backups in $BACKUP_DIR:${NC}"
  (cd "$BACKUP_DIR" && du -h -- *.gz)
  echo "Total size: $(du -sh "$BACKUP_DIR" | cut -f1)"
}

cmd_backup_setup() {
  command -v crontab >/dev/null || die "crontab not found. Install cron first."
  mkdir -p "$BACKUP_DIR"
  local line
  line="0 2 * * * /bin/bash '$SCRIPT_DIR/manage.sh' backup --prune >> '$BACKUP_DIR/backup.log' 2>&1 # abccare-backup"
  # Replace any earlier abccare-backup entry, keep every other cron job
  { crontab -l 2>/dev/null | grep -v 'abccare-backup' || true; echo "$line"; } | crontab -
  ok "Daily backup scheduled at 2:00 AM"
  echo "   Location:  $BACKUP_DIR"
  echo "   Retention: $KEEP_DAYS days"
  echo "   Log:       $BACKUP_DIR/backup.log"
}

confirm_replace() {
  warn "This will REPLACE the current $1 with: $(basename "$2")"
  local answer
  read -r -p "   Type YES to confirm: " answer
  [ "$answer" = "YES" ] || { echo "Restore cancelled."; exit 0; }
}

cmd_restore() {
  local file="${1:-}"
  if [ -z "$file" ]; then
    echo "Usage: bash manage.sh restore backups/<db_... or uploads_... file>"
    cmd_backup_list
    exit 1
  fi
  [ -f "$file" ] || file="$SCRIPT_DIR/$file"
  [ -f "$file" ] || die "File not found: $file"
  # Check the whole archive before touching current data
  if [[ "$file" == *.gz ]]; then gzip -t "$file" || die "Backup file is damaged. Nothing was changed."; fi

  case "$(basename "$file")" in
    *.tar.gz)
      confirm_replace "patient files" "$file"
      service_running app || die "App container is not running. Start the app first."
      dc exec -T app sh -c 'find /app/uploads -mindepth 1 -delete'
      dc exec -T app tar -xzf - -C /app < "$file"
      ok "Patient files restored"
      ;;
    *.sql.gz|*.sql)
      confirm_replace "database" "$file"
      dc up -d --wait postgres
      dc stop app
      # One transaction: if any statement fails, the current data is kept
      {
        echo 'DROP SCHEMA public CASCADE;'
        echo 'CREATE SCHEMA public AUTHORIZATION pg_database_owner;'
        echo 'GRANT USAGE ON SCHEMA public TO PUBLIC;'
        if [[ "$file" == *.gz ]]; then gzip -dc "$file"; else cat "$file"; fi
      } | dc exec -T postgres sh -c \
          'psql -q -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" "$POSTGRES_DB"' >/dev/null \
        || die "Restore failed. The previous data was kept. Start the app again: bash manage.sh start"
      ok "Database restored"
      cmd_start
      ;;
    *) die "Unknown backup type. Expected .sql, .sql.gz or .tar.gz" ;;
  esac
}

# For a superadmin who lost the phone. Other accounts are reset in the Admin Panel.
cmd_reset_mfa() {
  local email="${1:-}" result
  [ -n "$email" ] || die "Usage: bash manage.sh reset-mfa <email>"
  service_running postgres || die "The database is not running. Run: bash manage.sh start"
  result=$(echo "UPDATE admin_users SET mfa_enabled = FALSE, mfa_secret = NULL, mfa_secret_temp = NULL, mfa_skipped = FALSE WHERE email = lower(:'email') RETURNING email;" \
    | dc exec -T postgres sh -c 'psql -qtA -v ON_ERROR_STOP=1 -v email="$1" -U "$POSTGRES_USER" "$POSTGRES_DB"' _ "$email") \
    || die "Reset failed"
  [ -n "$result" ] || die "No account with email $email"
  ok "Authenticator reset for $result. The next sign in asks again whether to use one."
}

# For a superadmin who is locked out. Other accounts are unlocked in the Admin Panel.
cmd_unlock() {
  local email="${1:-}" result
  [ -n "$email" ] || die "Usage: bash manage.sh unlock <email>"
  service_running postgres || die "The database is not running. Run: bash manage.sh start"
  result=$(echo "UPDATE admin_users SET failed_login_attempts = 0, locked_until = NULL WHERE email = lower(:'email') RETURNING email;" \
    | dc exec -T postgres sh -c 'psql -qtA -v ON_ERROR_STOP=1 -v email="$1" -U "$POSTGRES_USER" "$POSTGRES_DB"' _ "$email") \
    || die "Unlock failed"
  [ -n "$result" ] || die "No account with email $email"
  ok "$result can sign in again"
}

# For a superadmin who forgot the password. Other accounts get one in the Admin Panel.
cmd_reset_password() {
  local email="${1:-}" password result
  [ -n "$email" ] || die "Usage: bash manage.sh reset-password <email>"
  service_running postgres || die "The database is not running. Run: bash manage.sh start"
  password="$(head -c 300 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | cut -c1-12)-Aa1"
  # The password goes through standard input, so it does not show in the process list
  result=$(printf '%s\n' "\\set password '$password'" \
    "UPDATE admin_users SET password_hash = crypt(:'password', gen_salt('bf', 12)), password_must_change = TRUE, password_changed_at = NOW(), session_version = session_version + 1, failed_login_attempts = 0, locked_until = NULL WHERE email = lower(:'email') RETURNING email;" \
    | dc exec -T postgres sh -c 'psql -qtA -v ON_ERROR_STOP=1 -v email="$1" -U "$POSTGRES_USER" "$POSTGRES_DB"' _ "$email") \
    || die "Reset failed"
  [ -n "$result" ] || die "No account with email $email"
  ok "Temporary password for $result: $password"
  info "The next sign in asks for a new password."
}

# ── Local development (Supabase + npm run dev) ─────────────────────────────

# True only if the saved PID is a process group started from this folder.
# Guards against a reused PID that now belongs to another program.
dev_running() {
  local pid
  [ -f "$PID_FILE" ] || return 1
  pid=$(cat "$PID_FILE")
  [[ "$pid" =~ ^[1-9][0-9]+$ ]] || return 1
  [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$SCRIPT_DIR" ] || return 1
  [ "$(ps -o pgid= -p "$pid" | tr -d ' ')" = "$pid" ]
}

cmd_dev() {
  banner "Local development"
  if dev_running; then
    ok "Already running: $APP_URL"
    return 0
  fi
  rm -f "$PID_FILE"
  require_free_port
  command -v setsid >/dev/null || die "setsid not found. The dev command needs Linux."
  [ -d "$SCRIPT_DIR/node_modules" ] || die "Dependencies missing. Run: npm install"
  [ -f "$ENV_FILE" ] || die ".env missing. Run: cp .env.example .env"

  if ! port_in_use 54322; then
    command -v supabase >/dev/null || die "Supabase CLI not found: https://supabase.com/docs/guides/cli"
    info "Starting Supabase..."
    (cd "$SCRIPT_DIR" && supabase start) || die "Supabase failed to start"
  fi
  ok "Database port 54322 is open"

  cd "$SCRIPT_DIR"
  export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
  export PORT="$APP_PORT"
  # setsid gives the app its own process group, so dev-stop can end exactly this one
  setsid nohup npm run dev > "$DEV_LOG" 2>&1 < /dev/null &
  echo $! > "$PID_FILE"

  if ! wait_healthy; then
    cmd_dev_stop
    die "App did not respond in time. Check: $DEV_LOG"
  fi
  print_ready dev-stop "tail -f .webapp_dev.log"
}

cmd_dev_stop() {
  if dev_running; then
    local pid
    pid=$(cat "$PID_FILE")
    kill -TERM -- "-$pid"
    for _ in {1..10}; do
      kill -0 -- "-$pid" 2>/dev/null || break
      sleep 0.5
    done
    if kill -0 -- "-$pid" 2>/dev/null; then kill -KILL -- "-$pid" 2>/dev/null || true; fi
    ok "Dev app stopped"
  else
    warn "No dev app started by this script is running"
  fi
  rm -f "$PID_FILE"

  if [ "${1:-}" = "--all" ]; then
    (cd "$SCRIPT_DIR" && supabase stop)
    ok "Supabase stopped (data kept)"
  fi
}

cmd_help() {
  cat <<HELP

ABCare OmniFlow — Management Script
Usage: bash manage.sh <command>

Docker:
  setup            First-time setup: create .env, build and start
  start            Start all services. Builds the app first if its files changed
  stop             Stop all services (data is kept)
  restart          Stop, then start
  status           Show containers, health, disk and backups
  logs             Follow app logs (Ctrl+C to exit)
  build            Rebuild the app image without cache
  rebuild          Rebuild the app image and restart
  update           git pull, rebuild and restart

Slow PCs (build on a fast PC, copy the result):
  image-save       Save the built images to abccare-images.tar.gz
  image-load       Load abccare-images.tar.gz on the other PC

Backups:
  backup           Back up the database and patient files
  backup-list      List saved backups
  backup-setup     Schedule a daily backup at 2:00 AM
  restore <file>   Restore a database or patient files backup

Local development (Linux):
  dev              Start Supabase and the app
  dev-stop         Stop the app started by dev
  dev-stop --all   Also stop Supabase

Other:
  reset-mfa <email>  Remove a lost authenticator from an account
  unlock <email>     Unlock an account after 5 wrong passwords
  reset-password <email>  Set a temporary password for an account
  first-passwords  Give new accounts a random temporary password. Start does this too
  security         Check for secrets before a git push

HELP
}

case "${1:-help}" in
  setup)          cmd_setup ;;
  start)          cmd_start ;;
  stop)           cmd_stop ;;
  restart)        cmd_stop; cmd_start ;;
  status)         cmd_status ;;
  logs)           dc logs -f --tail=100 app ;;
  build)          build_app --no-cache; ok "Build complete. Run: bash manage.sh restart" ;;
  rebuild)        cmd_rebuild ;;
  update)         cmd_update ;;
  image-save)     cmd_image_save ;;
  image-load)     cmd_image_load "${2:-}" ;;
  backup)         cmd_backup "${2:-}" ;;
  backup-list)    cmd_backup_list ;;
  backup-setup)   cmd_backup_setup ;;
  restore)        cmd_restore "${2:-}" ;;
  dev)            cmd_dev ;;
  dev-stop)       cmd_dev_stop "${2:-}" ;;
  reset-mfa)      cmd_reset_mfa "${2:-}" ;;
  unlock)         cmd_unlock "${2:-}" ;;
  reset-password) cmd_reset_password "${2:-}" ;;
  first-passwords) first_passwords ;;
  security)       exec bash "$SCRIPT_DIR/scripts/check-secrets.sh" ;;
  help|-h|--help) cmd_help ;;
  *)              cmd_help; die "Unknown command: $1" ;;
esac
