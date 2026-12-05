/**
 * The AdSense tag, on every page, with the publisher id ads.txt authorises.
 *
 * This guard exists because nothing else proves the tag is there. The
 * accessibility suite loads every page in a real Chrome, but it deliberately
 * blocks Google's ad hosts (axe cannot inject into their cross-origin frames,
 * and they keep `networkidle0` from ever settling), so a page that quietly lost
 * its tag would still pass there.
 *
 * ⚠️ It runs in the `unit` project, not `integration` with the other
 * source-reading tests, for one reason: it needs `DOMParser`, and that comes
 * from the jsdom environment. Asserting on the raw HTML text instead is the
 * trap — a loader commented out, or sitting in the body, or spelled
 * `data-async`, all satisfy a substring match while the browser loads nothing
 * or loads it blocking. Every check below is made against parsed elements.
 *
 * The publisher id is the part that must not drift: `ads.txt` at the domain
 * root is what authorises the account to sell inventory on this site, and the
 * `client=` of the loader is what claims it. They are written in two files with
 * nothing to keep them in step — this test is that nothing.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '..');

/** Every page the site serves; the redirect stubs in pages/ carry no head. */
const PAGES = [
  'index.html',
  'en/index.html',
  'cv/index.html',
  'experiencia/index.html',
  'projetos/index.html',
  'en/experience/index.html',
  'en/projects/index.html',
  'en/singularity/index.html',
];

const LOADER_PATH = '/pagead/js/adsbygoogle.js';

/**
 * The one record ads.txt must carry. `DIRECT` says the account owns the
 * inventory and f08c47fec0942fa0 is Google's TAG certification authority id;
 * a record missing either is one Google rejects, so matching `pub-\d+` alone
 * would accept an ads.txt that authorises nothing.
 */
const ADS_TXT_RECORD = /^google\.com,\s*(pub-\d+),\s*DIRECT,\s*f08c47fec0942fa0\s*$/gm;

const read = (file) => fs.readFileSync(path.join(SRC_DIR, file), 'utf8');

const parse = (file) => new DOMParser().parseFromString(read(file), 'text/html');

/** Every <script src> element pointing at the AdSense loader. */
const loadersIn = (doc) =>
  [...doc.querySelectorAll('script[src]')].filter((script) =>
    (script.getAttribute('src') ?? '').includes(LOADER_PATH),
  );

/** The publisher id ads.txt declares, e.g. pub-9509229216258895. */
const publisherId = (() => {
  const [match] = [...read('ads.txt').matchAll(ADS_TXT_RECORD)];
  if (!match) {
    throw new Error('ads.txt carries no valid "google.com, pub-..., DIRECT, <TAG id>" record');
  }
  return match[1];
})();

describe('Google AdSense loader', () => {
  test('ads.txt declares exactly one valid Google record', () => {
    expect([...read('ads.txt').matchAll(ADS_TXT_RECORD)]).toHaveLength(1);
  });

  test('ads.txt names no other google.com seller', () => {
    // A second google.com line — a RESELLER, or a different publisher — would
    // not be caught by the count above, which only sees valid records.
    const googleLines = (read('ads.txt').match(/^google\.com,/gm) ?? []).length;
    expect(googleLines).toBe(1);
  });

  describe.each(PAGES)('%s', (page) => {
    test('closes its <head>', () => {
      // Without this, a page missing </head> parses with everything in <body>
      // and the placement check below would be asserting about a head that the
      // parser invented.
      expect(read(page)).toContain('</head>');
    });

    test('carries exactly one AdSense loader, inside <head>', () => {
      const doc = parse(page);
      const loaders = loadersIn(doc);

      expect(loaders).toHaveLength(1);
      // A commented-out loader is a Comment node and never reaches here, so the
      // count above already fails for it. This is about <body>.
      expect(doc.head.contains(loaders[0])).toBe(true);
    });

    test('claims exactly the publisher id ads.txt authorises', () => {
      const [loader] = loadersIn(parse(page));
      const url = new URL(loader.getAttribute('src'));

      expect(url.origin + url.pathname).toBe(`https://pagead2.googlesyndication.com${LOADER_PATH}`);
      // getAll, not get: a second `client=` would leave the first one readable
      // while the browser sends both.
      expect(url.searchParams.getAll('client')).toEqual([`ca-${publisherId}`]);
    });

    test('is async and crossorigin, so it never blocks first paint', () => {
      const [loader] = loadersIn(parse(page));

      // hasAttribute, not a substring of the tag: `data-async` contains "async"
      // and defers nothing.
      expect(loader.hasAttribute('async')).toBe(true);
      expect(loader.getAttribute('crossorigin')).toBe('anonymous');
    });
  });
});
