# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

The real npm scripts live in `src/package.json` — run them from `src/`. The root `package.json` is a thin wrapper that just `cd src && ...` for a few common scripts (`test`, `test:ci`, `test:coverage`, `test:watch`, `start`, `lint:md`), so `npm test`/`npm start` also work from the repo root.

```bash
cd src

npm test                  # run full test suite (all Jest projects)
npm run test:unit         # unit project: main.test.js, InitializationUtilities.test.js, fixtures/
npm run test:integration  # integration project: html_functionality, project_navigation, shell_integration
npm run test:shell        # shell-scripts project: shell_scripts, sync_to_public, staging_content
npm run test:docs         # documentation project
npm run test:a11y         # accessibility project (real Chrome via puppeteer + axe-core) — needs `npm start` on :8080
npm run test:pa11y        # pa11y audit via headless browser — needs `npm start` running on :8080 first
npm run test:coverage     # with coverage report
npm run test:watch        # watch mode

npm run lint              # ESLint on .js/.mjs
npm run lint:fix          # auto-fix lint issues
npm run lint:md           # markdownlint (mdl) on tracked markdown
npm run format            # Prettier write (all supported types)
npm run format:check      # Prettier check

npm start                 # live-server (serves src/, defaults to http://localhost:8080)
```

Jest uses `--experimental-vm-modules` because the project is `"type": "module"` (ES Modules). Run a single test file:

```bash
cd src && node --experimental-vm-modules node_modules/jest/bin/jest.js __tests__/html_functionality.test.js
```

The pre-commit hook (`.husky/pre-commit`) runs `cd src && npx lint-staged` — i.e. `eslint --fix` + `prettier --write` on staged files only. It does **not** run the test suite.

## Architecture

### Site structure

The site is a **static HTML5 personal portfolio** (`src/index.html`) with no build step. The current live version is `v2` — a custom vanilla-JS design (`src/scripts/v2.js`, `src/styles/v2.css`). The old HTML5 UP Dimension template (`src/v1/`, 51 MB) is **gone** as of 2026-10-19/20, in three steps: unlinked from the footer (v1.1.31), unpublished (v1.1.32 — `/v1/` now returns **404**), and then deleted from this repo. The reason was content, not housekeeping — it read *"desenvolvedor de software há mais de 25 anos"*, the framing rule 3 of `../linkedin/prompts/site-p0.md` forbids, and *"apaixonado por tecnologia"*, which the P0 batch removed from the live site. It survives only in git history (`git show ff6602a:src/v1/index.html`); **restoring it would restore that copy**, so fix the text first if it ever comes back.

Its leftovers went with it on 2026-10-20: `src/assets/sass` (132 KB) and `src/assets/js` (120 KB — `jquery.min.js`, `util.js` and a `main.js` whose header reads *"Dimension by HTML5 UP"*) were deleted, and `sync_to_staging.sh` lost the nine places that copied, verified or counted them.

⚠️ **`src/assets/webfonts` (2.9 MB) is NOT a leftover**, however much it looks like one: `assets/css/fontawesome-all.min.css`, which v2 does load, references `../webfonts/fa-{brands,regular,solid}`. Deleting it breaks every icon on the site. 📌 **The only thing v2 loads out of `assets/` is that one FontAwesome stylesheet** — 16 references, measured, including the `<noscript>` fallback. `assets/css/main.css` and `assets/css/noscript.css` were the last v1 leftovers and were deleted on 2026-10-20 (v1.1.34), leaving `assets/` as exactly what v2 needs: one stylesheet and its webfonts. ⚠️ **There used to be a second `main.css` at `src/styles/main.css`** — a different file from the `assets/css` one, and a standing trap for anything that greps by filename. It and `src/components/` were deleted on 2026-10-20 as a measured dead chain: nothing in `src/` referenced `components/`, neither v2 page loaded it, `sync_to_staging.sh` never copied it, and those four files plus the deleted `index.old.html` were the only referrers `styles/main.css` had. `src/styles/` held `v2.css` alone until the layout system landed; it now holds that plus one stylesheet per alternate layout (`layout-interior.css`). See **Multi-layout** below before adding anything else there.

