#!/bin/bash
# ============================================================
# ABCare: address and HTTPS for the clinic network
# Run on the Ubuntu server PC, after scripts/deploy-ubuntu-server.sh.
# The deploy script runs it by itself for an address that ends in .internal.
#
#   sudo bash scripts/setup-local-dns.sh            Set up, or repair
#   sudo bash scripts/setup-local-dns.sh --renew    Renew the certificate when it is close to its end
#   sudo bash scripts/setup-local-dns.sh --undo     Remove the DNS and HTTPS setup
#
# Safe to run again. It keeps the clinic certificate, so devices do not have to trust it twice.
# Guide for the router and the devices: docs/local-dns.md
# ============================================================
set -euo pipefail

CLINIC_HOST="${CLINIC_HOST:-abccare.internal}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
CERT_DIR=/etc/abccare/certs
DNS_FILE=/etc/dnsmasq.d/abccare.conf
SITE=/etc/nginx/sites-available/abccare
RENEW_FILE=/etc/cron.weekly/abccare-certificate
SERVER_DAYS=800   # iPhone and iPad refuse more than 825
RENEW_DAYS=60

ok()   { echo "[OK] $1"; }
info() { echo "[..] $1"; }
warn() { echo "[!]  $1"; }
die()  { echo "[X]  $1" >&2; exit 1; }

[ "$EUID" -eq 0 ] || die "Run as root: sudo bash scripts/setup-local-dns.sh"
[[ "$CLINIC_HOST" =~ ^[a-z0-9-]+\.internal$ ]] || die "The address must end in .internal, such as abccare.internal"

# ── Certificates ───────────────────────────────────────────────────────────
# The clinic certificate (ca.crt) is trusted once on each device. It can only sign $CLINIC_HOST,
# so its key cannot be used to imitate other websites.
make_ca() {
  if [ -f "$CERT_DIR/ca.key" ] && [ -f "$CERT_DIR/ca.crt" ]; then ok "The clinic certificate is kept"; return; fi
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 3650 -keyout "$CERT_DIR/ca.key" -out "$CERT_DIR/ca.crt" \
    -subj "/CN=ABCare Clinic Certificate" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "nameConstraints=critical,permitted;DNS:$CLINIC_HOST" 2>/dev/null || die "The clinic certificate was not created"
  ok "Clinic certificate created"
}

make_server_cert() {
  local work
  work=$(mktemp -d)
  openssl req -newkey rsa:2048 -nodes -keyout "$work/server.key" -out "$work/server.csr" -subj "/CN=$CLINIC_HOST" 2>/dev/null
  printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:%s\n' "$CLINIC_HOST" > "$work/ext"
  openssl x509 -req -sha256 -days "$SERVER_DAYS" -in "$work/server.csr" -CA "$CERT_DIR/ca.crt" -CAkey "$CERT_DIR/ca.key" \
    -set_serial "0x$(openssl rand -hex 16)" -extfile "$work/ext" -out "$work/server.crt" 2>/dev/null || { rm -rf "$work"; die "The server certificate was not created"; }
  install -m 600 "$work/server.key" "$CERT_DIR/server.key"
  install -m 644 "$work/server.crt" "$CERT_DIR/server.crt"
  rm -rf "$work"
  ok "Server certificate created for $CLINIC_HOST, valid for $SERVER_DAYS days"
}

server_cert_good() {
  [ -f "$CERT_DIR/server.crt" ] && [ -f "$CERT_DIR/server.key" ] \
    && openssl x509 -in "$CERT_DIR/server.crt" -noout -checkend $((RENEW_DAYS * 86400)) >/dev/null \
    && openssl verify -CAfile "$CERT_DIR/ca.crt" -verify_hostname "$CLINIC_HOST" "$CERT_DIR/server.crt" >/dev/null 2>&1
}

if [ "${1:-}" = "--renew" ]; then
  [ -f "$CERT_DIR/ca.key" ] || die "There is no clinic certificate. Run the setup first."
  if server_cert_good; then exit 0; fi
  make_server_cert
  nginx -t 2>/dev/null && systemctl reload nginx
  exit 0
fi

