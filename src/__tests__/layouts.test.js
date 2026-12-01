/**
 * Multi-layout tests
 *
 * Two halves:
 *  1. the module in scripts/layouts.js (resolution, storage, the picker)
 *  2. the wiring every page has to carry for it to work at all — the second
 *     stylesheet, the Poppins request, and the inline boot script that sets
 *     data-layout before first paint. That snippet is duplicated across eight
 *     files on purpose (inlining it costs no request), so a test has to be
 *     what keeps the eight copies identical.
 *
 * @group functional
 */

import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'url';

import {
  DEFAULT_LAYOUT,
  LAYOUTS,
  STORAGE_KEY,
  applyLayout,
  createSwitcher,
  initLayouts,
  isKnownLayout,
  labelFor,
  readStoredLayout,
  resolveLayout,
  storeLayout,
} from '../scripts/layouts.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');

/** Every page that loads v2.css, and the prefix it reaches assets by. */
const PAGES = [
  ['index.html', ''],
  ['en/index.html', '../'],
  ['cv/index.html', '../'],
  ['experiencia/index.html', '../'],
  ['projetos/index.html', '../'],
  ['en/experience/index.html', '../../'],
  ['en/projects/index.html', '../../'],
  ['en/singularity/index.html', '../../'],
];

const read = (page) => fs.readFileSync(path.join(SRC_DIR, page), 'utf8');

/** A localStorage stand-in; jsdom's own is fine but this one can also throw. */
function fakeStorage({ throws = false } = {}) {
  const data = new Map();
  return {
    getItem: (k) => {
      if (throws) throw new Error('blocked');
      return data.has(k) ? data.get(k) : null;
    },
    setItem: (k, v) => {
      if (throws) throw new Error('blocked');
      data.set(k, String(v));
    },
    removeItem: (k) => {
      if (throws) throw new Error('blocked');
      data.delete(k);
    },
    size: () => data.size,
  };
}

describe('layout registry', () => {
  test('the default layout is registered and is v2', () => {
    expect(DEFAULT_LAYOUT).toBe('v2');
    expect(isKnownLayout(DEFAULT_LAYOUT)).toBe(true);
  });

  test('every layout has a unique id and labels in both site languages', () => {
    const ids = LAYOUTS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);

    LAYOUTS.forEach((layout) => {
      expect(typeof layout.labels.pt).toBe('string');
      expect(typeof layout.labels.en).toBe('string');
      expect(layout.labels.pt.length).toBeGreaterThan(0);
      expect(layout.labels.en.length).toBeGreaterThan(0);
    });
  });

  test('ids are safe for an attribute selector and for the boot script regex', () => {
    LAYOUTS.forEach((layout) => expect(layout.id).toMatch(/^[a-z0-9-]+$/));
  });

  test('labels fall back to English for an unknown language', () => {
    expect(labelFor('interior', 'pt-BR')).toBe('Interior');
    expect(labelFor('v2', 'pt-BR')).toBe('Minimalista');
    expect(labelFor('v2', 'en')).toBe('Minimal');
    expect(labelFor('v2', 'de')).toBe('Minimal');
    expect(labelFor('v2', undefined)).toBe('Minimal');
  });
});

describe('resolveLayout', () => {
  test('the query parameter wins over what was stored', () => {
    expect(resolveLayout('?layout=interior', 'v2')).toBe('interior');
    expect(resolveLayout('?layout=v2', 'interior')).toBe('v2');
  });

  test('the stored choice applies when the URL says nothing', () => {
    expect(resolveLayout('', 'interior')).toBe('interior');
    expect(resolveLayout('?utm_source=x', 'interior')).toBe('interior');
  });

  test('an unknown id anywhere falls back to the default, never to nothing', () => {
    expect(resolveLayout('?layout=brutalist', null)).toBe(DEFAULT_LAYOUT);
    expect(resolveLayout('', 'brutalist')).toBe(DEFAULT_LAYOUT);
    expect(resolveLayout('?layout=brutalist', 'interior')).toBe('interior');
    expect(resolveLayout(null, null)).toBe(DEFAULT_LAYOUT);
  });
});

