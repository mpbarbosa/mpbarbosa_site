#!/bin/bash
#
# setup_guia_vhost.sh
# -------------------
# Purpose:      Serve the Guia Turístico app (guia_js) at https://guia.mpbarbosa.com
#               by installing shell_scripts/nginx/guia-mpbarbosa.conf as its own
#               vhost. The vhost's root is the guia_js/ subtree of the main web
#               root, so deploys keep working unchanged.
#               RUN THIS ON THE PROD HOST.
#
#               This only adds the new host. https://mpbarbosa.com/guia_js/ keeps
#               answering 200 until a separate redirect step moves it.
#
# Usage:        ./shell_scripts/setup_guia_vhost.sh [host] [web-root]
#
#   host       Host name to serve.          Default: guia.mpbarbosa.com
#   web-root   Directory the vhost serves.  Default: /var/www/mpbarbosa.com/guia_js
#
#   Both must match shell_scripts/nginx/guia-mpbarbosa.conf; the script refuses
#   to install if they do not.
#
# Prerequisites:
#   - sudo access; nginx running.
#   - <host> resolves to this server (A record, DNS only, in Cloudflare).
#   - certbot lineage named <host> exists and covers <host>
#     (guia_js/scripts/issue-cert.sh creates it).
#   - <web-root>/index.html exists (the app has been deployed at least once).
#
# What it does:
#   1. Pre-flight: nginx, conf file, DNS, certificate, web root, and that the
#      conf file names the same host and root.
#   2. Refuses if another enabled vhost already claims <host>.
#   3. Idempotent: exits cleanly when the installed vhost matches the conf file.
#   4. Installs, runs `nginx -t`, and rolls back (restores the previous file or
#      removes the new one) if the test fails. Reloads only on a passing test.
#   5. Verifies: HTTPS 200 serving the app, HTTP 301 to HTTPS, no-cache on
#      index.html, and `certbot renew --dry-run` for <host> so the port-80
#      redirect is known not to break renewal.
#
# Exit codes:
#   0  Success (or already configured).
#   1  Pre-flight failed, nginx test/reload failed, or verification failed.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

HOST="${1:-guia.mpbarbosa.com}"
WEB_ROOT="${2:-/var/www/mpbarbosa.com/guia_js}"

CONF_SRC="${SCRIPT_DIR}/nginx/guia-mpbarbosa.conf"
CONF_FILE="/etc/nginx/sites-available/${HOST}"
CONF_LINK="/etc/nginx/sites-enabled/${HOST}"
CERT_FULLCHAIN="/etc/letsencrypt/live/${HOST}/fullchain.pem"

die() {
    echo "ERROR: $*" >&2
    exit 1
}

# --- Pre-flight ---------------------------------------------------------------
command -v nginx >/dev/null 2>&1 || die "nginx is not installed. Run this on the prod host."
[[ -f "${CONF_SRC}" ]] || die "${CONF_SRC} not found."
grep -Eq "^[[:space:]]*server_name[[:space:]]+${HOST//./\\.};" "${CONF_SRC}" \
    || die "${CONF_SRC} does not declare 'server_name ${HOST};'."
grep -Eq "^[[:space:]]*root[[:space:]]+${WEB_ROOT//./\\.};" "${CONF_SRC}" \
    || die "${CONF_SRC} does not declare 'root ${WEB_ROOT};'."
getent ahosts "${HOST}" >/dev/null 2>&1 || die "${HOST} does not resolve."
sudo test -f "${CERT_FULLCHAIN}" \
    || die "certificate lineage '${HOST}' not found. Issue it first (guia_js/scripts/issue-cert.sh)."
sudo openssl x509 -in "${CERT_FULLCHAIN}" -noout -text 2>/dev/null | grep -Fq "DNS:${HOST}" \
    || die "certificate '${HOST}' does not cover ${HOST}."
sudo openssl x509 -in "${CERT_FULLCHAIN}" -noout -checkend 0 >/dev/null \
    || die "certificate '${HOST}' has expired."
[[ -f "${WEB_ROOT}/index.html" ]] || die "${WEB_ROOT}/index.html not found. Deploy guia_js first."

