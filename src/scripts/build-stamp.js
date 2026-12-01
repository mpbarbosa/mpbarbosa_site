/**
 * build-stamp.js — which commit the page you are looking at was built from
 *
 * The footer already carries a version number (v1.1.x), but that number is
 * written by hand and therefore collides: on 2026-10-20 two different changes
 * both wrote v1.1.35 and git merged them without a conflict, because the two
 * sides wrote the same string. A commit hash cannot do that, so this is the
 * part of the footer you can actually trust when asking "what is live?".
 *
 * There is no build step and no server process here — nginx serves static
 * files — so the hash cannot be baked into the markup at request time. It is
 * read at runtime from `/build.json`, which `shell_scripts/sync_to_staging.sh`
 * writes at step 1 from the SOURCE repo's HEAD (see write_build_stamp there).
 * Root-absolute on purpose: the same module is loaded from /, /en/, /cv/ and
 * /en/singularity/, and a relative path would resolve differently in each.
 *
 * Three deliberate choices:
 *   - `cache: 'no-store'`. The whole point of the stamp is to say which deploy
 *     is in front of you; a cached copy would answer about an earlier one.
 *   - the element is built here rather than sitting in the eight HTML files.
 *     Nothing to keep in sync across pages, and no empty placeholder left
 *     behind when the fetch fails.
 *   - every failure is silent. A missing or malformed /build.json means no
 *     stamp, never a broken footer — on a dev server (`npm start` serves src/,
 *     which has no build.json) that is the normal case.
 */

/** Where the deploy writes the stamp. Root-absolute; see the header. */
export const BUILD_STAMP_URL = '/build.json';

/** Marks the element this module owns, so a second call updates it in place. */
export const BUILD_STAMP_CLASS = 'build-stamp';

/** Prefix on the visible line. Not translated: "commit" is the word in both
 *  the pt-BR and the English pages, and it names a git concept either way. */
const LABEL = 'commit';

/**
 * The datetime to show. `committedAt` is when the code was written and is the
 * datetime that belongs next to a hash; `builtAt` (when the deploy ran) is the
 * fallback, and is all a build.json written before 2026-11-30 has.
 */
export function stampDate(build) {
  const raw = (build && (build.committedAt || build.builtAt)) || '';
  if (!raw) {
    return null;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return { iso: String(raw), date };
}

/**
 * Human form of the stamp's datetime: `2026-12-01 00:19 UTC`.
 *
 * Deliberately NOT localised, which is the one place this module ignores the
 * page's language. The locale forms were tried and are worse here: pt-BR gives
 * `01/12/2026, 00:19` and en-US the same instant as `12/1/26, 12:19 AM` — a
 * two-digit year, a 12-hour clock, and a day/month order that swaps between
 * the two language versions of the same site. This string sits next to a
 * commit hash and exists to be compared against `git log` and a deploy log,
 * so it is written the way those write it, and in UTC, as the suffix says.
 */
export function formatStampDate(date) {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/**
 * Render one stamp into `footer` from a parsed build.json. Returns the element
 * it rendered, or null when the payload carries no hash at all (in which case
 * an existing stamp is left alone rather than blanked).
 */
export function renderBuildStamp(doc, footer, build) {
  const sha = build && typeof build.sha === 'string' ? build.sha.trim() : '';
  if (!footer || !sha) {
    return null;
  }

  let stamp = footer.querySelector(`.${BUILD_STAMP_CLASS}`);
  if (!stamp) {
    stamp = doc.createElement('p');
    stamp.className = BUILD_STAMP_CLASS;
    footer.appendChild(stamp);
  }
  while (stamp.firstChild) {
    stamp.removeChild(stamp.firstChild);
  }

  const code = doc.createElement('code');
  code.className = 'build-stamp-sha';
  code.textContent = sha;

  stamp.appendChild(doc.createTextNode(`${LABEL} `));
  stamp.appendChild(code);

  const when = stampDate(build);
  if (when) {
    const time = doc.createElement('time');
    time.className = 'build-stamp-time';
    time.setAttribute('datetime', when.iso);
    time.textContent = formatStampDate(when.date);
    stamp.appendChild(doc.createTextNode(' · '));
    stamp.appendChild(time);
  }

  return stamp;
}

/**
 * Fetch `/build.json` and append the stamp to the page footer.
 *
 * Resolves to the rendered element, or null when there is nothing to show —
 * no footer, no network, no file, or a file without a hash. It never rejects:
 * a footer that loses its copyright line because a static asset 404'd would be
 * a worse bug than a missing stamp.
 */
export async function initBuildStamp(doc, options) {
  const d = doc || document;
  const opts = options || {};
  const url = opts.url || BUILD_STAMP_URL;
  const view = d.defaultView;
  const fetchImpl =
    opts.fetchImpl || (view && view.fetch) || (typeof fetch === 'function' ? fetch : null);

  const footer = d.getElementById('footer');
  if (!footer || !fetchImpl) {
    return null;
  }

  let build;
  try {
    const response = await fetchImpl(url, { cache: 'no-store' });
    if (!response || !response.ok) {
      return null;
    }
    build = await response.json();
  } catch {
    return null;
  }

  return renderBuildStamp(d, footer, build);
}