There are two language versions, both loading the same `scripts/v2.js` + `styles/v2.css` + `styles/layout-interior.css`:
- `src/index.html` — **primary**, Portuguese (pt-BR); the canonical portfolio.
- `src/en/index.html` — English; doubles as the Singularity investor-facing landing for the `ai_workflow` mission. See `CONTEXT.md` for the domain glossary (Mission, Singularity section, Fund request, etc.) — use that terminology when editing `/en/`.

Key source layers under `src/`:
- `index.html` — single-page portfolio with sections: Intro, Projetos, About, Contact
- `scripts/v2.js` — the script actually loaded by every page; vanilla ES module handling random background rotation and contact-form UX (no jQuery), and the entrypoint that calls `initLayouts()`. The contact form posts via Formspree (`@formspree/ajax` loaded from unpkg).
- `scripts/layouts.js` — the layout registry and switcher (see **Multi-layout** below)
- `scripts/build-stamp.js` — reads `/build.json` and stamps `commit <sha> · <date> UTC` into every page's footer (see **The build stamp** below)
- `scripts/main.mjs` — modular smooth-scroll + contact-form helpers, exercised by `main.test.js`; not currently referenced by either HTML page (kept for testing/backward compatibility).
- `scripts/initialization/InitializationUtilities.js` — utility helpers tested by `InitializationUtilities.test.js`
- `styles/v2.css` — custom CSS for the default v2 layout; the base every layout builds on
- `styles/layout-interior.css` — the Interior layout's overrides, inert unless selected
- `assets/` — FontAwesome CSS (`css/fontawesome-all.min.css`, the one asset v2 loads) and its `webfonts/`. Nothing else: the SASS sources, the jQuery JS and the template's `main.css`/`noscript.css` all went with v1.
- `ondeestou/` — landing page of the Onde Estou Android app (in development; sibling repo `../ondeestou`), served at **`https://ondeestou.mpbarbosa.com/`** by a vhost whose root is this folder (`shell_scripts/nginx/ondeestou-subdomain.conf`, the `guia.mpbarbosa.com` model). ⚠️ On that host nothing outside the folder exists, so the page is **self-contained** — inline CSS, no `v2.js`, no layout system, no `/assets/` — and `ondeestou_page.test.js` fails if it reaches outside. It is deliberately not one of the eight pages the layout and AdSense tests enumerate. Screenshots and icon come from `../ondeestou/docs/store/`. Its look is the Figma community kit "Panto - Furniture Landing Page Design"; ⚠️ the kit's orange `#e58411` is 2.75:1 on white, so, as with Interior's gold, it is split into `--orange` (decoration only) and `--orange-ink` `#a85d07` (anything that is text). The test also reads `url(...)` in the inline CSS, because the hero map and the step cards are CSS backgrounds. Two pages, both checked by that test: `index.html` and the tester guide `testar/index.html` (reaching the shared favicon and images with `../`, which the test allows only while it stays in the folder). ⚠️ The guide's Play facts (the troubleshooting messages, Brazil-only availability) were checked in the Play Console on 2026-12-18, and the version on 2026-12-27. The closed test opened with 1.2.0 on 2026-12-18 and got 1.3.0, 1.3.1 and 1.3.2 on 2026-12-19, 1.4.0 on 2026-12-20, 1.5.0 on 2026-12-24, 1.6.0 on 2026-12-26 and 1.7.0 on 2026-12-27; it runs 1.7.0 (both pages say 1.7.0), Google's first review passed (so the Play shows "Onde Estou", not "com.mpb.ondeestou (unreviewed)"), and the guide points at its sign-up link (`play.google.com/apps/testing/com.mpb.ondeestou`). The internal test is still active but does not count toward the 12 testers for 14 days, so nothing should send people to its `apps/internaltest/…` link.
- `pages/` — HTML redirect stubs (`music-in-numbers.html`, `guia-turistico.html`, `monitora-vagas.html`) that forward visitors into sibling project directories via `<meta http-equiv="refresh">` or `window.location`
- `images/` — static images (bg.jpg + personal photos rotated as background)
- LLM/SEO metadata served from the domain root: `llms.txt`, `llms-full.txt`, `robots.txt`, `humans.txt`, `ads.txt` (Google AdSense), `favicon.svg`

### Multi-layout (one markup, several looks)

