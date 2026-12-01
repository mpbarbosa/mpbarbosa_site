/**
 * Build-stamp tests
 *
 * Three halves (the third is the one that catches real breakage):
 *  1. the module in scripts/build-stamp.js — what it renders, and that every
 *     failure path leaves the footer alone instead of blanking it
 *  2. the wiring: v2.js is the only script the eight pages load, so if it does
 *     not call initBuildStamp the feature is dead on every page at once
 *  3. the contract with shell_scripts/sync_to_staging.sh, which is the thing
 *     that writes /build.json. The field names cross a repo boundary with no
 *     import to keep them honest, so a test has to.
 *
 * @group functional
 */

import { describe, expect, jest, test } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'url';

import {
  BUILD_STAMP_CLASS,
  BUILD_STAMP_URL,
  formatStampDate,
  initBuildStamp,
  renderBuildStamp,
  stampDate,
} from '../scripts/build-stamp.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(SRC_DIR, '..');

const BUILD = {
  sha: '6553101',
  commit: '6553101e1b2c3d4e5f60718293a4b5c6d7e8f900',
  committedAt: '2026-11-30T20:30:00Z',
  builtAt: '2026-11-30T21:00:00Z',
  source: 'mpbarbosa_site',
};

function pageWith(footer = '<footer id="footer"><p>&copy; Marcelo</p></footer>', lang = 'pt-BR') {
  const dom = new JSDOM(`<!DOCTYPE html><html lang="${lang}"><body>${footer}</body></html>`);
  return dom.window.document;
}

function okResponse(payload) {
  return { ok: true, json: async () => payload };
}

