#!/bin/bash
#
# setup_cache_control.sh
# ----------------------
# Purpose:      Give mpbarbosa.com an explicit Cache-Control on every response,
#               so a deploy actually reaches a returning visitor. RUN THIS ON
#               THE PROD HOST, as root:
#
#   AWS_PROFILE=mpb ./shell_scripts/run_on_prod_via_ssm.sh shell_scripts/setup_cache_control.sh --dry-run
#
#               Why it is needed, measured on 2026-12-01: the v1.1.38 deploy
#               landed at 01:10:27Z and a browser that had visited earlier went
#               on running the PRE-deploy scripts/v2.js -- transferSize 0 for
#               that URL while a no-store fetch of the same URL pulled 1972
#               bytes. The server sends ETag and Last-Modified and no
#               Cache-Control, so the browser applied heuristic freshness and
#               never revalidated.
#
#               TWO files, and they only work as a pair:
#                 conf.d/mpbarbosa-cache-map.conf       the rules, as a `map`
#                                                       (http context only)
#                 snippets/mpbarbosa-cache-control.conf one add_header, which
#                                                       reads the map variable
#               A vhost including the snippet without the map fails `nginx -t`
#               on an unknown variable, so this script installs both or
#               neither, under one `nginx -t` and one reload.
#
#               Both are embedded below (a test keeps each byte-identical to
#               its repo file), because run_on_prod_via_ssm.sh ships this
#               script alone. Like every nginx config here, they are NOT
#               deployed by sync_to_staging.sh: merging changes nothing until
#               this runs.
#
# Usage:        setup_cache_control.sh [--dry-run]
#
#   --dry-run   Print what would change as diffs; change nothing.
#
# What it does:
#   1. Parses every enabled vhost and finds each top-level server block that
#      serves the web root (`root /var/www/mpbarbosa.com;`). Detection and
#      editing use the same parser, so they cannot disagree. Refuses to edit a
#      server block that opens and closes on one line.
#   2. Inserts the include AFTER an existing mpbarbosa-deny-dotfiles.conf
#      include when the block has one, otherwise first in the block. The
#      snippet takes no part in location selection, so this is not about
#      precedence: deny-dotfiles' own header requires it to stay the first
#      directive of the block.
#   3. Idempotent: exits 0 when both files are installed unchanged, every such
#      block already includes the snippet, and the live site answers no-cache.
#   4. Backs up each vhost it edits, and any previous copy of either config,
#      to /root.
#   5. ONE `nginx -t`, ONE reload. Any failure restores the backups, removes a
#      file it created, and reloads.
#   6. Verifies live: the pages, the JS, the CSS and build.json answer
#      Cache-Control: no-cache; a webfont and an image answer max-age; the site
#      still serves 200; dot-paths still answer 403; and /api/ is untouched in
#      both routing and headers, compared against a probe taken BEFORE the
#      change. A failed check rolls back as well.
#
# Environment:  Defaults are the prod host. Override them only to rehearse the
#               whole run against a scratch nginx.
#   NGINX_DIR           /etc/nginx
#   WEB_ROOT            /var/www/mpbarbosa.com
#   SITE_URL            https://mpbarbosa.com
#   BACKUP_DIR          /root
#   NGINX_TEST_CMD      nginx -t
#   NGINX_RELOAD_CMD    systemctl reload nginx
#
# Exit codes:
#   0  Success, already configured, or --dry-run.
#   1  Pre-flight failed, or the change was rolled back.

set -uo pipefail

NGINX_DIR="${NGINX_DIR:-/etc/nginx}"
WEB_ROOT="${WEB_ROOT:-/var/www/mpbarbosa.com}"
WEB_ROOT="${WEB_ROOT%/}"
SITE_URL="${SITE_URL:-https://mpbarbosa.com}"
BACKUP_DIR="${BACKUP_DIR:-/root}"
NGINX_TEST_CMD="${NGINX_TEST_CMD:-nginx -t}"
NGINX_RELOAD_CMD="${NGINX_RELOAD_CMD:-systemctl reload nginx}"

