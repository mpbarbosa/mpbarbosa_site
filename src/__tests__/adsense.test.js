/**
 * The AdSense tag, on every page, with the publisher id ads.txt authorises.
 *
 * This guard exists because nothing else proves the tag is there. The
 * accessibility suite loads every page in a real Chrome, but it deliberately
 * blocks Google's ad hosts (axe cannot inject into their cross-origin frames,
 * and they keep `networkidle0` from ever settling), so a page that quietly lost
 * its tag would still pass there.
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

const read = (file) => fs.readFileSync(path.join(SRC_DIR, file), 'utf8');

/** The publisher id ads.txt declares, e.g. pub-9509229216258895. */
const publisherId = (() => {
  const match = read('ads.txt').match(/^google\.com,\s*(pub-\d+),/m);
  if (!match) {
    throw new Error('ads.txt has no "google.com, pub-..., DIRECT" line to read the id from');
  }
  return match[1];
})();

describe('Google AdSense loader', () => {
  test('ads.txt declares exactly one Google publisher id', () => {
    const lines = read('ads.txt').match(/^google\.com,\s*pub-\d+,/gm) ?? [];
    expect(lines).toHaveLength(1);
  });

  describe.each(PAGES)('%s', (page) => {
    const html = () => read(page);

    test('loads the AdSense script exactly once, inside <head>', () => {
      const source = html();
      const loaders = source.match(/pagead\/js\/adsbygoogle\.js/g) ?? [];
      expect(loaders).toHaveLength(1);

      const head = source.slice(0, source.indexOf('</head>'));
      expect(head).toContain('pagead/js/adsbygoogle.js');
    });

    test('claims the publisher id ads.txt authorises', () => {
      expect(html()).toContain(
        `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-${publisherId}`,
      );
    });

    test('is async and crossorigin, so it never blocks first paint', () => {
      // The tag spans several lines once Prettier has had it, so match the
      // whole element rather than a single line.
      const tag = html().match(
        /<script[^>]*adsbygoogle\.js[^>]*>|<script\b[\s\S]{0,400}?adsbygoogle\.js[\s\S]{0,200}?>/,
      );
      expect(tag).not.toBeNull();
      expect(tag[0]).toMatch(/\basync\b/);
      expect(tag[0]).toMatch(/crossorigin="anonymous"/);
    });
  });
});
