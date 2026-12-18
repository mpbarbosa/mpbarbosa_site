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
const CANONICAL = 'https://ondeestou.mpbarbosa.com/';

// Every page served from the folder. testar/ is the tester guide, linked from
// the landing page's #testar section; it reaches the shared favicon and images
// with ../, which stays inside the folder and so inside the subdomain.
const PAGES = ['index.html', 'testar/index.html'].map((file) => {
  const html = fs.readFileSync(path.join(pageDir, file), 'utf8');
  return {
    file,
    html,
    dir: path.dirname(path.join(pageDir, file)),
    doc: new JSDOM(html).window.document,
    canonical: CANONICAL + file.replace(/index\.html$/, ''),
  };
});

// Every URL a page makes the browser fetch or follow.
const references = ({ doc, html }) => [
  ...[...doc.querySelectorAll('[src]')].map((el) => el.getAttribute('src')),
  ...[...doc.querySelectorAll('link[href]')].map((el) => el.getAttribute('href')),
  ...[...doc.querySelectorAll('a[href]')].map((el) => el.getAttribute('href')),
  ...[...doc.querySelectorAll('[srcset]')].flatMap((el) =>
    el
      .getAttribute('srcset')
      .split(',')
      .map((part) => part.trim().split(/\s+/)[0]),
  ),
  // url(...) in the inline stylesheet and in style="" attributes: the hero map
  // and the step cards are CSS backgrounds, which the selectors above miss.
  // data: URIs are inline, not fetched, so they are left out.
  ...[...html.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)]
    .map((m) => m[1])
    .filter((url) => !url.startsWith('data:') && !url.startsWith('#')),
];

const isExternal = (url) => /^(https?:)?\/\//.test(url) || /^(mailto|tel):/.test(url);
const localRefs = (page) =>
  references(page).filter((url) => !isExternal(url) && !url.startsWith('#'));
const resolve = (page, url) => {
  const target = path.resolve(page.dir, url.split(/[?#]/)[0]);
  return url.endsWith('/') || url === '.' ? path.join(target, 'index.html') : target;
};

describe.each(PAGES)('Onde Estou page $file', (page) => {
  const { doc, html } = page;

  test('never reaches outside its own folder', () => {
    // Root-absolute paths work on the subdomain but not at
    // mpbarbosa.com/ondeestou/; ../ is fine only while it stays in the folder.
    const escaping = localRefs(page).filter(
      (url) =>
        url.startsWith('/') || !(resolve(page, url) + path.sep).startsWith(pageDir + path.sep),
    );
    expect(escaping).toEqual([]);
  });

  test('every local file it references is in the folder', () => {
    const missing = localRefs(page).filter((url) => !fs.existsSync(resolve(page, url)));
    expect(missing).toEqual([]);
  });

  test('loads no script from the main site', () => {
    const scripts = [...doc.querySelectorAll('script[src]')].map((el) => el.getAttribute('src'));
    expect(scripts).toEqual([]);
  });

  test('declares its own subdomain URL as canonical, and the share image lives there', () => {
    expect(doc.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(page.canonical);
    expect(doc.querySelector('meta[property="og:url"]').getAttribute('content')).toBe(
      page.canonical,
    );

    const ogImage = doc.querySelector('meta[property="og:image"]').getAttribute('content');
    expect(ogImage.startsWith(CANONICAL)).toBe(true);
    expect(fs.existsSync(path.join(pageDir, ogImage.slice(CANONICAL.length)))).toBe(true);
  });

  test('every image has an alt attribute', () => {
    // alt="" is allowed only where the image sits beside its own text label.
    const bare = [...doc.querySelectorAll('img')].filter(
      (img) =>
        !img.hasAttribute('alt') ||
        (!img.getAttribute('alt').trim() && !img.parentElement.textContent.trim()),
    );
    expect(bare.map((img) => img.getAttribute('src'))).toEqual([]);
  });

  test('does not claim the app is already on the store', () => {
    expect(html).not.toMatch(/baixe (agora|já)|disponível no google play/i);
  });
});

describe('Onde Estou landing page', () => {
  const { html } = PAGES[0];

  test('links no store listing', () => {
    // The app is in development: a store link on the landing page reads as a
    // promise that anyone can install it. Only the tester guide may link the
    // listing, which opens for testers alone.
    expect(html).not.toMatch(/play\.google\.com\/(store|apps\/(internaltest|testing))/);
  });

  test('sends people to the tester guide', () => {
    expect(PAGES[0].doc.querySelector('a[href="testar/"]')).not.toBeNull();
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