SNIPPET_NAME="mpbarbosa-cache-control.conf"
SNIPPET="${NGINX_DIR}/snippets/${SNIPPET_NAME}"
INCLUDE_LINE="include ${SNIPPET};"

MAP_NAME="mpbarbosa-cache-map.conf"
MAP_FILE="${NGINX_DIR}/conf.d/${MAP_NAME}"

# A URL under the proxied app, with an extension the image rule matches. The
# defect this layout exists to avoid would route it to the static root.
API_PROBE_PATH="/api/cache-control-probe.svg"

say()  { echo "==> $*"; }
fail() { echo "ERROR: $*" >&2; exit 1; }

DRY_RUN=0
case "${1:-}" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) sed -n '2,/^$/s/^# \{0,1\}//p' "$0"; exit 0 ;;
    "") ;;
    *) echo "Usage: $0 [--dry-run]" >&2; exit 1 ;;
esac

# Byte-identical to shell_scripts/nginx/mpbarbosa-cache-control.conf
# (enforced by src/__tests__/shell_scripts.test.js).
snippet_body() {
    cat <<'SNIPPET'
# mpbarbosa-cache-control.conf
# ----------------------------
# Give every response an explicit Cache-Control. Without one a browser falls
# back to HEURISTIC freshness -- commonly 10% of the time since Last-Modified --
# and decides for itself how long to hold a file without asking again.
#
# Measured, 2026-12-01. The v1.1.38 deploy landed at 01:10:27Z. A browser that
# had visited the site earlier went on running the PRE-deploy scripts/v2.js:
# its resource timing reported transferSize 0 for that URL while a no-store
# fetch of the very same URL pulled 1972 bytes, so the tab never revalidated.
# Both features of that deploy -- the layout switcher and the footer commit
# stamp -- were invisible until a cache-bypassing reload. The server was
# sending ETag and Last-Modified and no Cache-Control at all.
#
# The value comes from $mpb_cache_control, defined in
# conf.d/mpbarbosa-cache-map.conf, which is where the rules and their reasons
# are written down. Install both files or neither: this snippet alone fails
# `nginx -t` with an unknown variable.
#
# ── Server level, so it is inherited ─────────────────────────────────────────
# add_header at server level is inherited by every location that does not set
# an add_header of its own, so this one line covers .html, the bare `/` and
# `/en/` directory indexes, /build.json, the JS and the CSS, without naming
# any of them.
#
# The corollary, and the thing to remember when editing the vhost: add_header
# does not MERGE across levels. A location that sets any add_header of its own
# drops this inherited one and has to repeat it.
#
# ── It adds no location, deliberately ────────────────────────────────────────
# An earlier version of this file carried two `location ~* \.(...)$` blocks for
# the font and image lifetimes. A regex location out-ranks a plain prefix one,
# and this vhost proxies `location /api/` to a live Node app, so those blocks
# were a routing change dressed as a header change. The extension rules live in
# the map now; the full finding is in that file's header.
#
# So the only thing this file may change is a response header. If a later edit
# puts a `location` in here, that promise is gone -- a test in
# src/__tests__/shell_scripts.test.js fails on it.
#
# ── `always` ─────────────────────────────────────────────────────────────────
# so the header is set on error responses too: a 404 held by heuristic caching
# is the same bug with a different body.
#
# ── Where it goes in the block ───────────────────────────────────────────────
# Taking no part in location selection, this snippet behaves the same wherever
# it sits. The installer still places it AFTER any mpbarbosa-deny-dotfiles.conf
# include, because that snippet's own header requires it to be the first
# directive of the block.
#
# Include it in every server block that serves the web root:
#     include /etc/nginx/snippets/mpbarbosa-cache-control.conf;
# Install / refresh with: shell_scripts/setup_cache_control.sh

add_header Cache-Control $mpb_cache_control always;
SNIPPET
}