describe('storage', () => {
  test('a non-default choice round-trips', () => {
    const storage = fakeStorage();
    storeLayout('interior', storage);
    expect(readStoredLayout(storage)).toBe('interior');
  });

  test('choosing the default clears the entry rather than storing it', () => {
    const storage = fakeStorage();
    storeLayout('interior', storage);
    storeLayout('v2', storage);
    expect(readStoredLayout(storage)).toBeNull();
    expect(storage.size()).toBe(0);
  });

  test('blocked storage degrades to the default instead of throwing', () => {
    const storage = fakeStorage({ throws: true });
    expect(() => storeLayout('interior', storage)).not.toThrow();
    expect(readStoredLayout(storage)).toBeNull();
    expect(readStoredLayout(null)).toBeNull();
  });
});

describe('applyLayout', () => {
  let dom;

  beforeEach(() => {
    dom = new JSDOM('<!doctype html><html lang="pt-BR"><body></body></html>');
  });

  afterEach(() => dom.window.close());

  test('a non-default layout goes on <html> as data-layout', () => {
    applyLayout('interior', dom.window.document.documentElement);
    expect(dom.window.document.documentElement.getAttribute('data-layout')).toBe('interior');
  });

  test('the default carries no attribute at all, so v2.css stands alone', () => {
    const root = dom.window.document.documentElement;
    applyLayout('interior', root);
    applyLayout('v2', root);
    expect(root.hasAttribute('data-layout')).toBe(false);
  });

  test('an unknown id is downgraded to the default', () => {
    const root = dom.window.document.documentElement;
    expect(applyLayout('brutalist', root)).toBe(DEFAULT_LAYOUT);
    expect(root.hasAttribute('data-layout')).toBe(false);
  });
});