Every page serves **one** set of markup and picks its look at runtime. There is
no per-layout HTML, and there must not be: eight pages already duplicate their
`<head>`, and a second copy of the body would be the thing that rots.

How it hangs together:

- `styles/v2.css` is the base and the default. It loads unconditionally.
- Each alternate layout is one stylesheet, `styles/layout-<id>.css`, in which
  **every selector is scoped to `html[data-layout='<id>']`**. That scope is what
  makes it inert when it is not selected — which is why all layouts can be
  linked at once and the switch needs no reload and no second request. It also
  lifts specificity above `v2.css`, so the order of the `<link>` tags is
  irrelevant. `layouts.test.js` enforces the scope on every rule.
- Most of an alternate sheet is just re-pointing v2's own tokens
  (`--color-bg`, `--color-primary`, `--font-sans`, …); the rest catches the
  places `v2.css` hardcodes an `rgba(255,255,255,…)`.
- `scripts/layouts.js` owns the registry (`LAYOUTS`), resolution, persistence
  (`localStorage['mpb:layout']`), and the `<select>` it mounts in `#top-bar`.
  `v2.js` calls `initLayouts()` on DOMContentLoaded.
- ⚠️ Every page also carries a **tiny inline boot script in `<head>`** that sets
  `data-layout` before first paint. Without it a returning visitor sees the dark
  default flash before the module runs. It is inlined (not a file) so it costs
  no blocking request, which means eight byte-identical copies —
  `layouts.test.js` is what keeps them identical, and it asserts the storage key
  matches the one the module exports. **Change the key in one place and you must
  change it in both.**
- The boot script deliberately does **not** know the registry: it accepts any
  `^[a-z0-9-]+$` id and leaves `layouts.js` to downgrade an unknown one. That is
  why adding a layout touches no HTML beyond its `<link>`.
- `?layout=<id>` overrides the stored choice **and is persisted** — a layout
  link is a request to switch, not a one-page preview; without that, following
  any nav link snaps back to the default mid-visit.
- A layout that wants a photo ships its own. `v2.js` used to publish the
  rotating photo it picked as `--bg-photo` for the Interior banner to reuse;
  that was removed once Interior got `images/interior-hero.webp`, because the
  files in `images/bg/` are **pre-processed greyscale sized to sit at 6%
  opacity** behind v2 and read as a smear at banner scale. Reaching for one of
  them as a hero image is the trap; `--bg-photo` no longer exists.

**Adding a layout**: an entry in `LAYOUTS` (id, `pt`/`en` labels), a
`styles/layout-<id>.css` scoped to its id, and a `<link>` to it in all eight
pages' `<head>`. Nothing else — `layouts.test.js` and the accessibility suite
both read `LAYOUTS`, so the new layout is held to the same bar automatically.

#### The Interior layout

Derived from the Figma "eCommerce Website | UI KIT | Interior Landing Page"
community kit. Palette read out of that file, not guessed: primary `#b88e2f`,
hero card `#fff3e3` at a 10px radius, page `#f5f5f5`, Poppins throughout.

⚠️ **The kit is not WCAG AA and this site runs axe + pa11y in CI.** `#b88e2f` is
3.02:1 on white and 2.76:1 on its own cream card, and the kit sets white text on
it. So the hue is split: `--i-gold` (`#b88e2f`) for decoration only — rules,
borders, emblems, hovers, where 3:1 non-text contrast is the bar — and
`--i-gold-ink` (`#7d5f1c`) for anything that is or carries text. Collapsing the
two back into one gold reproduces the kit faithfully and fails the a11y suite on
every page; that has been checked.

The hero banner is assembled from `.hero`'s **own children** (each one a cream
row, zero margin so the rows meet edge to edge) rather than from a wrapper
element, specifically so the markup stays identical across layouts.

### The build stamp (which commit is live)

Every page's footer carries a hand-written version number (`v1.1.38`) **and**,
below it, the commit it was deployed from:

```
© MARCELO PEREIRA BARBOSA — V1.1.38
commit e7c3baf · 2026-12-01 00:19 UTC
```

The hash is there because the hand-written number collides: on 2026-10-20 two
different changes both wrote `v1.1.35` and git merged them without a conflict,
because the two sides wrote the same string. Treat the hash, not the number, as
the answer to "what is actually live?".

How it works, and the two places it can break:

