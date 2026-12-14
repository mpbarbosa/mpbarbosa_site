/**
 * Onde Estou landing page (src/ondeestou/)
 *
 * The page is served at https://ondeestou.mpbarbosa.com/ by a vhost whose root
 * is the ondeestou/ folder (shell_scripts/nginx/ondeestou-subdomain.conf), the
 * same model as guia.mpbarbosa.com. On that host nothing outside the folder
 * exists: /assets/, /styles/, /scripts/ and /build.json all answer 404. A page
 * that borrows any of them looks fine at mpbarbosa.com/ondeestou/ and breaks
 * on the subdomain, which is the URL people are given. So the page must be
 * self-contained, and these tests are what keep it so.
 *
 * @group functional
 */

import { describe, expect, test } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '..');
const pageDir = path.join(srcDir, 'ondeestou');
const html = fs.readFileSync(path.join(pageDir, 'index.html'), 'utf8');
const doc = new JSDOM(html).window.document;

const CANONICAL = 'https://ondeestou.mpbarbosa.com/';

// Every URL the page makes the browser fetch or follow, with where it came from.
const references = () => [
  ...[...doc.querySelectorAll('[src]')].map((el) => el.getAttribute('src')),
  ...[...doc.querySelectorAll('link[href]')].map((el) => el.getAttribute('href')),
  ...[...doc.querySelectorAll('a[href]')].map((el) => el.getAttribute('href')),
  ...[...doc.querySelectorAll('[srcset]')].flatMap((el) =>
    el
      .getAttribute('srcset')
      .split(',')
      .map((part) => part.trim().split(/\s+/)[0]),
  ),
];

const isExternal = (url) => /^(https?:)?\/\//.test(url) || /^(mailto|tel):/.test(url);

describe('Onde Estou landing page', () => {
  test('never reaches outside its own folder', () => {
    const escaping = references().filter(
      (url) =>
        !isExternal(url) && !url.startsWith('#') && (url.startsWith('/') || url.includes('..')),
    );
    expect(escaping).toEqual([]);
  });

  test('every local file it references is in the folder', () => {
    const missing = references()
      .filter((url) => !isExternal(url) && !url.startsWith('#') && url !== './')
      .filter((url) => !fs.existsSync(path.join(pageDir, url.split(/[?#]/)[0])));
    expect(missing).toEqual([]);
  });

  test('loads no script from the main site', () => {
    const scripts = [...doc.querySelectorAll('script[src]')].map((el) => el.getAttribute('src'));
    expect(scripts).toEqual([]);
  });

  test('declares the subdomain as canonical, and the share image lives there', () => {
    expect(doc.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(CANONICAL);
    expect(doc.querySelector('meta[property="og:url"]').getAttribute('content')).toBe(CANONICAL);

    const ogImage = doc.querySelector('meta[property="og:image"]').getAttribute('content');
    expect(ogImage.startsWith(CANONICAL)).toBe(true);
    expect(fs.existsSync(path.join(pageDir, ogImage.slice(CANONICAL.length)))).toBe(true);
  });

  test('every image has alt text', () => {
    const bare = [...doc.querySelectorAll('img')].filter(
      (img) => !(img.getAttribute('alt') || '').trim(),
    );
    expect(bare.map((img) => img.getAttribute('src'))).toEqual([]);
  });

  test('does not claim the app is already on the store', () => {
    // The app is in development: the store listing exists, the Play account
    // does not yet. A store link or a "baixe agora" would be a false promise.
    expect(html).not.toMatch(/play\.google\.com\/store/);
    expect(html).not.toMatch(/baixe (agora|já)|disponível no google play/i);
  });

  test('sync_to_staging.sh copies the folder', () => {
    const script = fs.readFileSync(
      path.join(srcDir, '..', 'shell_scripts', 'sync_to_staging.sh'),
      'utf8',
    );
    expect(script).toMatch(/copy_directory "\$SOURCE_DIR\/ondeestou" "\$STAGING_DIR\/ondeestou"/);
    expect(script).toMatch(/^\s+copy_ondeestou_page$/m);
  });

  test('the vhost serves the folder the sync writes', () => {
    const vhost = fs.readFileSync(
      path.join(srcDir, '..', 'shell_scripts', 'nginx', 'ondeestou-subdomain.conf'),
      'utf8',
    );
    expect(vhost).toMatch(/server_name ondeestou\.mpbarbosa\.com;/);
    expect(vhost).toMatch(/root\s+\/var\/www\/mpbarbosa\.com\/ondeestou;/);
    expect(vhost).toContain('include /etc/nginx/snippets/mpbarbosa-deny-dotfiles.conf;');
    expect(vhost).toMatch(/^\s*access_log \/var\/log\/nginx\/ondeestou\.access\.log;/m);
  });
});
