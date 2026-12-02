/**
 * @jest-environment jsdom
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Helper function to get project root directory
const getProjectRoot = () => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  return path.resolve(__dirname, '../..');
};

// Helper function to load HTML file content
const loadHTMLFile = (filePath) => {
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf8');
  }
  return null;
};

describe('Project Navigation Integration Tests', () => {
  const projectRoot = getProjectRoot();
  const srcDir = path.join(projectRoot, 'src');

  // The project list used to live on the landing page. It moved to /projetos/
  // when that page was split out, so these checks follow the content rather
  // than the address — the guarantee is unchanged: every sibling project is
  // reachable through a link whose text says what it is.
  describe('Projects Page Project Links', () => {
    let indexHTML;

    beforeEach(() => {
      const indexPath = path.join(srcDir, 'projetos', 'index.html');
      indexHTML = loadHTMLFile(indexPath);

      if (indexHTML) {
        document.body.innerHTML = indexHTML;
      }
    });

    afterEach(() => {
      // Clean up DOM
      document.body.innerHTML = '';
    });

    test('should have Music in Numbers project link on the projects page', () => {
      if (!indexHTML) {
        console.warn('projetos/index.html not found, skipping test');
        return;
      }

      // Check that Music in Numbers project link exists
      const musicLink = document.querySelector('a[href*="music_in_numbers"]');

      expect(musicLink).toBeTruthy();
      expect(musicLink.href).toContain('music_in_numbers');
      expect(musicLink.textContent).toContain('Music in Numbers');
    });

    test('should use consistent styling for project links', () => {
      if (!indexHTML) {
        return;
      }

      const projectLinks = document.querySelectorAll(
        'a[href*="music_in_numbers"], a[href*="guia_js"], a[href*="monitora_vagas"]',
      );

      // Test passes if we have at least one project link and it's properly formatted
      expect(projectLinks.length).toBeGreaterThan(0);

      projectLinks.forEach((link) => {
        expect(link.href).toBeTruthy();
        expect(link.textContent.trim()).toBeTruthy();
      });
    });

    test('should have descriptive link text for accessibility', () => {
      if (!indexHTML) {
        return;
      }

      const musicLink = document.querySelector('a[href*="music_in_numbers"]');
      const guiaLink = document.querySelector('a[href*="guia_js"]');
      const monitoraLink = document.querySelector('a[href*="monitora_vagas"]');

      if (musicLink) {
        expect(musicLink.textContent.trim().length).toBeGreaterThan(5);
        expect(musicLink.textContent.toLowerCase()).toMatch(/music|numbers|spotify|analytics/);
      }

      if (guiaLink) {
        expect(guiaLink.textContent.trim().length).toBeGreaterThan(3);
        expect(guiaLink.textContent.toLowerCase()).toMatch(/guia|tur|guide|travel|onde|estou/);
      }

      if (monitoraLink) {
        expect(monitoraLink.textContent.trim().length).toBeGreaterThan(5);
        expect(monitoraLink.textContent.toLowerCase()).toMatch(/monitora|vagas|job|monitor/);
      }
    });
  });

  describe('Project Redirect Pages Structure', () => {
    // `target` em vez de `../${project}`: os stubs encaminhavam todos para um
    // diretório irmão, mas o Guia Turístico passou a ser produto em produção no
    // seu próprio subdomínio. O destino de cada stub fica explícito aqui para que
    // a asserção continue exata — afrouxá-la para "contém qualquer coisa" deixaria
    // de guardar o que guarda.
    const redirectPages = [
      { file: 'music-in-numbers.html', target: '../music_in_numbers' },
      { file: 'guia-turistico.html', target: 'https://guia.mpbarbosa.com' },
      { file: 'monitora-vagas.html', target: '../monitora_vagas' },
    ];

    redirectPages.forEach(({ file, target }) => {
      describe(`${file} redirect page`, () => {
        let pageContent;

        beforeEach(() => {
          const pagePath = path.join(srcDir, 'pages', file);
          pageContent = loadHTMLFile(pagePath);
        });

        test('should have basic redirect structure', () => {
          if (!pageContent) {
            console.warn(`${file} not found, skipping test`);
            return;
          }

          // Should have at least a meta refresh tag
          expect(pageContent).toContain('<meta');
          expect(pageContent).toMatch(/http-equiv="refresh"/i);
        });

        test('should have meta refresh redirect to its target', () => {
          if (!pageContent) {
            return;
          }

          const metaRefreshMatch = pageContent.match(/<meta[^>]*http-equiv="refresh"[^>]*>/i);
          expect(metaRefreshMatch).toBeTruthy();

          if (metaRefreshMatch) {
            const refreshContent = metaRefreshMatch[0];
            expect(refreshContent).toContain(target);
          }
        });

        test('should have a redirect URL specific to its target', () => {
          if (!pageContent) {
            return;
          }

          // Sibling directory for the older stubs, canonical production URL
          // for the ones whose product now has its own subdomain.
          expect(pageContent).toContain(target);
        });

        test('should have correct redirect timing', () => {
          if (!pageContent) {
            return;
          }

          // Should have immediate redirect (0 seconds)
          expect(pageContent).toMatch(/content="0;/);
        });
      });
    });
  });

  describe('Project Navigation Accessibility', () => {
    test('should have proper ARIA labels and semantic markup', () => {
      const indexPath = path.join(srcDir, 'index.html');
      const indexHTML = loadHTMLFile(indexPath);

      if (!indexHTML) {
        return;
      }

      document.body.innerHTML = indexHTML;

      const projectSection = document.querySelector(
        '#projects, [aria-label*="project"], .projects-section',
      );

      if (projectSection) {
        // Should have proper heading structure
        const headings = projectSection.querySelectorAll('h1, h2, h3, h4, h5, h6');
        expect(headings.length).toBeGreaterThan(0);

        // Links should have descriptive text or aria-label
        const projectLinks = projectSection.querySelectorAll('a[href*="pages/"]');
        projectLinks.forEach((link) => {
          const hasDescriptiveText = link.textContent.trim().length > 3;
          const hasAriaLabel = link.hasAttribute('aria-label');
          const hasTitle = link.hasAttribute('title');

          expect(hasDescriptiveText || hasAriaLabel || hasTitle).toBeTruthy();
        });
      }
    });

    test('should have keyboard navigation support', () => {
      const indexPath = path.join(srcDir, 'index.html');
      const indexHTML = loadHTMLFile(indexPath);

      if (!indexHTML) {
        return;
      }

      document.body.innerHTML = indexHTML;

      const projectLinks = document.querySelectorAll('a[href*="pages/"]');

      projectLinks.forEach((link) => {
        // Links should be focusable by default
        expect(link.tabIndex >= 0 || !link.hasAttribute('tabindex')).toBeTruthy();

        // Should not have disabled or hidden states that break keyboard navigation
        expect(link.style.display).not.toBe('none');
        expect(link.style.visibility).not.toBe('hidden');
        expect(link.hasAttribute('disabled')).toBe(false);
      });
    });
  });

  describe('Project Integration with Sibling Architecture', () => {
    test('should have sibling project redirect pages for all projects', () => {
      const redirectPages = ['music-in-numbers.html', 'guia-turistico.html', 'monitora-vagas.html'];
      const pagesDir = path.join(srcDir, 'pages');

      redirectPages.forEach((page) => {
        const pagePath = path.join(pagesDir, page);
        if (fs.existsSync(pagePath)) {
          const content = fs.readFileSync(pagePath, 'utf8');
          expect(content).toContain('http-equiv="refresh"');
        }
      });
    });

    test('should have sibling project links on the projects page', () => {
      // The project list moved from the landing page to /projetos/ when that
      // page was split out. The guarantee is unchanged — every sibling project
      // is still reachable by a link — so the check follows the content.
      const indexPath = path.join(srcDir, 'projetos', 'index.html');
      if (!fs.existsSync(indexPath)) {
        console.warn('projetos/index.html not found, skipping test');
        return;
      }

      const content = fs.readFileSync(indexPath, 'utf8');
      // Projects are deployed as top-level sibling directories
      const siblingProjects = ['music_in_numbers', 'guia_js', 'monitora_vagas'];
      const foundProjects = siblingProjects.filter((p) => content.includes(p));
      expect(foundProjects.length).toBeGreaterThan(0);
    });
  });

  describe('Performance and Loading Considerations', () => {
    test('should have minimal but functional redirect pages', () => {
      const redirectPages = ['music-in-numbers.html', 'guia-turistico.html', 'monitora-vagas.html'];

      redirectPages.forEach((page) => {
        const pagePath = path.join(srcDir, 'pages', page);
        const content = loadHTMLFile(pagePath);

        if (content) {
          // Should have meta refresh tag
          expect(content).toMatch(/http-equiv="refresh"/i);

          // Should be a minimal but functional redirect
          expect(content.trim().length).toBeGreaterThan(10);
        }
      });
    });

    test('should have reasonable redirect timing', () => {
      const redirectPages = ['music-in-numbers.html', 'guia-turistico.html', 'monitora-vagas.html'];

      redirectPages.forEach((page) => {
        const pagePath = path.join(srcDir, 'pages', page);
        const content = loadHTMLFile(pagePath);

        if (content) {
          const refreshMatch = content.match(/content="(\d+);/);

          if (refreshMatch) {
            const refreshTime = parseInt(refreshMatch[1]);
            // Should redirect within reasonable time (0-5 seconds)
            expect(refreshTime).toBeGreaterThanOrEqual(0);
            expect(refreshTime).toBeLessThanOrEqual(5);
          }
        }
      });
    });
  });

  describe('Resume page (/cv/)', () => {
    const cvPath = () => path.join(srcDir, 'cv', 'index.html');

    test('should be a real HTML page, not a redirect stub', () => {
      const content = loadHTMLFile(cvPath());
      expect(content).not.toBeNull();
      // A meta-refresh or location.replace here would make /cv/ a soft 404
      // for crawlers, which is what it used to be.
      expect(content).not.toMatch(/http-equiv="refresh"/i);
      expect(content).not.toMatch(/location\.replace/);
      expect(content).toMatch(/<h1[^>]*>\s*Marcelo Pereira Barbosa/);
    });

    test('should be indexable by search engines', () => {
      const content = loadHTMLFile(cvPath());
      expect(content).not.toBeNull();
      expect(content).not.toMatch(/name="robots"[^>]*noindex/i);
      expect(content).toContain('<link rel="canonical" href="https://mpbarbosa.com/cv/" />');
    });

    test('should still offer the PDF for download', () => {
      const content = loadHTMLFile(cvPath());
      expect(content).toContain('cv-marcelo-pereira-barbosa.pdf');
      expect(fs.existsSync(path.join(srcDir, 'cv', 'cv-marcelo-pereira-barbosa.pdf'))).toBe(true);
    });

    test('should be listed in sitemap.xml so Google can discover it', () => {
      const sitemap = loadHTMLFile(path.join(srcDir, 'sitemap.xml'));
      expect(sitemap).not.toBeNull();
      expect(sitemap).toContain('<loc>https://mpbarbosa.com/cv/</loc>');
    });
  });

  // ── Products in production: one source of truth ─────────────────────────────
  //
  // The JSON-LD ItemList on /projetos/ IS the list of products in production:
  // structured data a crawler reads, carrying each product's canonical URL, and
  // it has to be edited anyway when a product ships. So every other claim on the
  // site is measured against it here, rather than against a count hardcoded in
  // this file — ship a fourth product and these tests ask for the fourth link
  // and for the word "quatro" on their own.
  //
  // This block exists because of a measured defect, 2026-12-02. Four pages
  // shipped a `description` saying "três produtos" beside an `og:description`
  // still saying "dois": the same claim contradicting itself inside one HTTP
  // response. og: is the copy LinkedIn, X, WhatsApp and Slack render, since no
  // page here has twitter:description, so the stalest wording was the most
  // publicly visible one. The suite stayed green throughout — the only
  // assertions on these URLs live in staging_content.test.js, and every one of
  // them sits behind `if (!stagingInSync) return;`, which is false during any
  // unmerged change and whose whole block is describe.skip'd in CI, where there
  // is no staging clone. Nothing in the suite read src/. These tests do.
  describe('Products in production — one source of truth', () => {
    // Throws instead of returning null. A missing file is the defect this block
    // guards, not a reason to pass quietly: the `if (!content) return;` guards
    // used elsewhere in this suite are what let the gap above survive.
    const readSrc = (relPath) => {
      const full = path.join(srcDir, ...relPath.split('/'));
      if (!fs.existsSync(full)) {
        throw new Error(`missing: src/${relPath}`);
      }
      return fs.readFileSync(full, 'utf8');
    };

    // Every ItemList in a page's JSON-LD, however deeply nested: the one on
    // /projetos/ hangs off its CollectionPage instead of sitting at the top of
    // @graph, so finding it takes a walk rather than an index.
    const productsOf = (html) => {
      const lists = [];
      const walk = (node) => {
        if (Array.isArray(node)) {
          node.forEach(walk);
        } else if (node && typeof node === 'object') {
          if (node['@type'] === 'ItemList') {
            lists.push(node);
          }
          Object.values(node).forEach(walk);
        }
      };
      const blocks = html.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) || [];
      blocks.forEach((block) => {
        walk(JSON.parse(block.replace(/^[^>]*>/, '').replace(/<\/script>$/, '')));
      });
      return lists
        .flatMap((list) => list.itemListElement || [])
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((entry) => ({
          name: entry.item && entry.item.name,
          url: entry.item && entry.item.url,
        }));
    };

    const products = () => productsOf(readSrc('projetos/index.html'));

    // A count claim in prose, either language. A claim about a SUBSET has to be
    // worded "dois deles" / "two of them" — which is how the copy already words
    // it ("dois deles full-stack", "nos dois maiores") — because
    // "<number> produtos" is read here as a claim about the whole list.
    const NUMBER_WORDS = {
      um: 1,
      uma: 1,
      dois: 2,
      duas: 2,
      três: 3,
      tres: 3,
      quatro: 4,
      cinco: 5,
      one: 1,
      two: 2,
      three: 3,
      four: 4,
      five: 5,
    };
    const COUNT_CLAIM =
      /\b(um|uma|dois|duas|três|tres|quatro|cinco|one|two|three|four|five)\s+(?:live\s+)?(?:produtos?|products?)\b/gi;

    // Files that LINK the products. The CV names them in prose without linking,
    // so it carries no URL and is checked for its count claim only.
    const ENUMERATING_FILES = [
      'index.html',
      'en/index.html',
      'projetos/index.html',
      'en/projects/index.html',
      'llms.txt',
      'llms-full.txt',
    ];

    const COUNT_CLAIMING_FILES = [
      'index.html',
      'en/index.html',
      'projetos/index.html',
      'en/projects/index.html',
      'cv/index.html',
      'experiencia/index.html',
      'en/experience/index.html',
      'en/singularity/index.html',
      'llms.txt',
      'llms-full.txt',
    ];

    test('the /projetos/ ItemList is a usable source of truth', () => {
      const list = products();
      expect(list.length).toBeGreaterThanOrEqual(1);
      list.forEach(({ name, url }) => {
        expect(typeof name).toBe('string');
        expect(name.trim()).not.toBe('');
        expect(url).toMatch(/^https:\/\/[a-z0-9-]+\.mpbarbosa\.com$/);
      });
      // A duplicate entry would inflate the count every assertion below is
      // measured against.
      expect(new Set(list.map(({ url }) => url)).size).toBe(list.length);
    });

    test('both language versions of /projetos/ enumerate the same products', () => {
      expect(productsOf(readSrc('en/projects/index.html'))).toEqual(products());
    });

    test.each(ENUMERATING_FILES)('src/%s links every product in production', (file) => {
      const content = readSrc(file);
      products().forEach(({ url }) => {
        expect(content).toContain(url);
      });
    });

    test.each(COUNT_CLAIMING_FILES)(
      'every product count src/%s states matches that list',
      (file) => {
        const expected = products().length;
        const content = readSrc(file);
        // Not an assertion that a claim exists — /en/singularity/ makes none,
        // and that is fine. Every claim that IS made has to agree with the list.
        [...content.matchAll(COUNT_CLAIM)].forEach((match) => {
          const phrase = match[0].trim();
          const count = NUMBER_WORDS[match[1].toLowerCase()];
          // Compared as objects so a failure names the file and the phrase.
          expect({ file, phrase, count }).toEqual({ file, phrase, count: expected });
        });
      },
    );

    test('the count is claimed in prose in both languages, so the check above bites', () => {
      expect(readSrc('index.html').match(COUNT_CLAIM) || []).not.toHaveLength(0);
      expect(readSrc('en/index.html').match(COUNT_CLAIM) || []).not.toHaveLength(0);
    });
  });
});
