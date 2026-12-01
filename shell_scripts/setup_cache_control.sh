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
#               never revalidated. The rules, and why the default is a
#               server-level add_header rather than a location, are explained
#               in nginx/mpbarbosa-cache-control.conf.
#
#               The snippet is embedded below (a test keeps it byte-identical
#               to the repo file), because run_on_prod_via_ssm.sh ships this
#               script alone. Like every nginx config here, it is NOT deployed
#               by sync_to_staging.sh: merging changes nothing until this runs.
#
# Usage:        setup_cache_control.sh [--dry-run]
#
#   --dry-run   Print the vhost edit as a diff; change nothing.
#
# What it does:
#   1. Parses every enabled vhost and finds each top-level server block that
#      serves the web root (`root /var/www/mpbarbosa.com;`). Detection and
#      editing use the same parser, so they cannot disagree. Refuses to edit a
#      server block that opens and closes on one line.
#   2. Inserts the include AFTER an existing mpbarbosa-deny-dotfiles.conf
#      include when the block has one, so the dot-path rules keep regex
#      precedence over the image location in this snippet. Otherwise it goes
#      first in the block. Measured: dot-paths answer 403 under either order
#      (deny-dotfiles' server-level `if` precedes location selection), so this
#      is defence in depth for the `rewrite ... last` path its `location` rule
#      covers, not the thing doing the refusing.
#   3. Idempotent: exits 0 when the snippet is installed unchanged, every such
#      block already includes it, and the live site already answers no-cache.
#   4. Backs up each vhost it edits, and any previous snippet, to /root.
#   5. ONE `nginx -t`, ONE reload. Any failure restores the backups and reloads.
#   6. Verifies live: the pages, the JS, the CSS and build.json answer
#      Cache-Control: no-cache; a webfont and an image answer max-age; and the
#      site still serves 200. A failed check rolls back as well.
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
# So everything a deploy rewrites is marked `no-cache`. That is NOT "do not
# store": the browser keeps its copy and revalidates using the ETag it already
# has, so an unchanged file costs one conditional request and a 304 with no
# body. Nothing on this site is content-hashed -- scripts/v2.js keeps that name
# across every release -- so there is no version in the URL that would make a
# long max-age safe.
#
# Fonts and images are the opposite case: stable content, large bodies, and a
# deploy does not touch them, so they are held rather than revalidated.
#
# ── Why the default is server level, not a location ──────────────────────────
# add_header at server level is INHERITED by every location that does not set
# an add_header of its own, so this one directive covers .html, the bare `/`
# and `/en/` directory indexes, /build.json, the JS and the CSS. Writing it as
# a regex location instead would have meant matching `/` to reach the indexes,
# and a regex location matching `/` out-ranks the vhost's own
# `location / { try_files ... }` -- that changes how the site is SERVED, where
# this snippet should only change headers.
#
# The corollary, and the thing to remember when editing the vhost: add_header
# does not merge across levels. A location that sets any add_header of its own
# drops this inherited one, and has to repeat it.
#
# ── Ordering against mpbarbosa-deny-dotfiles.conf ────────────────────────────
# setup_cache_control.sh puts this include AFTER the deny-dotfiles one. That is
# defence in depth, not the thing that refuses a dot-path -- measured on nginx
# 1.28.3, with this snippet included FIRST, /.git/logo.svg (which matches the
# image location below) still answered 403. Both orders were really served and
# curled; both gave 403, because the server-level `if` in deny-dotfiles runs in
# the rewrite phase, before any location is chosen.
#
# What the order buys is the one case that `if` cannot see, and which the
# deny-dotfiles `location` rule exists for: a `rewrite ... last` re-selects a
# location without re-running server-level rewrites, and there the first
# matching regex location wins. Keep the order if you edit a vhost by hand.
#
# `always` so the header is set on error responses too: a 404 held by heuristic
# caching is the same bug with a different body.
#
# Include it in every server block that serves the web root:
#     include /etc/nginx/snippets/mpbarbosa-cache-control.conf;
# Install / refresh with: shell_scripts/setup_cache_control.sh

add_header Cache-Control "no-cache" always;

location ~* \.(?:woff2?|ttf|otf|eot)$ {
    add_header Cache-Control "public, max-age=2592000" always;
}

location ~* \.(?:webp|jpg|jpeg|png|gif|svg|ico)$ {
    add_header Cache-Control "public, max-age=604800" always;
}
SNIPPET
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
            # Keep the dot-path rules ahead of this snippet; see the header of
            # nginx/mpbarbosa-cache-control.conf for why the order matters.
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

http_code() {
    curl -s --path-as-is -o /dev/null -w '%{http_code}' --max-time 15 "$@" 2>/dev/null
}

# The Cache-Control the live server sends for a URL, or "" when it sends none.
cache_header() {
    curl -sI --path-as-is --max-time 15 "$1" 2>/dev/null \
        | awk 'BEGIN { IGNORECASE = 1 }
               /^cache-control:/ { sub(/^[^:]*:[ \t]*/, ""); gsub(/\r/, ""); print; exit }'
}

# --- Pre-flight ---------------------------------------------------------------

command -v nginx >/dev/null 2>&1 || fail "nginx not installed. Run this on the prod host."
command -v curl >/dev/null 2>&1 || fail "curl not found; it is needed to verify the change."
[[ -d "${NGINX_DIR}/sites-enabled" ]] || fail "${NGINX_DIR}/sites-enabled not found. Run this on the prod host."
[[ -w "${NGINX_DIR}" ]] || fail "no write access to ${NGINX_DIR}: run as root."

WORK="$(mktemp -d)" || fail "mktemp failed."
trap 'rm -rf "${WORK}"' EXIT

# --- Plan ---------------------------------------------------------------------

snippet_body > "${WORK}/snippet"
needs_change=0
if [[ -f "${SNIPPET}" ]] && cmp -s "${WORK}/snippet" "${SNIPPET}"; then
    say "${SNIPPET} is installed and current."
else
    needs_change=1
    if [[ -f "${SNIPPET}" ]]; then
        say "Will replace ${SNIPPET}:"
        diff -u --label "${SNIPPET}" --label "${SNIPPET} (new)" "${SNIPPET}" "${WORK}/snippet" | sed 's/^/    /'
    else
        say "Will install ${SNIPPET}."
    fi
fi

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
    [[ -f "${conf}" ]] && grep -qF "${WEB_ROOT}" "${conf}" || continue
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

# Headers are the only thing this snippet may change.
for path in / /en/ /cv/ /scripts/v2.js; do
    code="$(http_code "${SITE_URL}${path}")"
    echo "    ${SITE_URL}${path} -> ${code}"
    [[ "${code}" == "200" ]] || { echo "ERROR: the site stopped serving ${path}." >&2; failed=1; }
done

# The dot-path rules must still win over the image location in this snippet.
code="$(http_code "${SITE_URL}/.git/HEAD")"
echo "    ${SITE_URL}/.git/HEAD -> ${code}"
if [[ "${code}" != "403" && "${code}" != "404" ]]; then
    echo "ERROR: /.git/HEAD answers ${code}; the dot-path deny rule is not winning." >&2
    failed=1
fi

[[ ${failed} -eq 0 ]] || rollback

echo ""
say "Done. Deploys now reach returning visitors without a hard reload."
echo "    Backups: ${backups[*]}${SNIPPET_BACKUP:+ ${SNIPPET_BACKUP}}"