describe('the picker', () => {
  let dom;
  let doc;

  beforeEach(() => {
    dom = new JSDOM(
      '<!doctype html><html lang="pt-BR"><body>' +
        '<header id="top-bar"><nav></nav></header></body></html>',
      { url: 'https://mpbarbosa.com/' },
    );
    doc = dom.window.document;
  });

  afterEach(() => dom.window.close());

  test('offers one option per registered layout, in the page language', () => {
    const { select } = createSwitcher(doc, 'pt-BR', 'v2');
    const options = Array.from(select.options);
    expect(options.map((o) => o.value)).toEqual(LAYOUTS.map((l) => l.id));
    expect(options.map((o) => o.textContent)).toEqual(['Minimalista', 'Interior']);
  });

  test('marks the current layout as selected', () => {
    const { select } = createSwitcher(doc, 'en', 'interior');
    expect(select.value).toBe('interior');
  });

  test('the select is labelled for screen readers', () => {
    const { wrap, select } = createSwitcher(doc, 'en', 'v2');
    const label = wrap.querySelector('label');
    expect(label).toBeTruthy();
    expect(label.getAttribute('for')).toBe(select.id);
    expect(label.textContent).toBe('Site layout');
    expect(select.id).toBeTruthy();
  });

  test('initLayouts mounts it in the top bar exactly once', () => {
    initLayouts(doc);
    expect(doc.querySelectorAll('.layout-switcher').length).toBe(1);
    initLayouts(doc);
    expect(doc.querySelectorAll('.layout-switcher').length).toBe(1);
  });

  test('changing it applies the layout and persists the choice', () => {
    initLayouts(doc);
    const select = doc.querySelector('.layout-switcher-select');

    select.value = 'interior';
    select.dispatchEvent(new dom.window.Event('change'));

    expect(doc.documentElement.getAttribute('data-layout')).toBe('interior');
    expect(dom.window.localStorage.getItem(STORAGE_KEY)).toBe('interior');

    select.value = 'v2';
    select.dispatchEvent(new dom.window.Event('change'));

    expect(doc.documentElement.hasAttribute('data-layout')).toBe(false);
    expect(dom.window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  test('a ?layout= URL applies and sticks for the rest of the visit', () => {
    // Otherwise following any nav link from such a URL snaps back to v2.
    const urlDom = new JSDOM(
      '<!doctype html><html lang="en"><body><header id="top-bar"></header></body></html>',
      { url: 'https://mpbarbosa.com/?layout=interior' },
    );
    expect(initLayouts(urlDom.window.document)).toBe('interior');
    expect(urlDom.window.document.documentElement.getAttribute('data-layout')).toBe('interior');
    expect(urlDom.window.localStorage.getItem(STORAGE_KEY)).toBe('interior');
    urlDom.window.close();
  });

  test('?layout=v2 clears a stored choice rather than storing the default', () => {
    const urlDom = new JSDOM(
      '<!doctype html><html lang="en"><body><header id="top-bar"></header></body></html>',
      { url: 'https://mpbarbosa.com/?layout=v2' },
    );
    urlDom.window.localStorage.setItem(STORAGE_KEY, 'interior');
    expect(initLayouts(urlDom.window.document)).toBe('v2');
    expect(urlDom.window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    urlDom.window.close();
  });

  test('a URL with no ?layout= leaves a visitor with no stored choice alone', () => {
    const urlDom = new JSDOM(
      '<!doctype html><html lang="en"><body><header id="top-bar"></header></body></html>',
      { url: 'https://mpbarbosa.com/' },
    );
    expect(initLayouts(urlDom.window.document)).toBe(DEFAULT_LAYOUT);
    expect(urlDom.window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    urlDom.window.close();
  });

  test('a page with no top bar still gets its layout applied', () => {
    const bare = new JSDOM('<!doctype html><html lang="en"><body></body></html>', {
      url: 'https://mpbarbosa.com/?layout=interior',
    });
    expect(initLayouts(bare.window.document)).toBe('interior');
    expect(bare.window.document.querySelector('.layout-switcher')).toBeNull();
    bare.window.close();
  });
});

describe('page wiring', () => {
  test.each(PAGES)('%s links the interior stylesheet next to v2.css', (page, prefix) => {
    const html = read(page);
    expect(html).toContain(`<link rel="stylesheet" href="${prefix}styles/v2.css" />`);
    expect(html).toContain(`<link rel="stylesheet" href="${prefix}styles/layout-interior.css" />`);
  });

  test.each(PAGES)('%s requests Poppins, which the interior layout sets', (page) => {
    expect(read(page)).toContain('family=Poppins:wght@');
  });

  test.each(PAGES)('%s boots the layout from <head>, before any body content', (page) => {
    const html = read(page);
    expect(html).toContain("localStorage.getItem('mpb:layout')");
    expect(html).toContain("document.documentElement.setAttribute('data-layout', mpbLayout)");
    expect(html.indexOf('mpb:layout')).toBeLessThan(html.indexOf('</head>'));
  });

  test('the boot snippet is byte-identical on every page', () => {
    const snippets = PAGES.map(([page]) => {
      const match = read(page).match(/<script>\s*try \{[\s\S]*?mpb:layout[\s\S]*?<\/script>/);
      expect(match).toBeTruthy();
      return match[0];
    });
    expect(new Set(snippets).size).toBe(1);
  });

  test('the boot snippet uses the key the module exports', () => {
    expect(read('index.html')).toContain(`localStorage.getItem('${STORAGE_KEY}')`);
  });

  test('the boot snippet lets through every registered non-default id', () => {
    // The snippet does not know the registry; it accepts any well-formed id
    // and leaves the module to correct an unknown one. Guard that contract.
    const match = read('index.html').match(/\/\^\[a-z0-9-\]\+\$\//);
    expect(match).toBeTruthy();
    LAYOUTS.filter((l) => l.id !== DEFAULT_LAYOUT).forEach((layout) => {
      expect(new RegExp('^[a-z0-9-]+$').test(layout.id)).toBe(true);
    });
  });

  test('every registered non-default layout has a stylesheet, scoped to its id', () => {
    LAYOUTS.filter((l) => l.id !== DEFAULT_LAYOUT).forEach((layout) => {
      const file = path.join(SRC_DIR, 'styles', `layout-${layout.id}.css`);
      expect(fs.existsSync(file)).toBe(true);

      const css = fs.readFileSync(file, 'utf8');
      const rules = css
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('}')
        .map((chunk) => chunk.split('{')[1] !== undefined && chunk.split('{')[0].trim())
        .filter((selector) => selector && !selector.startsWith('@'));

      // Nothing in an alternate sheet may match without the attribute, or it
      // would bleed into the default layout, which is always loaded too.
      rules.forEach((selector) => {
        expect([selector, selector.includes(`[data-layout='${layout.id}']`)]).toEqual([
          selector,
          true,
        ]);
      });
    });
  });
});