# Byte-identical to shell_scripts/nginx/mpbarbosa-cache-map.conf
# (enforced by src/__tests__/shell_scripts.test.js).
map_body() {
    cat <<'MAPCONF'
# mpbarbosa-cache-map.conf
# ------------------------
# The Cache-Control value for a URI, as a variable. This is http context --
# `map` is valid nowhere else -- so the file belongs in conf.d/, not snippets/.
#
# It is one half of a pair. The other half is
# snippets/mpbarbosa-cache-control.conf, the single directive that uses it:
#
#     add_header Cache-Control $mpb_cache_control always;
#
# Install both or neither: a server block including that snippet without this
# file fails `nginx -t` with an unknown variable. Defining the variable costs
# nothing by itself, so this file is global and inert until a vhost includes
# the snippet -- guia, brasileirao and copa2026 are unaffected by its presence.
#
# ── Why a map, and not two `location` blocks ─────────────────────────────────
# The first version of this policy carried the two extension rules as
# `location ~* \.(...)$` blocks inside the snippet. That was wrong, and the
# dry-run on host-c of 2026-12-02 is what found it. mpbarbosa.com's vhost has
#
#     location /api/ { proxy_pass http://localhost:3000; }
#
# a PREFIX location with no `^~`, and in nginx a matching regex location
# out-ranks a plain prefix one. So `/api/anything.svg` would have stopped being
# proxied and been looked up as a static file instead. The proxy is live --
# /api/health answers 200 application/json -- so that was a real routing
# change, shipped by a snippet whose own header promised to change only
# headers.
#
# A map is read when the header is written and takes no part in location
# selection, so the vhost's routing is untouched by construction rather than
# by luck. Checked while we were there, and worth writing down because it is
# the same precedence rule read from the other side: the guia redirect in the
# same server block is three `location =` exact matches plus one
# `location ^~ /guia_js/`, and both of those forms out-rank a regex, so even
# the location version could not have stolen from it.
#
# $uri rather than $request_uri: it is normalised and percent-decoded and
# carries no query string, so /images/bg.webp?v=2 still matches as an image.
#
# ── The rules ────────────────────────────────────────────────────────────────
# nginx tests the regex keys in the order written, first match wins, and
# `default` answers when none does.
#
#   /api/     No header at all. An empty value makes add_header skip the field,
#             which leaves the proxied app's own response exactly as it sent
#             it. Measured 2026-12-02: it sends no Cache-Control of its own, so
#             a browser applies heuristic freshness to its JSON. That is a real
#             bug, but it belongs to that app's repo; a snippet about this
#             site's deploys should not quietly fix another service's headers.
#   fonts     30 days. Stable bodies, 2.9 MB of them, and a deploy never
#             rewrites a webfont.
#   images    7 days. Same reasoning, shorter because photos do get replaced.
#   default   no-cache, for everything a deploy rewrites: the pages, the JS,
#             the CSS, build.json. That is NOT "do not store" -- the browser
#             keeps its copy and revalidates with the ETag it already has, so
#             an unchanged file costs one conditional request and an empty 304.
#             Nothing here is content-hashed (scripts/v2.js keeps that name
#             across every release), so no max-age would be safe for it.
#
# Install / refresh with: shell_scripts/setup_cache_control.sh

map $uri $mpb_cache_control {
    "~^/api/"                                "";
    "~*\.(?:woff2?|ttf|otf|eot)$"            "public, max-age=2592000";
    "~*\.(?:webp|jpg|jpeg|png|gif|svg|ico)$" "public, max-age=604800";
    default                                  "no-cache";
}
MAPCONF
}