# --- Refuse to create an ambiguous server_name match --------------------------
conflicts="$(sudo grep -RlE "^[[:space:]]*server_name[^;]*[[:space:]]${HOST//./\\.}([[:space:]]|;)" \
    /etc/nginx/sites-enabled/ 2>/dev/null \
    | grep -v "/${HOST}\$" || true)"
if [[ -n "${conflicts}" ]]; then
    echo "ERROR: another enabled vhost already claims ${HOST}:" >&2
    echo "${conflicts}" | sed 's/^/  /' >&2
    exit 1
fi

# --- Idempotent skip ----------------------------------------------------------
if sudo test -L "${CONF_LINK}" && sudo cmp -s "${CONF_SRC}" "${CONF_FILE}"; then
    echo "✓ Vhost already configured: https://${HOST}/ -> ${WEB_ROOT}"
    exit 0
fi

# --- Install, test, roll back on failure --------------------------------------
backup=""
if sudo test -f "${CONF_FILE}"; then
    backup="$(mktemp)"
    sudo cp "${CONF_FILE}" "${backup}"
fi
had_link=0
sudo test -L "${CONF_LINK}" && had_link=1

echo "==> Installing ${CONF_SRC} as ${CONF_FILE} (requires sudo)..."
sudo install -m 644 "${CONF_SRC}" "${CONF_FILE}"
sudo ln -sf "${CONF_FILE}" "${CONF_LINK}"

if ! sudo nginx -t; then
    echo "==> nginx -t failed; rolling back." >&2
    if [[ -n "${backup}" ]]; then
        sudo install -m 644 "${backup}" "${CONF_FILE}"
    else
        sudo rm -f "${CONF_FILE}"
    fi
    [[ "${had_link}" -eq 1 ]] || sudo rm -f "${CONF_LINK}"
    sudo nginx -t >/dev/null 2>&1 && echo "    previous configuration restored." >&2
    exit 1
fi
[[ -n "${backup}" ]] && rm -f "${backup}"
sudo systemctl reload nginx

# --- Verify -------------------------------------------------------------------
echo "==> Verifying..."
failed=0

# `reload` returns before the new workers take over; until they do, the old
# ones still answer this host with another vhost's certificate. Wait (up to
# 15 s) for a handshake that validates against the new certificate.
for _ in $(seq 1 15); do
    curl -sS -o /dev/null --max-time 5 "https://${HOST}/" 2>/dev/null && break
    sleep 1
done

https_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "https://${HOST}/" || echo 000)"
version="$(curl -sS --max-time 15 "https://${HOST}/" | grep -oE '<meta name="version" content="[^"]*"' || true)"
if [[ "${https_code}" == "200" && -n "${version}" ]]; then
    echo "    https://${HOST}/ -> 200, ${version}"
else
    echo "    FAIL: https://${HOST}/ -> ${https_code}, version meta '${version}'" >&2
    failed=1
fi

http_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "http://${HOST}/" || echo 000)"
http_target="$(curl -sS -o /dev/null -w '%{redirect_url}' --max-time 15 "http://${HOST}/" || true)"
if [[ "${http_code}" == "301" && "${http_target}" == "https://${HOST}/" ]]; then
    echo "    http://${HOST}/ -> 301 ${http_target}"
else
    echo "    FAIL: http://${HOST}/ -> ${http_code} '${http_target}'" >&2
    failed=1
fi

cache="$(curl -sS -o /dev/null -D - --max-time 15 "https://${HOST}/index.html" \
    | tr -d '\r' | grep -i '^cache-control:' || true)"
if [[ "${cache,,}" == *"no-cache"* ]]; then
    echo "    index.html ${cache}"
else
    echo "    FAIL: index.html Cache-Control is '${cache}', expected no-cache" >&2
    failed=1
fi

if sudo certbot renew --dry-run --no-random-sleep-on-renew --cert-name "${HOST}" >/dev/null 2>&1; then
    echo "    certbot renew --dry-run --cert-name ${HOST}: ok"
else
    echo "    FAIL: certbot renew --dry-run --cert-name ${HOST} (see /var/log/letsencrypt/letsencrypt.log)" >&2
    failed=1
fi

if [[ "${failed}" -ne 0 ]]; then
    echo "" >&2
    echo "WARNING: vhost installed and nginx reloaded, but verification failed." >&2
    exit 1
fi

echo ""
echo "✓ https://${HOST}/ is live, served from ${WEB_ROOT}"
