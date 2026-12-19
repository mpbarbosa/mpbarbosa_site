/**
 * Link-preview image contract, for every page that ships an og:image.
 *
 * The card is what WhatsApp, Facebook and LinkedIn show for a shared link, and
 * nothing on the page itself renders it, so a broken one goes unnoticed until
 * somebody shares the link. Each og:image must name a file this repo ships,
 * stay under the ~300 KB past which WhatsApp drops the thumbnail, and declare
 * the dimensions the JPEG really has.
 *
 * @group functional
 */

import { describe, expect, test } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Host -> folder it serves. ondeestou.mpbarbosa.com's vhost root is src/ondeestou.
const HOST_ROOTS = {
  'mpbarbosa.com': SRC_DIR,
  'ondeestou.mpbarbosa.com': path.join(SRC_DIR, 'ondeestou'),
};

function findPages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', '__tests__', 'coverage'].includes(entry.name)) return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findPages(full);
    return entry.name === 'index.html' ? [full] : [];
  });
}

function meta(html, key) {
  const re = new RegExp(`<meta\\s+property="${key}"\\s+content="([^"]*)"`);
  return html.match(re)?.[1];
}

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

const pages = findPages(SRC_DIR)
  .map((file) => ({ rel: path.relative(SRC_DIR, file), html: fs.readFileSync(file, 'utf8') }))
  .filter(({ html }) => meta(html, 'og:image'));

describe('og:image on every page', () => {
  test('the walk finds the pages (guards against a silently empty table)', () => {
    expect(pages.length).toBeGreaterThanOrEqual(9);
  });

  describe.each(pages)('$rel', ({ html }) => {
    const url = new URL(meta(html, 'og:image'));
    const root = HOST_ROOTS[url.host];
    const file = root && path.join(root, decodeURIComponent(url.pathname));

    test('is an absolute https URL on a host this repo serves', () => {
      expect(url.protocol).toBe('https:');
      expect(Object.keys(HOST_ROOTS)).toContain(url.host);
    });

    test('names a file that exists in the repo', () => {
      expect(fs.existsSync(file)).toBe(true);
    });

    test('is under 300 KB', () => {
      expect(fs.statSync(file).size).toBeLessThan(300 * 1024);
    });

    test('declares the dimensions the JPEG really has', () => {
      expect(jpegSize(fs.readFileSync(file))).toEqual({
        width: Number(meta(html, 'og:image:width')),
        height: Number(meta(html, 'og:image:height')),
      });
    });
  });

  // Pages whose preview must not fall back to the shared profile card.
  test.each([
    [path.join('en', 'singularity', 'index.html'), 'og-card-singularity.jpg'],
    [path.join('cv', 'index.html'), 'og-card-cv.jpg'],
    [path.join('projetos', 'index.html'), 'og-card-projetos.jpg'],
    [path.join('en', 'projects', 'index.html'), 'og-card-en-projects.jpg'],
  ])('%s has its own card (%s)', (rel, card) => {
    const page = pages.find((p) => p.rel === rel);
    expect(meta(page.html, 'og:image')).toBe(`https://mpbarbosa.com/images/${card}`);
  });
});