describe('renderBuildStamp', () => {
  test('appends one stamp carrying the short sha and the commit datetime', () => {
    const doc = pageWith();
    const footer = doc.getElementById('footer');

    const stamp = renderBuildStamp(doc, footer, BUILD);

    expect(stamp).not.toBeNull();
    expect(stamp.tagName).toBe('P');
    expect(stamp.className).toBe(BUILD_STAMP_CLASS);
    expect(stamp.parentElement).toBe(footer);
    expect(stamp.querySelector('code').textContent).toBe('6553101');
    expect(stamp.textContent).toContain('commit 6553101');

    const time = stamp.querySelector('time');
    expect(time.getAttribute('datetime')).toBe(BUILD.committedAt);
  });

  test('keeps the sha verbatim, -dirty suffix included', () => {
    const doc = pageWith();
    const stamp = renderBuildStamp(doc, doc.getElementById('footer'), {
      ...BUILD,
      sha: '6553101-dirty',
    });
    expect(stamp.querySelector('code').textContent).toBe('6553101-dirty');
  });

  test('falls back to builtAt — the only date a pre-2026-11-30 build.json has', () => {
    const doc = pageWith();
    const stamp = renderBuildStamp(doc, doc.getElementById('footer'), {
      sha: '1ef0e8e',
      builtAt: '2026-10-26T17:56:22Z',
      source: 'mpbarbosa_site',
    });
    expect(stamp.querySelector('time').getAttribute('datetime')).toBe('2026-10-26T17:56:22Z');
  });

  test('shows the sha alone when there is no usable date', () => {
    const doc = pageWith();
    const stamp = renderBuildStamp(doc, doc.getElementById('footer'), { sha: 'unknown' });
    expect(stamp.textContent.trim()).toBe('commit unknown');
    expect(stamp.querySelector('time')).toBeNull();
  });

  test('renders nothing without a sha, so a bad payload cannot add an empty line', () => {
    const doc = pageWith();
    const footer = doc.getElementById('footer');
    expect(renderBuildStamp(doc, footer, { builtAt: BUILD.builtAt })).toBeNull();
    expect(footer.querySelector(`.${BUILD_STAMP_CLASS}`)).toBeNull();
  });

  test('is idempotent: a second render updates the same element', () => {
    const doc = pageWith();
    const footer = doc.getElementById('footer');

    renderBuildStamp(doc, footer, BUILD);
    renderBuildStamp(doc, footer, { ...BUILD, sha: 'abcdef1' });

    expect(footer.querySelectorAll(`.${BUILD_STAMP_CLASS}`)).toHaveLength(1);
    expect(footer.querySelectorAll('code')).toHaveLength(1);
    expect(footer.querySelector('code').textContent).toBe('abcdef1');
  });

  test('writes text, never markup — the sha is interpolated, so it must not parse', () => {
    const doc = pageWith();
    const stamp = renderBuildStamp(doc, doc.getElementById('footer'), {
      sha: '<img src=x onerror=alert(1)>',
    });
    expect(stamp.querySelector('img')).toBeNull();
    expect(stamp.querySelector('code').textContent).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('stampDate', () => {
  test('prefers committedAt over builtAt', () => {
    expect(stampDate(BUILD).iso).toBe(BUILD.committedAt);
  });

  test('rejects a malformed date rather than rendering "Invalid Date"', () => {
    expect(stampDate({ committedAt: 'last tuesday' })).toBeNull();
    expect(stampDate({})).toBeNull();
    expect(stampDate(null)).toBeNull();
  });

  test('accepts the offset form git --date=iso-strict emits', () => {
    const when = stampDate({ committedAt: '2026-11-30T17:30:00-03:00' });
    expect(when.date.toISOString()).toBe('2026-11-30T20:30:00.000Z');
  });
});

describe('formatStampDate', () => {
  test('writes one fixed ISO-ish form, in UTC, whatever the runner timezone is', () => {
    // 23:30 UTC is already the 1st in a +01:00 zone; the UTC date must win.
    expect(formatStampDate(new Date('2026-11-30T23:30:00Z'))).toBe('2026-11-30 23:30 UTC');
  });

  test('does not localise: both language versions of the site get this form', () => {
    const text = formatStampDate(new Date('2026-12-01T00:19:01-00:00'));
    expect(text).toBe('2026-12-01 00:19 UTC');
    // en-US short style would render this instant as "12/1/26, 12:19 AM".
    expect(text).not.toMatch(/AM|PM|\//);
  });
});

describe('initBuildStamp', () => {
  test('fetches the stamp uncached and renders it', async () => {
    const doc = pageWith();
    const fetchImpl = jest.fn(async () => okResponse(BUILD));

    const stamp = await initBuildStamp(doc, { fetchImpl });

    expect(fetchImpl).toHaveBeenCalledWith(BUILD_STAMP_URL, { cache: 'no-store' });
    expect(stamp).not.toBeNull();
    expect(doc.getElementById('footer').querySelector('code').textContent).toBe('6553101');
  });

  test('asks for a root-absolute path, so /en/ and /cv/ resolve it too', () => {
    expect(BUILD_STAMP_URL.startsWith('/')).toBe(true);
  });

  test('a 404 leaves the footer exactly as the HTML shipped it', async () => {
    const doc = pageWith();
    const before = doc.getElementById('footer').innerHTML;

    const stamp = await initBuildStamp(doc, {
      fetchImpl: async () => ({ ok: false, status: 404 }),
    });

    expect(stamp).toBeNull();
    expect(doc.getElementById('footer').innerHTML).toBe(before);
  });

  test('a thrown fetch resolves to null instead of rejecting', async () => {
    const doc = pageWith();
    await expect(
      initBuildStamp(doc, {
        fetchImpl: async () => {
          throw new Error('offline');
        },
      }),
    ).resolves.toBeNull();
  });

  test('malformed JSON resolves to null instead of rejecting', async () => {
    const doc = pageWith();
    await expect(
      initBuildStamp(doc, {
        fetchImpl: async () => ({
          ok: true,
          json: async () => {
            throw new SyntaxError('Unexpected token <');
          },
        }),
      }),
    ).resolves.toBeNull();
  });

  test('a page without #footer is a no-op and spends no request', async () => {
    const doc = pageWith('<div>no footer here</div>');
    const fetchImpl = jest.fn(async () => okResponse(BUILD));

    expect(await initBuildStamp(doc, { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test('no fetch in the environment is a no-op, not a crash', async () => {
    const doc = pageWith();
    delete doc.defaultView.fetch;
    await expect(initBuildStamp(doc, { fetchImpl: null })).resolves.toBeNull();
  });
});

describe('wiring', () => {
  const v2 = fs.readFileSync(path.join(SRC_DIR, 'scripts', 'v2.js'), 'utf8');

  test('v2.js imports and calls initBuildStamp', () => {
    expect(v2).toMatch(/import \{ initBuildStamp \} from '\.\/build-stamp\.js';/);
    expect(v2).toMatch(/initBuildStamp\(document\)/);
  });

  test('the call sits in the DOMContentLoaded boot, not at module top level', () => {
    const boot = v2.slice(v2.indexOf("addEventListener('DOMContentLoaded'"));
    expect(boot).toContain('initBuildStamp(document)');
  });
});

describe('build.json contract with sync_to_staging.sh', () => {
  const sync = fs.readFileSync(path.join(REPO_ROOT, 'shell_scripts', 'sync_to_staging.sh'), 'utf8');
  const stampFn = sync.slice(sync.indexOf('write_build_stamp() {'));

  test('the deploy writes it to the staging root, where BUILD_STAMP_URL points', () => {
    expect(stampFn).toContain('$STAGING_DIR/build.json');
    expect(BUILD_STAMP_URL).toBe('/build.json');
  });

  test('it emits every field the stamp reads', () => {
    ['"sha"', '"committedAt"', '"builtAt"'].forEach((field) => {
      expect(stampFn).toContain(field);
    });
  });

  test('committedAt is emitted in a format Date can parse', () => {
    expect(stampFn).toContain('--date=iso-strict');
  });
});
