#!/bin/bash
# ============================================================
# ABCare OmniFlow — Secret Check
# Run before every git push. Exit code 1 means do not push.
# Usage: bash scripts/check-secrets.sh
#
# Checks only files git tracks or would add. Ignored files such as
# .env are safe on disk. Matching values are never printed.
# ============================================================
set -eo pipefail
cd "$( dirname "${BASH_SOURCE[0]}" )/.."
git rev-parse --git-dir >/dev/null

RED='\033[0;31m'; YELLOW='\033[1;33m'; GREEN='\033[0;32m'; NC='\033[0m'
ERRORS=0
WARNINGS=0

# report <error|warning> <title> <findings>
report() {
  if [ -z "$3" ]; then
    echo -e "${GREEN}✓  $2: none${NC}"
  elif [ "$1" = error ]; then
    echo -e "${RED}✗  $2:${NC}"; sed 's/^/     /' <<< "$3"; ERRORS=$((ERRORS + 1))
  else
    echo -e "${YELLOW}⚠  $2:${NC}"; sed 's/^/     /' <<< "$3"; WARNINGS=$((WARNINGS + 1))
  fi
}

# File names matching a pattern
files() { git ls-files -co --exclude-standard | sort -u | grep -Ei "$1" || true; }

# Locations (file:line) whose content matches a pattern.
# A failed search is reported as a finding, never as a clean result.
content() {
  local out status=0
  out=$(git grep --untracked -InE -e "$1" -- . ':!package-lock.json' "${@:2}") || status=$?
  if [ "$status" -gt 1 ]; then echo "SEARCH FAILED (git grep exit $status)"; return 0; fi
  if [ -n "$out" ]; then cut -d: -f1,2 <<< "$out"; fi
}

echo "ABCare OmniFlow — Secret Check"
echo ""

if ! git check-ignore -q .env; then report error "Missing from .gitignore" ".env"; fi

report error "Environment files"  "$(files '(^|/)\.env(\..*)?$' | grep -v '\.env\.example$' || true)"
report error "Credential files"   "$(files '(credentials?.*\.json|client_secret.*|secrets?\.json|token\.json|auth\.json|service-account.*\.json|\.(pem|key|p12|pfx))$')"
report error "Patient uploads and backups" "$(files '^(uploads|backups)/|\.(dump|sql\.gz|tar\.gz)$')"
report error "SQL files outside database/" "$(files '\.sql$' | grep -vE '^(database|supabase)/' || true)"
report error "Private keys"       "$(content '-----BEGIN [A-Z ]*PRIVATE KEY-----' ':!scripts/check-secrets.sh')"
report error "Google API keys"    "$(content 'AIza[0-9A-Za-z_-]{35}')"
report error "Google OAuth secrets" "$(content 'GOCSPX-[0-9A-Za-z_-]{20,}')"
report error "Hardcoded JWT or session secrets" "$(content '(JWT|SESSION)_SECRET.*[=:].*[a-f0-9]{32,}')"
report warning "Possible API keys" "$(content "api[_-]?key['\"]?[[:space:]]*[=:][[:space:]]*['\"][A-Za-z0-9]{20,}")"
report warning "Personal email addresses" "$(content '[A-Za-z0-9._%+-]+@(gmail|yahoo|hotmail|outlook)\.com' ':!.env.example')"
report warning "Files over 1 MB"  "$(git ls-files -coz --exclude-standard | xargs -0 -I{} find {} -maxdepth 0 -type f -size +1024k 2>/dev/null || true)"

echo ""
echo "Staged for commit:"
git diff --cached --name-only | sed 's/^/     /'
echo ""

if [ "$ERRORS" -gt 0 ]; then
  echo -e "${RED}✗  $ERRORS error(s), $WARNINGS warning(s). Do not push.${NC}"
  exit 1
fi
echo -e "${GREEN}✓  No errors, $WARNINGS warning(s).${NC}"
