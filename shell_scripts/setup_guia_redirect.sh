#!/bin/bash
#
# setup_guia_redirect.sh
# ----------------------
# Purpose:      Retire https://mpbarbosa.com/guia_js/ now that the Guia Turístico
#               app is served at https://guia.mpbarbosa.com (setup_guia_vhost.sh).
#               Every /guia_js/... URL 301s to the same path on the subdomain,
#               except the two service-worker scripts, which get a kill-switch
#               worker so browsers that installed the old one drop it.
#               RUN THIS ON THE PROD HOST.
#
# Usage:        ./shell_scripts/setup_guia_redirect.sh            # install / refresh
#               ./shell_scripts/setup_guia_redirect.sh --remove   # undo: /guia_js/ serves 200 again
#
# Files:
#   nginx/guia-legacy-redirect.conf -> /etc/nginx/snippets/mpbarbosa-guia-redirect.conf
#   nginx/guia-legacy-sw.js         -> /var/www/guia-legacy/service-worker.js
#   and one line in the HTTPS server block of /etc/nginx/sites-available/mpbarbosa.com,
#   right after its deny-dotfiles include:
#       include /etc/nginx/snippets/mpbarbosa-guia-redirect.conf;
#
#   /var/www/guia-legacy sits outside /var/www/mpbarbosa.com, so the deploy's
#   `rsync --delete` into the web root never removes the kill switch.
#
# Prerequisites:
#   - sudo access; nginx running.
#   - https://guia.mpbarbosa.com/ already serves the app (setup_guia_vhost.sh),
#     otherwise this would redirect visitors to a dead host. Checked below.
#
# What it does:
#   1. Pre-flight: nginx, source files, the subdomain answering 200, and exactly
#      one deny-dotfiles include in the main vhost to anchor the new line.
#   2. Idempotent: exits cleanly when everything is already in place.
#   3. Backs up the main vhost, installs both files, adds the include, runs
#      `nginx -t`, and restores the backup if the test fails. Reloads only on
#      a passing test.
#   4. Verifies from this host: path- and query-preserving 301s, the bare
#      /guia_js redirect, the kill switch at both worker URLs (no-cache), the
#      apex still 200, and the subdomain still serving the real worker.
#
# Exit codes:
#   0  Success (or already configured / removed).
#   1  Pre-flight failed, nginx failed to test/reload, or verification failed.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

NEW_HOST="guia.mpbarbosa.com"
OLD_HOST="mpbarbosa.com"
MAIN_VHOST="/etc/nginx/sites-available/mpbarbosa.com"
SNIPPET_SRC="${SCRIPT_DIR}/nginx/guia-legacy-redirect.conf"
SNIPPET_DST="/etc/nginx/snippets/mpbarbosa-guia-redirect.conf"
SW_SRC="${SCRIPT_DIR}/nginx/guia-legacy-sw.js"
SW_DIR="/var/www/guia-legacy"
SW_DST="${SW_DIR}/service-worker.js"
ANCHOR="include /etc/nginx/snippets/mpbarbosa-deny-dotfiles.conf;"
INCLUDE_LINE="    include ${SNIPPET_DST};"

die() {
    echo "ERROR: $*" >&2
    exit 1
}

has_include() {
    sudo grep -Fq "include ${SNIPPET_DST};" "${MAIN_VHOST}"
}

reload_or_restore() {
    local backup="$1"
    if ! sudo nginx -t; then
        echo "==> nginx -t failed; restoring ${MAIN_VHOST}." >&2
        sudo install -m 644 "${backup}" "${MAIN_VHOST}"
        sudo nginx -t >/dev/null 2>&1 && echo "    previous configuration restored." >&2
        return 1
    fi
    sudo systemctl reload nginx
}

command -v nginx >/dev/null 2>&1 || die "nginx is not installed. Run this on the prod host."
sudo test -f "${MAIN_VHOST}" || die "${MAIN_VHOST} not found."

backup="$(mktemp)"
trap 'rm -f "${backup}"' EXIT
sudo cp "${MAIN_VHOST}" "${backup}"

# --- Undo ---------------------------------------------------------------------
if [[ "${1:-}" == "--remove" ]]; then
    if ! has_include; then
        echo "✓ Redirect not installed; nothing to remove."
        exit 0
    fi
    echo "==> Removing the include from ${MAIN_VHOST}..."
    sudo sed -i "\#include ${SNIPPET_DST};#d" "${MAIN_VHOST}"
    reload_or_restore "${backup}" || exit 1
    echo "✓ Removed. https://${OLD_HOST}/guia_js/ serves the app again."
    echo "  (${SNIPPET_DST} and ${SW_DST} are left in place, unused.)"
    exit 0