- `sync_to_staging.sh`'s `write_build_stamp()` writes **`/build.json`** into the
  staging root at step 1, from the SOURCE repo's HEAD: `sha` (short, `-dirty`
  suffixed over a dirty tree), `commit` (full, never suffixed — it is an
  identifier), `committedAt` (`git log --date=iso-strict`), `builtAt`, `source`.
- `src/scripts/build-stamp.js` fetches that file at runtime (root-absolute, so
  `/en/` and `/cv/` resolve it too; `cache: 'no-store'`, or it would answer
  about an earlier deploy) and appends the line to `#footer`. ⚠️ **Those field
  names are a contract across two repos with no import to enforce it** —
  `build_stamp.test.js` is what holds the two ends together.
- Every failure is silent by design: no `/build.json`, no network, no `sha` →
  no stamp, never a broken footer. So **a missing stamp on the live site is a
  deploy symptom**, not a cosmetic one — it means step 1 did not write the file.
- The datetime is deliberately **not** localised: `pt-BR` renders that instant
  as `01/12/2026, 00:19` and `en-US` as `12/1/26, 12:19 AM`, so the two language
  versions of the same site would disagree about the day. It is written the way
  `git log` and the deploy log write it.
- `npm start` serves `src/`, which has **no** `build.json` (it is gitignored at
  `/src/build.json`) — so the stamp is absent locally unless you drop one in:

  ```bash
  sha=$(git rev-parse --short HEAD); git diff --quiet HEAD || sha="${sha}-dirty"; printf '{\n  "sha": "%s",\n  "commit": "%s",\n  "committedAt": "%s",\n  "builtAt": "%s",\n  "source": "mpbarbosa_site"\n}\n' "$sha" "$(git rev-parse HEAD)" "$(git log -1 --date=iso-strict --format=%cd)" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > src/build.json
  ```

### Sibling projects (not git submodules)

The projects linked from the landing page (`guia_js/`, `music_in_numbers/`, `monitora_vagas/`, `mapasp/`) are **sibling directories on the web server**, not submodules in this repo. The `src/pages/*.html` redirect stubs use relative paths like `../submodules/<project>/src`. Deployment copies `src/` alongside those sibling project directories.

### Deployment model

Two-step pipeline managed by `shell_scripts/`:

1. `shell_scripts/sync_to_staging.sh` — copies `src/` into `../mpbarbosa.com/` (a separate git repo used as versioned staging); `--step2` mode promotes staging to a production dir. ⚠️ **Step 1 does not touch `guia_js/`**, on either side: staging's `guia_js/` (served at `guia.mpbarbosa.com`) is published only by `../guia_js/scripts/deploy.sh`, which refuses a dirty tree and commits as `chore(deploy): publish guia_js <version> (<sha>)`. Step 1 used to `npm run build` in `../guia_js` and copy `dist/` over it with no branch or tree check; on 2026-12-17 that republished a feature branch (og:/twitter tags gone, ~29 stale assets) and dirtied the guia_js repo. It was removed, not flagged; `sync_to_public.test.js` runs `--step1` against a sentinel guia_js and fails if it comes back.
2. `shell_scripts/deploy_to_webserver.sh` — copies staging to the production web server directory; supports `--dry-run`

`shell_scripts/prod_deploy.sh` is the full production deploy, and you **run it on your workstation**: it ships itself to the prod host through `run_on_prod_via_ssm.sh` and carries on running there, so there is nothing to run by hand on the box.

```bash
AWS_PROFILE=mpb ./shell_scripts/prod_deploy.sh --inspect   # read-only: layout + what the webroot serves
AWS_PROFILE=mpb ./shell_scripts/prod_deploy.sh --dry-run
AWS_PROFILE=mpb ./shell_scripts/prod_deploy.sh
```

**You rarely have to run it, though**, because a cron job owned by `ubuntu` publishes every 10 minutes:

```
*/10 * * * * /home/ubuntu/Documents/GitHub/devops/scripts/git_sync.sh
```

So **`git push` on the `mpbarbosa.com` staging repo is the deploy** — the site follows within ten minutes, with nothing to run by hand. Verified 2026-09-17: a push at 19:31 UTC was live at 19:40:14 UTC.

