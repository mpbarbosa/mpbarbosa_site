/**
 * layouts.js — selectable site layouts
 *
 * The site ships more than one visual layout over a single set of markup:
 *
 *   v2        the default "Technical Minimalist" look (styles/v2.css)
 *   interior  a warm, light re-skin derived from the Figma "Interior Landing
 *             Page" UI kit (styles/layout-interior.css)
 *
 * Both stylesheets are always linked. layout-interior.css only matches when
 * <html> carries data-layout="interior", so the second sheet is inert until a
 * visitor picks it — which is what lets the switch happen with no reload and
 * no extra request.
 *
 * Every page also carries a tiny inline boot script in <head> that sets the
 * attribute BEFORE first paint, so a returning visitor never sees the default
 * layout flash first. This module is the part that runs once the DOM exists:
 * it re-resolves the choice (the boot script accepts any well-formed id, this
 * one knows which ids are real), renders the picker, and persists changes.
 *
 * Adding a third layout needs: an entry in LAYOUTS, a stylesheet scoped to
 * html[data-layout='<id>'], and a <link> to it in each page's <head>. The
 * inline boot script needs no change.
 */

/** The layout a first-time visitor gets. It carries no data-layout attribute
 *  at all, so v2.css applies with nothing overriding it. */
export const DEFAULT_LAYOUT = 'v2';

/** localStorage key holding the visitor's choice. The inline boot script in
 *  every page's <head> hardcodes this same string — change one, change both. */
export const STORAGE_KEY = 'mpb:layout';

/** Query parameter that overrides the stored choice, so a layout can be linked
 *  to directly (…/?layout=interior). */
export const QUERY_PARAM = 'layout';

/** The registry. `labels` is keyed by primary language subtag. */
export const LAYOUTS = [
  { id: 'v2', labels: { pt: 'Minimalista', en: 'Minimal' } },
  { id: 'interior', labels: { pt: 'Interior', en: 'Interior' } },
];

const SWITCHER_LABEL = { pt: 'Layout do site', en: 'Site layout' };

function langKey(lang) {
  return String(lang || 'en')
    .toLowerCase()
    .split('-')[0];
}

function translate(dictionary, lang) {
  return dictionary[langKey(lang)] || dictionary.en;
}

/** True for an id this build actually has a stylesheet for. */
export function isKnownLayout(id) {
  return LAYOUTS.some((layout) => layout.id === id);
}

/** The menu label for a layout, in the page's language. */
export function labelFor(id, lang) {
  const entry = LAYOUTS.find((layout) => layout.id === id);
  return entry ? translate(entry.labels, lang) : id;
}

/**
 * Which layout the page should be in, given a location.search string and
 * whatever was stored. The query parameter wins; an unknown value in either
 * falls back to the default rather than leaving the page unstyled.
 */
export function resolveLayout(search, stored) {
  const fromQuery = new URLSearchParams(search || '').get(QUERY_PARAM);
  if (isKnownLayout(fromQuery)) {
    return fromQuery;
  }
  if (isKnownLayout(stored)) {
    return stored;
  }
  return DEFAULT_LAYOUT;
}

/** Read the stored choice. Returns null when storage is unavailable, which is
 *  the normal case in private windows and with site data blocked. */
export function readStoredLayout(storage) {
  try {
    return storage ? storage.getItem(STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

/** Persist a choice. The default is stored as "no entry" so a visitor who
 *  switches back looks exactly like a first-time visitor. */
export function storeLayout(id, storage) {
  try {
    if (!storage) {
      return;
    }
    if (id === DEFAULT_LAYOUT) {
      storage.removeItem(STORAGE_KEY);
    } else {
      storage.setItem(STORAGE_KEY, id);
    }
  } catch {
    // Storage unavailable — the choice simply will not survive the visit.
  }
}

/** Put the layout on <html>. */
export function applyLayout(id, root) {
  if (!root) {
    return DEFAULT_LAYOUT;
  }
  const resolved = isKnownLayout(id) ? id : DEFAULT_LAYOUT;
  if (resolved === DEFAULT_LAYOUT) {
    root.removeAttribute('data-layout');
  } else {
    root.setAttribute('data-layout', resolved);
  }
  return resolved;
}

/**
 * Build the picker. A plain <select> on purpose: it is keyboard- and
 * screen-reader-native, and it stays usable at the widths this top bar wraps
 * at without any menu behaviour of our own.
 */
export function createSwitcher(doc, lang, current) {
  const wrap = doc.createElement('div');
  wrap.className = 'layout-switcher';

  const select = doc.createElement('select');
  select.id = 'layout-select';
  select.className = 'layout-switcher-select';

  const label = doc.createElement('label');
  label.className = 'sr-only';
  label.setAttribute('for', select.id);
  label.textContent = translate(SWITCHER_LABEL, lang);

  LAYOUTS.forEach((layout) => {
    const option = doc.createElement('option');
    option.value = layout.id;
    option.textContent = labelFor(layout.id, lang);
    if (layout.id === current) {
      option.selected = true;
    }
    select.appendChild(option);
  });

  wrap.appendChild(label);
  wrap.appendChild(select);
  return { wrap, select };
}

/**
 * Apply the resolved layout and mount the picker in the top bar.
 * Returns the layout that ended up applied.
 */
export function initLayouts(doc) {
  const d = doc || document;
  const root = d.documentElement;
  const view = d.defaultView;
  const storage = view ? view.localStorage : null;
  const search = view && view.location ? view.location.search : '';

  const current = applyLayout(resolveLayout(search, readStoredLayout(storage)), root);

  // A ?layout= link is a request to switch, not a one-page preview. Without
  // this, following any nav link from such a URL would snap back to the
  // default halfway through the visit.
  if (isKnownLayout(new URLSearchParams(search || '').get(QUERY_PARAM))) {
    storeLayout(current, storage);
  }

  const bar = d.getElementById('top-bar');
  if (!bar || d.querySelector('.layout-switcher')) {
    return current;
  }

  const { wrap, select } = createSwitcher(d, root.getAttribute('lang'), current);
  select.addEventListener('change', () => {
    storeLayout(applyLayout(select.value, root), storage);
  });
  bar.appendChild(wrap);

  return current;
}