fi
[[ $# -eq 0 ]] || die "unknown argument '$1' (use --remove to undo)."

# --- Pre-flight ---------------------------------------------------------------
[[ -f "${SNIPPET_SRC}" ]] || die "${SNIPPET_SRC} not found."
[[ -f "${SW_SRC}" ]] || die "${SW_SRC} not found."
new_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "https://${NEW_HOST}/" || echo 000)"
[[ "${new_code}" == "200" ]] \
    || die "https://${NEW_HOST}/ answers ${new_code}, not 200. Install the subdomain first (setup_guia_vhost.sh)."
anchors="$(sudo grep -cF "${ANCHOR}" "${MAIN_VHOST}" || true)"
[[ "${anchors}" == "1" ]] \
    || die "expected exactly one '${ANCHOR}' in ${MAIN_VHOST} (the HTTPS block), found ${anchors}."

# --- Idempotent skip ----------------------------------------------------------
if has_include \
    && sudo cmp -s "${SNIPPET_SRC}" "${SNIPPET_DST}" \
    && sudo cmp -s "${SW_SRC}" "${SW_DST}"; then
    echo "✓ Redirect already configured: https://${OLD_HOST}/guia_js/ -> https://${NEW_HOST}/"
    exit 0
fi

# --- Install, test, restore on failure ----------------------------------------
echo "==> Installing kill-switch worker at ${SW_DST}..."
sudo install -d -m 755 "${SW_DIR}"
sudo install -m 644 "${SW_SRC}" "${SW_DST}"

echo "==> Installing ${SNIPPET_DST}..."
sudo install -m 644 "${SNIPPET_SRC}" "${SNIPPET_DST}"

if ! has_include; then
    echo "==> Adding the include to ${MAIN_VHOST}..."
    sudo sed -i "\#${ANCHOR}#a\\
${INCLUDE_LINE}" "${MAIN_VHOST}"
fi
reload_or_restore "${backup}" || exit 1

# --- Verify -------------------------------------------------------------------
echo "==> Verifying..."
# reload returns before the new workers take over; wait for the redirect.
for _ in $(seq 1 15); do
    [[ "$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 "https://${OLD_HOST}/guia_js/" || true)" == "301" ]] && break
    sleep 1
done

failed=0
expect_redirect() {
    local url="$1" want="$2" code target
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "${url}" || echo 000)"
    target="$(curl -sS -o /dev/null -w '%{redirect_url}' --max-time 15 "${url}" || true)"
    if [[ "${code}" == "301" && "${target}" == "${want}" ]]; then
        echo "    ${url} -> 301 ${target}"
    else
        echo "    FAIL: ${url} -> ${code} '${target}', expected 301 ${want}" >&2
        failed=1
    fi
}
expect_redirect "https://${OLD_HOST}/guia_js/" "https://${NEW_HOST}/"
expect_redirect "https://${OLD_HOST}/guia_js/index.html?x=1" "https://${NEW_HOST}/index.html?x=1"
expect_redirect "https://${OLD_HOST}/guia_js/v1/" "https://${NEW_HOST}/v1/"
expect_redirect "https://${OLD_HOST}/guia_js" "https://${NEW_HOST}/"

for path in /guia_js/service-worker.js /guia_js/v1/service-worker.js; do
    headers="$(curl -sS -D - -o /tmp/guia-sw-check.js --max-time 15 "https://${OLD_HOST}${path}?v=check" | tr -d '\r')"
    if grep -q '^HTTP/[0-9.]* 200' <<<"${headers}" \
        && grep -qi '^cache-control: no-cache' <<<"${headers}" \
        && grep -q 'Kill switch for the Guia Turístico service workers' /tmp/guia-sw-check.js; then
        echo "    ${path} -> 200 kill switch (no-cache)"
    else
        echo "    FAIL: ${path} is not the kill switch with no-cache" >&2
        failed=1
    fi
done
rm -f /tmp/guia-sw-check.js

apex="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "https://${OLD_HOST}/" || echo 000)"
if [[ "${apex}" == "200" ]]; then echo "    https://${OLD_HOST}/ -> 200"; else echo "    FAIL: https://${OLD_HOST}/ -> ${apex}" >&2; failed=1; fi

if curl -sS --max-time 15 "https://${NEW_HOST}/service-worker.js" | grep -q 'CACHE_NAME'; then
    echo "    https://${NEW_HOST}/service-worker.js -> the app's real worker"
else
    echo "    FAIL: https://${NEW_HOST}/service-worker.js is not the app's worker" >&2
    failed=1
fi

if [[ "${failed}" -ne 0 ]]; then
    echo "" >&2
    echo "WARNING: installed and reloaded, but verification failed. Undo with: $0 --remove" >&2
    exit 1
fi

echo ""
echo "✓ https://${OLD_HOST}/guia_js/ now 301s to https://${NEW_HOST}/ (undo: $0 --remove)"