**What that cron does is not what it looks like.** `git_sync.sh` only walks `~ubuntu/Documents/GitHub/*/`; it never touches `/var/www`, and ubuntu's crontab has no other entry. When its pull advances the `mpbarbosa.com` staging checkout, it runs `devops/copa_2026/prod_deploy.sh`, which runs that host's `sync_to_staging.sh --step2 --production-dir /var/www/mpbarbosa.com`. **That step 2 rsync is the only thing that ever writes the web root.**

`/var/www/mpbarbosa.com` reads like a checkout that pulls itself — `git reflog` there is all `pull: Fast-forward`, and this file claimed exactly that until 2026-09-29. It does not pull. The step 2 rsync excludes only `/.backups`, so staging's `.git` is copied over the web root's wholesale, reflog included. Evidence, 2026-09-29: staging and web root `.git/logs/HEAD` share an md5, and the web root's `FETCH_HEAD` is frozen at the moment of the last rsync while staging's advances every ten minutes. Read that reflog as staging's history, never as proof the web root fetched anything.

Consequence: step 2 is load-bearing for **every** deploy, not an optional heavier alternative to a pull. If `devops/copa_2026/prod_deploy.sh` stops running, or `sync_to_staging.sh --step2` starts failing, pushes keep succeeding and the site quietly stops updating — so a deploy that "did not land" is a step 2 question first.

