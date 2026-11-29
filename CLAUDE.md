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

⚠️ **`src/assets/webfonts` (2.9 MB) is NOT a leftover**, however much it looks like one: `assets/css/fontawesome-all.min.css`, which v2 does load, references `../webfonts/fa-{brands,regular,solid}`. Deleting it breaks every icon on the site. 📌 **The only thing v2 loads out of `assets/` is that one FontAwesome stylesheet** — 16 references, measured, including the `<noscript>` fallback. `assets/css/main.css` and `assets/css/noscript.css` were the last v1 leftovers and were deleted on 2026-10-20 (v1.1.34), leaving `assets/` as exactly what v2 needs: one stylesheet and its webfonts. ⚠️ **There used to be a second `main.css` at `src/styles/main.css`** — a different file from the `assets/css` one, and a standing trap for anything that greps by filename. It and `src/components/` were deleted on 2026-10-20 as a measured dead chain: nothing in `src/` referenced `components/`, neither v2 page loaded it, `sync_to_staging.sh` never copied it, and those four files plus the deleted `index.old.html` were the only referrers `styles/main.css` had. `src/styles/` now holds `v2.css` alone — the stylesheet both pages actually load.

There are two language versions, both loading the same `scripts/v2.js` + `styles/v2.css`:
- `src/index.html` — **primary**, Portuguese (pt-BR); the canonical portfolio.
- `src/en/index.html` — English; doubles as the Singularity investor-facing landing for the `ai_workflow` mission. See `CONTEXT.md` for the domain glossary (Mission, Singularity section, Fund request, etc.) — use that terminology when editing `/en/`.

Key source layers under `src/`:
- `index.html` — single-page portfolio with sections: Intro, Projetos, About, Contact
- `scripts/v2.js` — the script actually loaded by both pages; vanilla ES module handling random background rotation and contact-form UX (no jQuery). The contact form posts via Formspree (`@formspree/ajax` loaded from unpkg).
- `scripts/main.mjs` — modular smooth-scroll + contact-form helpers, exercised by `main.test.js`; not currently referenced by either HTML page (kept for testing/backward compatibility).
- `scripts/initialization/InitializationUtilities.js` — utility helpers tested by `InitializationUtilities.test.js`
- `styles/v2.css` — custom CSS for v2 layout, and the only file left in `styles/`
- `assets/` — FontAwesome CSS (`css/fontawesome-all.min.css`, the one asset v2 loads) and its `webfonts/`. Nothing else: the SASS sources, the jQuery JS and the template's `main.css`/`noscript.css` all went with v1.
- `pages/` — HTML redirect stubs (`music-in-numbers.html`, `guia-turistico.html`, `monitora-vagas.html`) that forward visitors into sibling project directories via `<meta http-equiv="refresh">` or `window.location`
- `images/` — static images (bg.jpg + personal photos rotated as background)
- LLM/SEO metadata served from the domain root: `llms.txt`, `llms-full.txt`, `robots.txt`, `humans.txt`, `ads.txt` (Google AdSense), `favicon.svg`

### Sibling projects (not git submodules)

The projects linked from the landing page (`guia_js/`, `music_in_numbers/`, `monitora_vagas/`, `mapasp/`) are **sibling directories on the web server**, not submodules in this repo. The `src/pages/*.html` redirect stubs use relative paths like `../submodules/<project>/src`. Deployment copies `src/` alongside those sibling project directories.

### Deployment model

Two-step pipeline managed by `shell_scripts/`:

1. `shell_scripts/sync_to_staging.sh` — copies `src/` into `../mpbarbosa.com/` (a separate git repo used as versioned staging); `--step2` mode promotes staging to a production dir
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

The production host is EC2 instance `i-0ca13c62d0d9d0d00` ("WebServer", Ubuntu
24.04, sa-east-1, `18.229.20.196`). Deploys run **on that host**, so anything in
this section assumes you are logged into it.

**SSH is not a usable path.** The instance has **no EC2 key pair attached**
(`KeyName: null`), so `authorized_keys` was populated by hand and there is no
`.pem` to fall back on. `ssh mpbarbosa.com` also picks up your local username;
the only account on the box is `ubuntu`. Both `mpb@` and `ubuntu@` currently
fail with `Permission denied (publickey)`.

Use SSM instead — it needs no key and no inbound port 22, because the agent
dials out:

```bash
AWS_PROFILE=mpb aws ssm start-session --target i-0ca13c62d0d9d0d00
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
- `setup_guia_vhost.sh` — installs `nginx/guia-mpbarbosa.conf`, the vhost that
  serves the guia_js app at `https://guia.mpbarbosa.com` from the
  `/var/www/mpbarbosa.com/guia_js` subtree (so deploys are unchanged). Needs
  the `guia.mpbarbosa.com` certbot lineage first (guia_js
  `scripts/issue-cert.sh`). Rolls back if `nginx -t` fails, then verifies
  HTTPS 200, HTTP→HTTPS 301, `no-cache` on `index.html`, and a renewal dry run.
  It does not redirect the old `/guia_js/` path; that is a separate step.
- `setup_guia_redirect.sh` — that separate step: 301s every
  `mpbarbosa.com/guia_js/...` URL to the same path on `guia.mpbarbosa.com`
  (snippet `nginx/guia-legacy-redirect.conf`, included in the main vhost's
  HTTPS block). The two old service-worker URLs instead serve
  `nginx/guia-legacy-sw.js` from `/var/www/guia-legacy` (outside the rsync'd
  web root), a kill switch that unregisters the old worker and deletes only
  `guia-turistico-*` caches; browsers do not follow redirects for worker
  scripts. `--remove` takes the include out again.

All five run on the prod host. Shipping a config change to `shell_scripts/nginx/`
does nothing on its own — someone has to run the installer.

### Test suite layout (`src/__tests__/`)

| File | Jest project | What it covers |
|---|---|---|
| `main.test.js` | unit | DOM behaviour in index.html |
| `InitializationUtilities.test.js` | unit | utility helpers |
| `fixtures/**/*.test.js` | unit | fixture-based unit tests |
| `html_functionality.test.js` | integration | HTML structure / DOM |
| `project_navigation.test.js` | integration | redirect pages, landing-page links |
| `shell_integration.test.js` | integration | shell integration |
| `shell_scripts.test.js` | shell-scripts | deploy/sync script validation + dry-run |
| `sync_to_public.test.js` | shell-scripts | staging sync script |
| `staging_content.test.js` | shell-scripts | staged content correctness |
| `documentation.test.js` | documentation | docs file checks |
| `accessibility.test.mjs` | accessibility | axe-core a11y checks (puppeteer-driven Chrome) |

The five Jest projects (`unit`, `integration`, `shell-scripts`, `documentation`, `accessibility`) are defined in `src/jest.config.js`; `npm test` runs them all. Tests are ES Modules. The `unit` project uses a custom jsdom environment (`jest-environment-jsdom-no-warnings.cjs`); `integration`, `shell-scripts`, `documentation`, and `accessibility` run in the `node` environment. `accessibility` must be `node`: it drives a real Chrome through puppeteer, whose `ws` transport refuses to run when jsdom makes the environment look like a browser.