# rewrite_vhost <vhost> <out>: write <vhost> to <out> with INCLUDE_LINE inserted
# into every top-level server block that serves WEB_ROOT and does not include
# the snippet yet -- after the block's deny-dotfiles include when it has one,
# otherwise right after the opening brace. Prints
# "<blocks serving WEB_ROOT> <includes added>". Exits 3, with the reason on
# stderr, on a layout it will not edit.
rewrite_vhost() {
    WEB_ROOT="${WEB_ROOT}" INCLUDE_LINE="${INCLUDE_LINE}" \
    awk -v out="$2" -v q="'" '
    function flush(   i, indent, at) {
        if (has_root) serving++
        if (has_root && !has_include) {
            if (open == nbuf) { bad = "server block at line " start " opens and closes on one line"; exit 3 }
            # deny-dotfiles must stay the first directive of the block; see the
            # header of nginx/mpbarbosa-cache-control.conf.
            at = (deny_at > open) ? deny_at : open
            indent = buf[open + 1]; sub(/[^ \t].*$/, "", indent)
            if (indent == "") indent = "    "
            for (i = 1; i <= at; i++) print buf[i] > out
            print indent ENVIRON["INCLUDE_LINE"] > out
            for (i = at + 1; i <= nbuf; i++) print buf[i] > out
            added++
        } else {
            for (i = 1; i <= nbuf; i++) print buf[i] > out
        }
    }
    {
        code = $0; sub(/#.*/, "", code)
        if (!in_server && depth == 0 && code ~ /^[ \t]*server[ \t]*(\{|$)/) {
            in_server = 1; nbuf = 0; open = 0; has_root = 0; has_include = 0; deny_at = 0; start = NR
        }
        if (in_server) {
            buf[++nbuf] = $0
            if (!open && code ~ /\{/) open = nbuf
            # A directive can share its line with others: look at every statement.
            n = split(code, stmt, /[;{}]/)
            for (k = 1; k <= n; k++) {
                s = stmt[k]; sub(/^[ \t]+/, "", s); sub(/[ \t]+$/, "", s)
                if (s ~ /^root[ \t]/) {
                    sub(/^root[ \t]+/, "", s); gsub(/"/, "", s); gsub(q, "", s); sub(/\/$/, "", s)
                    if (s == ENVIRON["WEB_ROOT"]) has_root = 1
                }
                if (s ~ /^include[ \t].*mpbarbosa-cache-control\.conf$/) has_include = 1
                if (s ~ /^include[ \t].*mpbarbosa-deny-dotfiles\.conf$/) deny_at = nbuf
            }
        } else {
            print $0 > out
        }
        depth += gsub(/\{/, "{", code) - gsub(/\}/, "}", code)
        if (in_server && open && depth == 0) { flush(); in_server = 0 }
    }
    END {
        if (bad != "") { print bad > "/dev/stderr"; exit 3 }
        if (in_server || depth != 0) { print "unbalanced braces" > "/dev/stderr"; exit 3 }
        print serving + 0, added + 0
    }' "$1"
}

# conf_d_in_http <nginx.conf>: succeeds when conf.d/*.conf is included from
# INSIDE the http block. `map` is http-context only, so a conf.d that is
# included somewhere else -- or not at all -- would make the map file dead
# weight and the snippet a config error.
conf_d_in_http() {
    awk '
    {
        code = $0; sub(/#.*/, "", code)
        opens = gsub(/\{/, "{", code); closes = gsub(/\}/, "}", code)
        if (state == 0) {
            if (code ~ /^[ \t]*http[ \t]*\{/) { state = 1; depth = opens - closes }
        } else if (state == 1) {
            if (code ~ /^[ \t]*include[ \t][^;]*conf\.d\/\*\.conf[ \t]*;/) found = 1
            depth += opens - closes
            if (depth <= 0) state = 2
        }
    }
    END { exit(found ? 0 : 1) }' "$1"
}

http_code() {
    curl -s --path-as-is -o /dev/null -w '%{http_code}' --max-time 15 "$@" 2>/dev/null
}

# The Cache-Control the live server sends for a URL, or "" when it sends none.
cache_header() {
    curl -sI --path-as-is --max-time 15 "$1" 2>/dev/null \
        | awk 'BEGIN { IGNORECASE = 1 }
               /^cache-control:/ { sub(/^[^:]*:[ \t]*/, ""); gsub(/\r/, ""); print; exit }'
}

# "<status> <proxied|direct> <cache-control or ->" for a URL. The middle field
# is what tells a proxied response from one nginx served itself: the Node app
# behind /api/ sets X-Powered-By and the static handler does not. Taken before
# and after the change and compared, so the check is of THIS change rather than
# of whatever the API happens to answer today.
api_probe() {
    local url="$1" code powered cc
    code="$(http_code "${url}")"
    powered="$(curl -sI --path-as-is --max-time 15 "${url}" 2>/dev/null \
        | awk 'BEGIN { IGNORECASE = 1 } /^x-powered-by:/ { print "proxied"; exit }')"
    cc="$(cache_header "${url}")"
    echo "${code} ${powered:-direct} ${cc:--}"
}

# --- Pre-flight ---------------------------------------------------------------

command -v nginx >/dev/null 2>&1 || fail "nginx not installed. Run this on the prod host."
command -v curl >/dev/null 2>&1 || fail "curl not found; it is needed to verify the change."
[[ -d "${NGINX_DIR}/sites-enabled" ]] || fail "${NGINX_DIR}/sites-enabled not found. Run this on the prod host."
[[ -w "${NGINX_DIR}" ]] || fail "no write access to ${NGINX_DIR}: run as root."
[[ -f "${NGINX_DIR}/nginx.conf" ]] || fail "${NGINX_DIR}/nginx.conf not found."
conf_d_in_http "${NGINX_DIR}/nginx.conf" || fail \
    "${NGINX_DIR}/nginx.conf does not include conf.d/*.conf from its http block, so
       ${MAP_FILE} would never be read.
       \`map\` is only valid in http context. Add inside the http block:
         include ${NGINX_DIR}/conf.d/*.conf;"

WORK="$(mktemp -d)" || fail "mktemp failed."
trap 'rm -rf "${WORK}"' EXIT

# --- Plan ---------------------------------------------------------------------

needs_change=0

plan_file() {   # plan_file <label> <generated> <installed>
    local label="$1" generated="$2" installed="$3"
    if [[ -f "${installed}" ]] && cmp -s "${generated}" "${installed}"; then
        say "${installed} is installed and current."
        return
    fi
    needs_change=1
    if [[ -f "${installed}" ]]; then
        say "Will replace ${installed}:"
        diff -u --label "${installed}" --label "${installed} (new)" \
            "${installed}" "${generated}" | sed 's/^/    /'
    else
        say "Will install ${installed} (${label})."
    fi
}

map_body > "${WORK}/map"
snippet_body > "${WORK}/snippet"
plan_file "the rules, http context" "${WORK}/map" "${MAP_FILE}"
plan_file "one add_header" "${WORK}/snippet" "${SNIPPET}"

targets=()
candidates=()
seen=" "
while IFS= read -r link; do
    file="$(readlink -f "${link}")"
    [[ -f "${file}" && "${seen}" != *" ${file} "* ]] || continue
    seen+="${file} "
    cand="${WORK}/vhost.${#targets[@]}"

    if ! counts="$(rewrite_vhost "${file}" "${cand}" 2>"${WORK}/why")"; then
        if grep -qF "${WEB_ROOT}" "${file}"; then
            echo "ERROR: will not edit ${file} automatically: $(cat "${WORK}/why")." >&2
            echo "Add '${INCLUDE_LINE}' to each server block there that has" >&2
            echo "'root ${WEB_ROOT};' (after any deny-dotfiles include), then:" >&2
            echo "  nginx -t && systemctl reload nginx" >&2
            exit 1
        fi
        say "Skipping ${file} (does not mention ${WEB_ROOT}; parser: $(cat "${WORK}/why"))."
        continue
    fi

    read -r serving added <<< "${counts}"
    if [[ "${serving}" -eq 0 ]]; then
        if grep -qF "${WEB_ROOT}" "${file}"; then
            echo "WARNING: ${file} mentions ${WEB_ROOT} but has no server block with" >&2
            echo "  'root ${WEB_ROOT};' (an alias?). Not edited: check it by hand." >&2
        fi
        continue
    fi

    targets+=("${file}")
    candidates+=("${cand}")
    if [[ "${added}" -gt 0 ]]; then
        needs_change=1
        say "${file}: ${serving} server block(s) serve ${WEB_ROOT}; adding the include to ${added}:"
        diff -u --label "${file}" --label "${file} (new)" "${file}" "${cand}" | sed 's/^/    /'
    else
        say "${file}: all ${serving} server block(s) serving ${WEB_ROOT} already include the snippet."
    fi
done < <(find "${NGINX_DIR}/sites-enabled" -mindepth 1 -maxdepth 1 \( -type f -o -type l \) | sort)

if [[ ${#targets[@]} -eq 0 ]]; then
    echo "ERROR: no enabled vhost in ${NGINX_DIR}/sites-enabled has 'root ${WEB_ROOT};'." >&2
    echo "This host does not serve the site. THIS SCRIPT MUST RUN ON THE PROD HOST:" >&2
    echo "  AWS_PROFILE=mpb ./shell_scripts/run_on_prod_via_ssm.sh shell_scripts/$(basename "$0") --dry-run" >&2
    exit 1
fi

for conf in "${NGINX_DIR}"/conf.d/*.conf; do
    [[ -f "${conf}" && "${conf}" != "${MAP_FILE}" ]] && grep -qF "${WEB_ROOT}" "${conf}" || continue
    echo "WARNING: ${conf} also mentions ${WEB_ROOT} and is NOT edited by this script." >&2
done

if [[ ${needs_change} -eq 0 ]]; then
    live="$(cache_header "${SITE_URL}/")"
    if [[ "${live}" == *"no-cache"* ]]; then
        say "Already configured: ${SITE_URL}/ answers Cache-Control: ${live}. Nothing to do."
        exit 0
    fi
    say "Config on disk is in place, but ${SITE_URL}/ answers Cache-Control: '${live}'; nginx may not have been reloaded."
fi

if [[ ${DRY_RUN} -eq 1 ]]; then
    say "--dry-run: stopping before any change."
    exit 0
fi

# --- Probe the proxy BEFORE changing anything ---------------------------------

api_before="$(api_probe "${SITE_URL}${API_PROBE_PATH}")"
say "Before: ${SITE_URL}${API_PROBE_PATH} -> ${api_before}"

# --- Backup -------------------------------------------------------------------

STAMP="$(date +%Y%m%d-%H%M%S)"
backups=()
for file in "${targets[@]}"; do
    backup="${BACKUP_DIR}/$(basename "${file}").vhost.${STAMP}.bak"
    cp -a "${file}" "${backup}" || fail "could not back up ${file}."
    backups+=("${backup}")
    say "Backed up ${file} -> ${backup}"
done
SNIPPET_BACKUP=""
if [[ -f "${SNIPPET}" ]]; then
    SNIPPET_BACKUP="${BACKUP_DIR}/${SNIPPET_NAME}.${STAMP}.bak"
    cp -a "${SNIPPET}" "${SNIPPET_BACKUP}" || fail "could not back up ${SNIPPET}."
fi
MAP_BACKUP=""
if [[ -f "${MAP_FILE}" ]]; then
    MAP_BACKUP="${BACKUP_DIR}/${MAP_NAME}.${STAMP}.bak"
    cp -a "${MAP_FILE}" "${MAP_BACKUP}" || fail "could not back up ${MAP_FILE}."
fi

rollback() {
    echo "" >&2
    echo "!! Rolling back." >&2
    local idx
    for idx in "${!targets[@]}"; do
        cp -a "${backups[$idx]}" "${targets[$idx]}"
    done
    if [[ -n "${SNIPPET_BACKUP}" ]]; then
        cp -a "${SNIPPET_BACKUP}" "${SNIPPET}"
    else
        rm -f "${SNIPPET}"
    fi
    if [[ -n "${MAP_BACKUP}" ]]; then
        cp -a "${MAP_BACKUP}" "${MAP_FILE}"
    else
        rm -f "${MAP_FILE}"
    fi
    if bash -c "${NGINX_TEST_CMD}" >/dev/null 2>&1 && bash -c "${NGINX_RELOAD_CMD}"; then
        echo "!! Rolled back cleanly; nginx is back on its previous config." >&2
    else
        echo "!! CRITICAL: nginx does not accept the restored config. Inspect by hand:" >&2
        echo "!!   nginx -t" >&2
        for idx in "${!targets[@]}"; do
            echo "!!   cp -a ${backups[$idx]} ${targets[$idx]}" >&2
        done
    fi
    exit 1
}

# --- Apply --------------------------------------------------------------------

# The map first: the snippet references its variable, and a vhost that included
# the snippet without it would not survive `nginx -t`.
mkdir -p "${NGINX_DIR}/conf.d" || rollback
install -m 644 "${WORK}/map" "${MAP_FILE}" || rollback
mkdir -p "${NGINX_DIR}/snippets" || rollback
install -m 644 "${WORK}/snippet" "${SNIPPET}" || rollback
for idx in "${!targets[@]}"; do
    # cat > keeps the vhost's inode, owner and mode.
    cat "${candidates[$idx]}" > "${targets[$idx]}" || rollback
done

say "Testing nginx config..."
if ! bash -c "${NGINX_TEST_CMD}"; then
    echo "ERROR: nginx -t failed with the new config." >&2
    rollback
fi

say "Reloading nginx..."
if ! bash -c "${NGINX_RELOAD_CMD}"; then
    echo "ERROR: nginx reload failed." >&2
    rollback
fi

# --- Verify live --------------------------------------------------------------

say "Verifying..."
sleep 2
failed=0

# Everything a deploy rewrites must revalidate.
for path in / /en/ /cv/ /scripts/v2.js /scripts/build-stamp.js /styles/v2.css /build.json; do
    header="$(cache_header "${SITE_URL}${path}")"
    echo "    ${SITE_URL}${path} -> Cache-Control: ${header:-<none>}"
    [[ "${header}" == *"no-cache"* ]] || {
        echo "ERROR: expected no-cache for ${path}." >&2; failed=1; }
done

# Fonts and images are held instead.
for path in /assets/webfonts/fa-solid-900.woff2 /images/bg/bg.webp /favicon.svg; do
    header="$(cache_header "${SITE_URL}${path}")"
    echo "    ${SITE_URL}${path} -> Cache-Control: ${header:-<none>}"
    [[ "${header}" == *"max-age="* ]] || {
        echo "ERROR: expected a max-age for ${path}." >&2; failed=1; }
done

# Headers are the only thing this change may alter.
for path in / /en/ /cv/ /scripts/v2.js; do
    code="$(http_code "${SITE_URL}${path}")"
    echo "    ${SITE_URL}${path} -> ${code}"
    [[ "${code}" == "200" ]] || { echo "ERROR: the site stopped serving ${path}." >&2; failed=1; }
done

# The proxied app must answer exactly as it did before: same status, still
# proxied rather than served from the web root, and no header added to it.
api_after="$(api_probe "${SITE_URL}${API_PROBE_PATH}")"
echo "    ${SITE_URL}${API_PROBE_PATH} -> ${api_after}  (before: ${api_before})"
if [[ "${api_after}" != "${api_before}" ]]; then
    echo "ERROR: ${API_PROBE_PATH} changed: '${api_before}' -> '${api_after}'." >&2
    echo "       This snippet must not take part in location selection." >&2
    failed=1
fi

# Dot-paths must still be refused.
code="$(http_code "${SITE_URL}/.git/HEAD")"
echo "    ${SITE_URL}/.git/HEAD -> ${code}"
if [[ "${code}" != "403" && "${code}" != "404" ]]; then
    echo "ERROR: /.git/HEAD answers ${code}; the dot-path deny rule is not winning." >&2
    failed=1
fi

[[ ${failed} -eq 0 ]] || rollback

echo ""
say "Done. Deploys now reach returning visitors without a hard reload."
echo "    Backups: ${backups[*]}${SNIPPET_BACKUP:+ ${SNIPPET_BACKUP}}${MAP_BACKUP:+ ${MAP_BACKUP}}"