To ask whether one landed (read-only; compares GitHub main, the staging clone and the web root, summarises the cron's log, and lists files the cron would not be able to write):

```bash
AWS_PROFILE=mpb ./shell_scripts/run_on_prod_via_ssm.sh shell_scripts/check_prod_deploy.sh
```

Four properties of that cron matter when a deploy misbehaves:

- **It walks the checkouts alphabetically**, and `mpbarbosa.com` sorts before `mpbarbosa_site`. A staging push and a change to `sync_to_staging.sh` landing in the same 10-minute window therefore deploy with the **old** script; the new one takes effect a run later.
- **It skips any repo whose tracked files have local changes.** A dirty staging clone on the host stops deploys with nothing failing loudly; `check_prod_deploy.sh` reports it, and `unblock_cron_repos.sh` clears it — it backs the file up outside the repo and stashes it, rather than discarding. An untracked backup left *inside* the repo would itself count as a local change and keep the repo skipped, which is why the copy goes to `/tmp`.
- **Its log, `~ubuntu/.local/log/git_sync.log`, rotates at 500 KB** keeping one old copy, so it reaches back about a day — diagnose while it is fresh.
- **Never run `sync_to_staging.sh --step2` on the host as root**, and every SSM session is root. The cron runs it as ubuntu; as root it also restarts nginx and the unrelated `busca_vagas_node_app`, and git as root in these ubuntu-owned checkouts leaves root-owned files in `.git` that ubuntu's own pulls can no longer write.

`shell_scripts/prod_deploy.sh` reaches that same step 2 by hand from your workstation: use it to publish immediately instead of waiting for the cron, or to recover a web root that drifted. `--inspect` is the useful part day to day — it reports both checkouts and the web root's git HEAD and reflog.

On the host it **finds both checkouts** (searching `/home`, `/root`, `/srv`, `/opt`), pulls the `mpbarbosa.com` staging checkout, then runs that host's `sync_to_staging.sh --step2 --production-dir /var/www/mpbarbosa.com`. The discovery is the point: SSM runs as root, so `~` is `/root` while the checkouts live in a user home — the old hardcoded `~/Documents/GitHub/mpbarbosa_site` failed as root with "No such file or directory". Git's ownership guard is neutralised for the run via `GIT_CONFIG_*`, since root is reading another user's checkout.

Legacy submodule helper scripts (`pull_all_submodules.sh`, `push_all_submodules.sh`) are in `shell_scripts/deprecated/`.

### Reaching the prod host (SSH does not work — use SSM)

The production host is Lightsail instance **host-c** (sa-east-1, static IP
`54.232.65.219`), registered with SSM as hybrid managed node
**`mi-08b81ea9a80eda757`**, since the cutover of 2026-11-30. Deploys run **on
that host**, so anything in this section assumes you are logged into it. The old
EC2 host `i-0ca13c62d0d9d0d00` ("Host A", `18.229.20.196`) is retired and due to be stopped
on 2026-12-02 and terminated on 2026-12-07. Do not target it.

**SSH is not a usable path.** host-c's `authorized_keys` holds only the
Lightsail default key, not `web_server.ppk`, and port 22 is restricted. The
only account on the box is `ubuntu`.

Use SSM instead — it needs no key and no inbound port 22, because the agent
dials out:

```bash
AWS_PROFILE=mpb aws ssm start-session --target mi-08b81ea9a80eda757
```

SSM sessions run as **root**, so scripts invoked this way must not expect
`sudo`. To run a local script on the host non-interactively:

```bash
AWS_PROFILE=mpb ./shell_scripts/run_on_prod_via_ssm.sh <local-script> [args...]
```

That base64-encodes the script, ships it in one SSM command, and prints the
remote stdout/stderr and exit code back to your terminal.

Two failure modes look alike from the terminal and have different fixes:

| Symptom | Cause | Fix |
|---|---|---|
| SSH **times out** | security group's port-22 rule points at a stale IP | `AWS_PROFILE=mpb ./shell_scripts/aws_allow_my_ip.sh` |
| SSH **rejects auth** (`publickey`) | no key pair on the instance | use SSM; `aws_allow_my_ip.sh` will not help |

### nginx / canonical host

`mpbarbosa.com` (bare apex) is the canonical host; `www` 301-redirects to it,
preserving path and query. The nginx configs live in `shell_scripts/nginx/` and
are **not** deployed by `sync_to_staging.sh` — they are installed separately by:

- `setup_www_redirect.sh` — installs the redirect vhost. **Refuses to run** while
  another enabled vhost still claims `www`, and tells you to edit that file.
- `fix_www_vhost_conflict.sh` — does that prerequisite edit (drops `www` from the
  main vhost's `server_name`) *and* installs the redirect in a single
  `nginx -t` + reload, with automatic rollback. Use this one; the two-step manual
  sequence leaves a window where `www` matches no vhost and falls through to
  `default_server`.
- `setup_deny_dotfiles.sh` — installs `nginx/mpbarbosa-deny-dotfiles.conf` into
  every server block serving `/var/www/mpbarbosa.com`, so dot-paths (`/.git/`,
  `/.gitignore`, `/.claude/`, ...) answer 403 and `/.well-known/` stays
  reachable. Needed because step2 rsyncs the staging checkout, `.git` included,
  into the web root, and `check_prod_deploy.sh` depends on that `.git` being
  there. `--dry-run` prints the vhost diff.
- `setup_cache_control.sh` — gives every **static** response an explicit
  `Cache-Control` (not quite every response — see the `/api/` exception below).
  ⚠️ **Without it a deploy does not reach a returning visitor.** Measured
  2026-12-01: v1.1.38 went live at 01:10:27Z and a browser that had visited
  before kept running the pre-deploy `scripts/v2.js` (resource timing said
  `transferSize 0`, while a no-store fetch of the same URL pulled 1972 bytes),
  so both the layout switcher and the footer commit stamp were invisible until
  a cache-bypassing reload. The server was sending `ETag` and `Last-Modified`
  and no `Cache-Control`, so browsers applied heuristic freshness. Everything a
  deploy rewrites is `no-cache` (revalidate with the ETag — nothing here is
  content-hashed, `scripts/v2.js` keeps that name forever); fonts and images are
  held with a long `max-age`. **That defect is fixed and the fix is measured**:
  on a repeat visit of 2026-12-12 those five scripts and stylesheets each
  reported `transferSize 300` — the header bytes of a `304`, i.e. the browser
  asked — where 01/12 reported `0`, served blind. `300` vs `0` is the whole
  difference between the two states, and the only reading that tells them
  apart: the response bodies are identical either way.

  ⚠️ **It installs TWO files and they only work as a pair** — a vhost with the
  snippet but no map fails `nginx -t` on an unknown variable:
  `nginx/mpbarbosa-cache-map.conf` into **`conf.d/`** (the rules, as a `map`,
  which is valid in http context only) and `nginx/mpbarbosa-cache-control.conf`
  into `snippets/` (one `add_header` reading that variable, included per server
  block). The installer does both under one `nginx -t` and one reload.

  📌 **The rules are a `map` and not `location` blocks on purpose.** The first
  version used `location ~* \.(webp|…)$`, and the host-c dry-run of 2026-12-02
  caught what that costs: a regex location out-ranks a plain prefix one, and
  this vhost proxies `location /api/` to a live Node app (`/api/health` answers
  200 JSON), so `/api/anything.svg` would have stopped being proxied and been
  looked up as a static file. A map is read when the header is written and takes
  no part in location selection. The same precedence rule read the other way is
  why the guia redirect in that block was never at risk: it is three
  `location =` plus one `location ^~`, and both out-rank a regex. The snippet
  must stay location-free; a test fails if a `location` appears in it.

  The include still goes **after** the deny-dotfiles one — not for precedence
  any more, but because that snippet must stay the block's first directive.
  `--dry-run` prints the vhost diff and both file diffs.

  📌 **It is live on host-c, in the `map` form.** Verified 2026-12-12 from
  outside the host: `/`, `/projetos/`, `/scripts/v2.js`, `/scripts/layouts.js`,
  `/styles/v2.css`, `/styles/layout-interior.css`, `/build.json` and
  `/llms.txt` answer `no-cache`; the FontAwesome webfont answers
  `max-age=2592000`; `images/bg.jpg` and `favicon.svg` answer
  `max-age=604800`. ⚠️ **Those headers cannot tell the two versions apart** —
  both produce exactly this. What distinguishes them is the proxy:

  | probe | answer |
  |---|---|
  | `/api/naoexiste` | 404 from Express (`charset=utf-8`), no `Cache-Control` |
  | `/naoexiste.svg` | 404 from nginx, `public, max-age=604800` |
  | `/api/naoexiste.svg` | **404 from Express** — still proxied |

  The third answer matching the first is what rules out the `location`
  version, which would have made it match the second. Re-run those three if
  you ever need to ask the question again; no header check answers it.

  Two things the map does **not** do, measured in that same pass. `/api/`
  responses carry **no** `Cache-Control` at all — a nested block with an
  `add_header` of its own drops the inherited one, which is ordinary nginx
  inheritance, though it was inferred from the responses here and not read
  off the vhost. And a **404 for an image path is held for 7 days**, because
  the map keys off the extension and never looks at the status: adding a
  missing image later will not reach a visitor who already asked for it.

`ondeestou-subdomain.conf` is a whole vhost, not a snippet, and has no installer: its header lists the four go-live steps (Cloudflare A record as DNS only, `certbot certonly`, link into `sites-enabled/`, deploy).

All four run on the prod host. Shipping a config change to `shell_scripts/nginx/`
does nothing on its own — someone has to run the installer.

### Test suite layout (`src/__tests__/`)

| File | Jest project | What it covers |
|---|---|---|
| `main.test.js` | unit | DOM behaviour in index.html |
| `InitializationUtilities.test.js` | unit | utility helpers |
| `fixtures/**/*.test.js` | unit | fixture-based unit tests |
| `adsense.test.js` | unit | AdSense loader on all eight pages + the `ads.txt` publisher-id contract. In `unit` only because it needs `DOMParser` |
| `build_stamp.test.js` | integration | footer commit stamp + the build.json field contract |
| `html_functionality.test.js` | integration | HTML structure / DOM |
| `project_navigation.test.js` | integration | redirect pages, landing-page links |
| `shell_integration.test.js` | integration | shell integration |
| `shell_scripts.test.js` | shell-scripts | deploy/sync script validation + dry-run |
| `sync_to_public.test.js` | shell-scripts | staging sync script |
| `staging_content.test.js` | shell-scripts | staged content correctness |
| `documentation.test.js` | documentation | docs file checks |
| `accessibility.test.mjs` | accessibility | axe-core a11y checks (puppeteer-driven Chrome) |

The five Jest projects (`unit`, `integration`, `shell-scripts`, `documentation`, `accessibility`) are defined in `src/jest.config.js`; `npm test` runs them all. Tests are ES Modules. The `unit` project uses a custom jsdom environment (`jest-environment-jsdom-no-warnings.cjs`); `integration`, `shell-scripts`, `documentation`, and `accessibility` run in the `node` environment. `accessibility` must be `node`: it drives a real Chrome through puppeteer, whose `ws` transport refuses to run when jsdom makes the environment look like a browser.