if [ "${1:-}" = "--undo" ]; then
  rm -f "$DNS_FILE" "$RENEW_FILE" /etc/nginx/sites-enabled/abccare
  sed -i '/# abccare$/d' /etc/hosts
  systemctl restart dnsmasq || true
  systemctl reload nginx || true
  ok "Removed. Set the DNS server in the router back to automatic, or devices will have no internet."
  info "Kept: $CERT_DIR, $SITE and the firewall rules. The app itself still runs on this PC."
  exit 0
fi
[ $# -eq 0 ] || die "Unknown option: $1"

# ── Checks before any change ───────────────────────────────────────────────
command -v nginx >/dev/null || die "Nginx is not installed. Run scripts/deploy-ubuntu-server.sh first."
[ -f "$APP_DIR/.env" ] || die "$APP_DIR/.env is missing. Run scripts/deploy-ubuntu-server.sh first."
if [ -f "$SITE" ] && grep -q letsencrypt "$SITE"; then die "This server already uses a public domain with HTTPS. Nothing was changed."; fi

LAN_IF="${LAN_IF:-$(ip -4 route show default | awk '{for (i = 1; i < NF; i++) if ($i == "dev") {print $(i + 1); exit}}')}"
[ -n "$LAN_IF" ] || die "No network found. Connect the server to the clinic network and try again."
LAN_CIDR=$(ip -o -4 addr show dev "$LAN_IF" scope global | awk '{print $4; exit}')
SERVER_IP="${LAN_CIDR%/*}"
[ -n "$SERVER_IP" ] || die "The network connection $LAN_IF has no IP address."
LAN_NET=$(ip -4 route show dev "$LAN_IF" proto kernel scope link | awk '{print $1; exit}')
[ -n "$LAN_NET" ] || die "The range of the clinic network was not found."
APP_PORT=$(sed -n 's/^APP_PORT=\([0-9]*\).*/\1/p' "$APP_DIR/.env" | tail -1)
APP_PORT="${APP_PORT:-3100}"
info "Server $SERVER_IP on $LAN_IF, clinic network $LAN_NET, address https://$CLINIC_HOST"

# ── DNS ────────────────────────────────────────────────────────────────────
# Written before the install, so dnsmasq never starts with settings that clash with the DNS of Ubuntu.
# It listens on the clinic network only. The server PC itself keeps its own DNS.
mkdir -p /etc/dnsmasq.d
cat > "$DNS_FILE" <<CONF
# Made by scripts/setup-local-dns.sh
listen-address=$SERVER_IP
bind-dynamic
# $CLINIC_HOST is this server. Everything else goes to public DNS.
address=/$CLINIC_HOST/$SERVER_IP
local=/$CLINIC_HOST/
no-resolv
server=1.1.1.1
server=8.8.8.8
domain-needed
bogus-priv
cache-size=1000
CONF
# cron renews the certificate
if ! command -v dnsmasq >/dev/null || ! command -v dig >/dev/null || ! command -v crontab >/dev/null; then
  info "Installing dnsmasq..."
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq dnsmasq dnsutils cron >/dev/null
fi
dnsmasq --test 2>/dev/null || die "The DNS settings are not valid. Check $DNS_FILE and /etc/dnsmasq.conf"
systemctl enable dnsmasq >/dev/null 2>&1
systemctl restart dnsmasq || die "dnsmasq did not start. Check: journalctl -u dnsmasq"
sed -i '/# abccare$/d' /etc/hosts
echo "$SERVER_IP $CLINIC_HOST # abccare" >> /etc/hosts
ok "DNS answers for $CLINIC_HOST"

# ── HTTPS ──────────────────────────────────────────────────────────────────
umask 077
mkdir -p "$CERT_DIR"
make_ca
if server_cert_good; then ok "The server certificate is kept"; else make_server_cert; fi
umask 022
# Only the public part is offered for download
install -d -m 755 /var/www/abccare
install -m 644 "$CERT_DIR/ca.crt" /var/www/abccare/abccare-ca.crt

cat > "$SITE" <<CONF
# Made by scripts/setup-local-dns.sh
server {
    listen 80;
    server_name $CLINIC_HOST $SERVER_IP;
    # New devices get the clinic certificate here, before HTTPS works on them
    location = /abccare-ca.crt {
        root /var/www/abccare;
        types { application/x-x509-ca-cert crt; }
    }
    location / { return 301 https://$CLINIC_HOST\$request_uri; }
}
server {
    listen 443 ssl;
    server_name $CLINIC_HOST;
    ssl_certificate     $CERT_DIR/server.crt;
    ssl_certificate_key $CERT_DIR/server.key;
    ssl_protocols TLSv1.2 TLSv1.3;
    client_max_body_size 50M;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        # Replaces what the browser sent, so an address cannot be made up
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 300s;
    }
}
CONF
ln -sf "$SITE" /etc/nginx/sites-enabled/abccare
rm -f /etc/nginx/sites-enabled/default
nginx -t 2>/dev/null || { nginx -t; die "The Nginx settings are not valid"; }
systemctl enable nginx >/dev/null 2>&1
systemctl reload-or-restart nginx
ok "HTTPS is on"

printf '#!/bin/sh\nCLINIC_HOST=%s exec bash "%s/scripts/setup-local-dns.sh" --renew\n' "$CLINIC_HOST" "$APP_DIR" > "$RENEW_FILE"
chmod 755 "$RENEW_FILE"
ok "The server certificate is checked every week and renewed by itself"

# ── The app is reached only through Nginx ──────────────────────────────────
changed=false
set_default() {
  if grep -q "^$1=." "$APP_DIR/.env"; then return; fi
  sed -i "/^$1=/d" "$APP_DIR/.env"
  printf '\n%s=%s\n' "$1" "$2" >> "$APP_DIR/.env"
  changed=true
}
set_default APP_BIND 127.0.0.1
set_default TRUST_PROXY loopback,172.16.0.0/12
if $changed; then
  (cd "$APP_DIR" && docker compose up -d app) || die "The app did not restart. Check: docker compose logs app"
  ok "The app port is closed to the network"
fi
bind=$(sed -n 's/^APP_BIND=//p' "$APP_DIR/.env" | tail -1)
[ "$bind" = 127.0.0.1 ] || warn "APP_BIND in .env is $bind, so port $APP_PORT is open without encryption. Set it to 127.0.0.1, then run: docker compose up -d app"

# ── Firewall ───────────────────────────────────────────────────────────────
if command -v ufw >/dev/null && [[ "$(ufw status)" == *'Status: active'* ]]; then
  for rule in "53 proto udp" "53 proto tcp" "80 proto tcp" "443 proto tcp"; do
    # shellcheck disable=SC2086
    ufw allow from "$LAN_NET" to any port $rule >/dev/null
  done
  ok "Firewall: DNS and HTTPS are open for $LAN_NET"
else
  warn "The firewall is off. Turn it on with scripts/deploy-ubuntu-server.sh or ufw."
fi

# ── Test ───────────────────────────────────────────────────────────────────
answer=$(dig +short +time=3 +tries=2 @"$SERVER_IP" "$CLINIC_HOST" A | head -1)
[ "$answer" = "$SERVER_IP" ] || die "Test failed: the DNS answered '${answer:-nothing}' for $CLINIC_HOST, expected $SERVER_IP"
ok "Test: $CLINIC_HOST is $SERVER_IP"
healthy=false
for _ in {1..30}; do
  if curl -sf -m 5 --cacert "$CERT_DIR/ca.crt" "https://$CLINIC_HOST/api/health" >/dev/null; then healthy=true; break; fi
  sleep 2
done
$healthy || die "Test failed: https://$CLINIC_HOST does not answer. Check: docker compose logs app"
ok "Test: https://$CLINIC_HOST answers, with a valid certificate"

cat <<DONE

Finished. Next steps, described in docs/local-dns.md:
  1. In the router, reserve $SERVER_IP for this server.
  2. In the router, set the DNS server to $SERVER_IP.
  3. On each device, open http://$SERVER_IP/abccare-ca.crt and trust the certificate.
     Compare its SHA-256 fingerprint before you trust it:
     $(openssl x509 -in "$CERT_DIR/ca.crt" -noout -fingerprint -sha256 | cut -d= -f2)
  4. Open https://$CLINIC_HOST

DONE
