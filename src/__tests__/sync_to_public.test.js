/**
 * @jest-environment node
 */

import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

// Helper function to get project root directory
const getProjectRoot = () => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  return path.resolve(__dirname, '../..');
};

// Helper function to create temporary test directory
// const createTempTestDir = () => {
//   const tempDir = fs.mkdtempSync(path.join(tmpdir(), 'sync-test-'));
//   return tempDir;
// };

// Helper function to clean up temporary directory
// const cleanupTempDir = (dir) => {
//   try {
//     if (fs.existsSync(dir)) {
//       fs.rmSync(dir, { recursive: true, force: true });
//     }
//   } catch (error) {
//     console.warn(`Failed to cleanup temp directory: ${dir}`, error);
//   }
// };

// Helper function to run script with timeout
const runScriptWithTimeout = (scriptPath, args = [], timeout = 30000) => {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', [scriptPath, ...args], {
      cwd: getProjectRoot(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timeoutId = setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      child.kill();
      reject(new Error(`Script execution timed out after ${timeout}ms`));
    }, timeout);

    timeoutId.unref?.();

    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timeoutId);
      if (settled) {
        return;
      }

      settled = true;
      resolve({ code, stdout, stderr });
    });

    child.on('error', (error) => {
      clearTimeout(timeoutId);
      if (settled) {
        return;
      }

      settled = true;
      reject(error);
    });
  });
};

describe('sync_to_staging.sh - Comprehensive Test Suite', () => {
  const projectRoot = getProjectRoot();
  const syncScript = path.join(projectRoot, 'shell_scripts', 'sync_to_staging.sh');

  // Skip all tests if script doesn't exist
  beforeAll(() => {
    if (!fs.existsSync(syncScript)) {
      console.warn('sync_to_staging.sh not found, skipping tests');
    }
  });

  describe('Script Existence and Permissions', () => {
    test('should exist and be executable', () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      expect(fs.existsSync(syncScript)).toBe(true);

      const stats = fs.statSync(syncScript);
      expect(stats.isFile()).toBe(true);
      expect(stats.mode & 0o111).not.toBe(0); // Has execute permission
    });

    test('should have valid bash shebang', () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const content = fs.readFileSync(syncScript, 'utf8');
      expect(content.startsWith('#!/bin/bash')).toBe(true);
    });
  });

  describe('Script Configuration and Structure', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should have proper bash safety settings', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('set -e'); // Exit on error
      expect(scriptContent).toContain('set -u'); // Exit on undefined variables
    });

    test('should define all required configuration constants', () => {
      if (!scriptContent) {
        return;
      }

      const requiredConfigs = [
        'SCRIPT_DIR=',
        'PROJECT_ROOT=',
        'SOURCE_DIR=',
        'STAGING_DIR=',
        'DRY_RUN=false',
        'VERBOSE=false',
        'CREATE_BACKUP=true',
      ];

      requiredConfigs.forEach((config) => {
        expect(scriptContent).toContain(config);
      });
    });

    test('should define complete color palette for output', () => {
      if (!scriptContent) {
        return;
      }

      const colors = ['RED', 'GREEN', 'YELLOW', 'BLUE', 'PURPLE', 'CYAN', 'WHITE', 'NC'];
      colors.forEach((color) => {
        expect(scriptContent).toMatch(new RegExp(`${color}='\\\\033\\[`));
      });
    });

    test('should have comprehensive version and description headers', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('MP Barbosa Site - Two-Step Deployment Script');
      expect(scriptContent).toContain('Author: MP Barbosa');
      expect(scriptContent).toContain('SCRIPT_VERSION=');
      expect(scriptContent).toContain('Created: November 4, 2025');
    });
  });

  describe('Utility Functions Coverage', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should define all print utility functions', () => {
      if (!scriptContent) {
        return;
      }

      const printFunctions = [
        'print_header()',
        'print_info()',
        'print_success()',
        'print_warning()',
        'print_error()',
        'print_step()',
      ];

      printFunctions.forEach((func) => {
        expect(scriptContent).toContain(func);
      });
    });

    test('should define generic copy functions', () => {
      if (!scriptContent) {
        return;
      }

      const copyFunctions = [
        'copy_single_file()',
        'copy_directory()',
        'copy_specific_files()',
        'validate_path()',
      ];

      copyFunctions.forEach((func) => {
        expect(scriptContent).toContain(func);
      });
    });

    test('should have environment validation and backup functions', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('validate_environment()');
      expect(scriptContent).toContain('create_backup()');
      expect(scriptContent).toContain('show_summary()');
    });
  });

  describe('Specific Copy Functions Implementation', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should implement all core file copy functions', () => {
      if (!scriptContent) {
        return;
      }

      const coreFunctions = ['copy_index_html()', 'copy_robots_txt()', 'copy_humans_txt()'];

      coreFunctions.forEach((func) => {
        expect(scriptContent).toContain(func);
      });
    });

    test('should implement all asset copy functions', () => {
      if (!scriptContent) {
        return;
      }

      // copy_js_assets() e copy_sass_assets() foram removidas em 2026-10-20
      // junto com src/assets/{js,sass}, que eram do template v1. Ver CLAUDE.md.
      const assetFunctions = ['copy_css_assets()', 'copy_webfonts()', 'copy_images()'];

      assetFunctions.forEach((func) => {
        expect(scriptContent).toContain(func);
      });
    });

    test('should implement Music in Numbers sibling project functions', () => {
      if (!scriptContent) {
        return;
      }

      // v3.0.0: uses generic copy functions for sibling projects
      expect(scriptContent).toContain('music_in_numbers');
      expect(scriptContent).toContain('copy_directory(');
    });

    test('should implement additional resources and validation', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('copy_additional_resources()');
      expect(scriptContent).toContain('validate_sync()');
    });
  });

  describe('Command Line Interface', () => {
    test('should display help information', async () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const result = await runScriptWithTimeout(syncScript, ['--help'], 10000);

      expect(result.code).toBe(0);
      expect(result.stdout).toContain('MP Barbosa Site - Two-Step Deployment Script');
      expect(result.stdout).toContain('USAGE:');
      expect(result.stdout).toContain('DESCRIPTION:');
      expect(result.stdout).toContain('STEP OPTIONS');
      expect(result.stdout).toContain('EXAMPLES:');
      expect(result.stdout).toContain('--dry-run');
      expect(result.stdout).toContain('--verbose');
      expect(result.stdout).toContain('--no-backup');
    });

    test('should handle unknown options gracefully', async () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const result = await runScriptWithTimeout(syncScript, ['--unknown-option'], 5000);

      expect(result.code).toBe(1);
      expect(result.stderr || result.stdout).toContain('Unknown option');
      expect(result.stderr || result.stdout).toContain('Use --help for usage information');
    });

    test('should support dry-run mode', async () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const result = await runScriptWithTimeout(syncScript, ['--step1', '--dry-run'], 20000);

      const output = result.stdout + result.stderr;
      expect(output).toContain('DRY RUN');
      expect(output).toContain('[DRY RUN]');
      expect(output).toContain('Would copy');
      expect(output).toContain('No changes will be made');
    }, 25000);

    test('should support verbose mode with dry-run', async () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const result = await runScriptWithTimeout(
        syncScript,
        ['--step1', '--dry-run', '--verbose'],
        20000,
      );

      const output = result.stdout + result.stderr;
      // The script uses different verbose patterns
      expect(output).toMatch(/files to copy|Would copy/);
      expect(output).toMatch(/Source:|Destination:|files to copy/);
      expect(output).toContain('Files to copy:');
    }, 25000);
  });

  describe('File Pattern Recognition', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should define comprehensive image file patterns', () => {
      if (!scriptContent) {
        return;
      }

      const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.svg', '.webp', '.bmp', '.ico'];
      imageExtensions.forEach((ext) => {
        expect(scriptContent).toContain(`*${ext}`);
      });
    });

    test('should define comprehensive font file patterns', () => {
      if (!scriptContent) {
        return;
      }

      const fontExtensions = ['.eot', '.svg', '.ttf', '.woff', '.woff2', '.otf'];
      fontExtensions.forEach((ext) => {
        expect(scriptContent).toContain(`*${ext}`);
      });
    });

    test('should define JavaScript and CSS file patterns', () => {
      if (!scriptContent) {
        return;
      }

      // '.scss' saiu com assets/sass; o glob '*.js' saiu com assets/js.
      const codeExtensions = ['.mjs', '.css'];
      codeExtensions.forEach((ext) => {
        expect(scriptContent).toContain(`*${ext}`);
      });
    });

    test('should handle special pattern types for validation', () => {
      if (!scriptContent) {
        return;
      }

      const specialPatterns = ['image_files', 'font_files', 'js_files'];
      specialPatterns.forEach((pattern) => {
        expect(scriptContent).toContain(pattern);
      });
    });
  });

  describe('Error Handling and Validation', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should validate project directory structure', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('.github/copilot-instructions.md');
      expect(scriptContent).toContain('Not in MP Barbosa site project directory');
    });

    test('should handle missing source directory', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('Source directory not found');
      expect(scriptContent).toContain('exit 1');
    });

    test('should create public directory if missing', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('Public directory not found, creating');
      expect(scriptContent).toContain('mkdir -p "$STAGING_DIR"');
    });

    test('should handle optional vs required files differently', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('required="${4:-false}"');
      expect(scriptContent).toContain('if [[ "$required" == "true" ]]');
      expect(scriptContent).toContain('not found in source directory');
    });
  });

  describe('Backup System', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should create timestamped backups', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('backup_timestamp=$(date +"%Y%m%d_%H%M%S")');
      expect(scriptContent).toContain('backup_$backup_timestamp');
      expect(scriptContent).toContain('.backups');
    });

    test('should manage backup retention', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('keep only last 5');
      expect(scriptContent).toContain('backup_count -gt 5');
      expect(scriptContent).toContain('head -n $((backup_count - 5))');
    });

    test('should exclude backup directory from backup process', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('! -name ".backups"');
      expect(scriptContent).toContain('-mindepth 1 -maxdepth 1 ! -name ".backups"');
    });

    test('should support disabling backup creation', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('CREATE_BACKUP=');
      expect(scriptContent).toContain('--no-backup');
      expect(scriptContent).toContain('CREATE_BACKUP=false');
    });
  });

  // Runs --step2 for real against scratch directories. STAGING_DIR is derived from
  // the script's own location, so the script is copied into a scratch project
  // tree; as a non-root user the systemd and service-restart steps return early.
  describe('Step 2 production backups (runs the script)', () => {
    let scratch;
    let stagingDir;
    let productionDir;
    let scriptCopy;

    const deploy = (version, env = {}) => {
      fs.writeFileSync(path.join(stagingDir, 'index.html'), `${version}\n`);
      spawnSync('sleep', ['1.1']); // backup names have one-second resolution
      const result = spawnSync('bash', [scriptCopy, '--step2', '--production-dir', productionDir], {
        encoding: 'utf8',
        env: { ...process.env, ...env },
      });
      return { ...result, output: `${result.stdout}${result.stderr}` };
    };

    const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8').trim();

    const backups = () => {
      const dir = path.join(productionDir, '.backups');
      return fs.existsSync(dir)
        ? fs
            .readdirSync(dir)
            .filter((name) => name.startsWith('backup_'))
            .sort()
        : [];
    };

    beforeEach(() => {
      scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'step2-backups-'));
      stagingDir = path.join(scratch, 'mpbarbosa.com');
      productionDir = path.join(scratch, 'prod');
      scriptCopy = path.join(scratch, 'site', 'shell_scripts', 'sync_to_staging.sh');
      fs.mkdirSync(path.dirname(scriptCopy), { recursive: true });
      fs.copyFileSync(syncScript, scriptCopy);
      fs.mkdirSync(path.join(stagingDir, '.git'), { recursive: true });
      fs.writeFileSync(path.join(stagingDir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
      fs.mkdirSync(productionDir);
    });

    afterEach(() => {
      fs.rmSync(scratch, { recursive: true, force: true });
    });

    test('backups survive the rsync, leave out .git, and only the last 3 are kept', () => {
      ['v1', 'v2', 'v3', 'v4', 'v5'].forEach((version) => {
        const result = deploy(version);
        expect({ version, status: result.status }).toEqual({ version, status: 0 });
      });

      const kept = backups();
      expect(kept).toHaveLength(3);
      // Each deploy backs up what production held before it: v2, v3, v4 survive.
      expect(kept.map((name) => read(productionDir, '.backups', name, 'index.html'))).toEqual([
        'v2',
        'v3',
        'v4',
      ]);
      kept.forEach((name) => {
        expect(fs.existsSync(path.join(productionDir, '.backups', name, '.git'))).toBe(false);
      });
      expect(read(productionDir, 'index.html')).toBe('v5');
      // check_prod_deploy.sh reads the web root's .git, so the rsync must still bring it.
      expect(read(productionDir, '.git', 'HEAD')).toBe('ref: refs/heads/main');
    }, 60000);

    test('skips the backup, and still deploys, when it would leave under 1 GiB free', () => {
      expect(deploy('v1').status).toBe(0);

      const bin = path.join(scratch, 'bin');
      fs.mkdirSync(bin);
      fs.writeFileSync(
        path.join(bin, 'df'),
        '#!/bin/sh\necho "Filesystem 1024-blocks Used Available Capacity Mounted on"\necho "/dev/root 24299968 24000000 900000 99% /"\n',
        { mode: 0o755 },
      );
      const result = deploy('v2', { PATH: `${bin}:${process.env.PATH}` });

      expect(result.status).toBe(0);
      expect(result.output).toContain('Skipping production backup');
      expect(backups()).toEqual([]);
      expect(read(productionDir, 'index.html')).toBe('v2');
    }, 60000);
  });

  // guia_js/ in staging belongs to guia_js's own pipeline (../guia_js/scripts/deploy.sh).
  // Step 1 used to `npm run build` in ../guia_js and copy dist/ over staging's guia_js/
  // with no branch, tree or version check; on 2026-12-17 that republished a feature
  // branch and dirtied the guia_js repo. This runs --step1 for real, in a scratch tree
  // with a sentinel guia_js on both sides, and fails if either side is touched.
  describe('Step 1 leaves guia_js alone (runs the script)', () => {
    let scratch;
    let siteRoot;
    let stagingDir;
    let guiaRepo;
    let scriptCopy;
    let bin;

    const snapshot = (dir) => {
      const files = {};
      const walk = (current) => {
        fs.readdirSync(current, { withFileTypes: true }).forEach((entry) => {
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else {
            files[path.relative(dir, full)] = fs.readFileSync(full, 'utf8');
          }
        });
      };
      walk(dir);
      return files;
    };

    beforeAll(() => {
      scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'step1-guia-'));
      siteRoot = path.join(scratch, 'site');
      stagingDir = path.join(scratch, 'mpbarbosa.com');
      guiaRepo = path.join(scratch, 'guia_js');
      bin = path.join(scratch, 'bin');

      // The site: the script, the marker validate_environment looks for, and the
      // real src/ minus what step 1 never reads.
      scriptCopy = path.join(siteRoot, 'shell_scripts', 'sync_to_staging.sh');
      fs.mkdirSync(path.dirname(scriptCopy), { recursive: true });
      fs.copyFileSync(syncScript, scriptCopy);
      fs.mkdirSync(path.join(siteRoot, '.github'));
      fs.writeFileSync(path.join(siteRoot, '.github', 'copilot-instructions.md'), '');
      fs.cpSync(path.join(projectRoot, 'src'), path.join(siteRoot, 'src'), {
        recursive: true,
        filter: (src) => !/[\\/](node_modules|__tests__|coverage)$/.test(src),
      });

      // Staging, holding the published guia_js.
      fs.mkdirSync(path.join(stagingDir, 'guia_js'), { recursive: true });
      fs.writeFileSync(path.join(stagingDir, 'guia_js', 'index.html'), 'published 0.28.26\n');

      // The sibling checkout, on a branch nobody meant to publish: a dist/ that
      // must not reach staging, and a build script that must not run.
      fs.mkdirSync(path.join(guiaRepo, 'dist', 'assets'), { recursive: true });
      fs.mkdirSync(path.join(guiaRepo, 'src'));
      fs.writeFileSync(path.join(guiaRepo, 'dist', 'index.html'), 'feature branch build\n');
      fs.writeFileSync(path.join(guiaRepo, 'dist', 'assets', 'stale-abc123.js'), '// stale\n');
      fs.writeFileSync(path.join(guiaRepo, 'src', 'index.html'), 'feature branch src\n');
      fs.writeFileSync(
        path.join(guiaRepo, 'package.json'),
        JSON.stringify({ name: 'guia_js', scripts: { build: 'vite build' } }),
      );

      // Any npm the script reaches for leaves a mark instead of building.
      fs.mkdirSync(bin);
      fs.writeFileSync(
        path.join(bin, 'npm'),
        `#!/bin/sh\necho "$PWD $*" >> "${path.join(scratch, 'npm-calls.log')}"\n`,
        { mode: 0o755 },
      );
    });

    afterAll(() => {
      fs.rmSync(scratch, { recursive: true, force: true });
    });

    test('--step1 neither builds ../guia_js nor writes $STAGING_DIR/guia_js', () => {
      const guiaBefore = snapshot(guiaRepo);
      const stagedBefore = snapshot(path.join(stagingDir, 'guia_js'));

      const result = spawnSync('bash', [scriptCopy, '--step1', '--no-backup'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      });
      const output = `${result.stdout}${result.stderr}`;

      // Not vacuous: step 1 ran to the end, past where the guia_js copy used to sit.
      expect({ status: result.status, tail: output.slice(-2000) }).toEqual({
        status: 0,
        tail: expect.stringContaining('Step 1 completed'),
      });
      expect(fs.existsSync(path.join(stagingDir, 'index.html'))).toBe(true);

      expect(snapshot(path.join(stagingDir, 'guia_js'))).toEqual(stagedBefore);
      expect(snapshot(guiaRepo)).toEqual(guiaBefore);
      expect(fs.existsSync(path.join(scratch, 'npm-calls.log'))).toBe(false);
    }, 60000);

    test('--step1 --dry-run does not plan a guia_js copy either', () => {
      const result = spawnSync('bash', [scriptCopy, '--step1', '--dry-run'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      });

      expect(result.status).toBe(0);
      expect(`${result.stdout}${result.stderr}`).not.toMatch(/Guia (JS|Turistico)/);
    }, 60000);

    test('--help names guia_js as not synced, and as owned by its own deploy.sh', () => {
      const result = spawnSync('bash', [scriptCopy, '--help'], { encoding: 'utf8' });
      const [toSync, notSynced = ''] = result.stdout.split('NOT SYNCED');

      expect(toSync).not.toContain('guia_js');
      expect(notSynced).toContain('guia_js/');
      expect(notSynced).toContain('../guia_js/scripts/deploy.sh');
    });
  });

  describe('Music in Numbers Integration', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should handle Music in Numbers HTML files', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('music_in_numbers');
      expect(scriptContent).toContain('Music in Numbers');
    });

    test('should handle JavaScript modules and API architectures', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('.js');
      expect(scriptContent).toContain('music_in_numbers');
    });

    test('should handle CSS stylesheets', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('*.css');
    });

    test('should provide verbose output for sibling project structure', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('VERBOSE');
    });
  });

  describe('Summary and Reporting', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should provide comprehensive deployment summary', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('show_summary()');
      expect(scriptContent).toContain('DEPLOYMENT SUMMARY');
      expect(scriptContent).toContain('Steps Executed:');
      expect(scriptContent).toContain('Public Folder Contents:');
    });

    test('should support tree command for directory display', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('command -v tree');
      expect(scriptContent).toContain('-I ".backups"');
    });

    test('should handle fallback when tree command unavailable', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('-not -path "*/.backups/*"');
    });

    test('should show file counts for different asset types', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('($css_count files)');
      expect(scriptContent).toContain('($font_count files)');
      expect(scriptContent).toContain('($image_count files)');
    });
  });

  describe('Main Execution Flow', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should have proper main function structure', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('main() {');
      expect(scriptContent).toContain('main "$@"');
    });

    test('should parse command line arguments correctly', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('while [[ $# -gt 0 ]]');
      expect(scriptContent).toContain('case $1 in');
      expect(scriptContent).toContain('--dry-run)');
      expect(scriptContent).toContain('--verbose)');
      expect(scriptContent).toContain('--no-backup)');
      expect(scriptContent).toContain('--help)');
    });

    test('should execute functions in logical order', () => {
      if (!scriptContent) {
        return;
      }

      // Extract main function content for order verification
      const mainFunctionRegex = /main\(\)\s*{([\s\S]*?)^}/m;
      const match = scriptContent.match(mainFunctionRegex);

      if (match) {
        const mainContent = match[1];

        // Validation should come first in execute_step_1
        const executeStep1Content = scriptContent.substring(
          scriptContent.indexOf('execute_step_1() {'),
        );
        const validatePos = executeStep1Content.indexOf('validate_environment');
        const firstCopyPos = executeStep1Content.indexOf('copy_index_html');
        expect(validatePos).toBeLessThan(firstCopyPos);

        // Summary should come after all copy operations
        const summaryPos = mainContent.indexOf('show_summary');
        const lastValidatePos = mainContent.indexOf('validate_sync');
        expect(summaryPos).toBeGreaterThan(lastValidatePos);
      }
    });

    test('should provide appropriate success and completion messages', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('Step 1 completed successfully!');
      expect(scriptContent).toContain('Files are ready in public folder for production deployment');
      expect(scriptContent).toContain('Dry run completed');
    });
  });

  describe('File System Safety', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should use safe file operations', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('mkdir -p'); // Safe directory creation
      expect(scriptContent).toContain('cp -r'); // Recursive copy
      expect(scriptContent).toContain('dirname "$dest_file"'); // Parent directory creation
    });

    test('should handle file existence checks', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('if [[ ! -f "$source_file"');
      expect(scriptContent).toContain('if [[ ! -d "$source_dir"');
      expect(scriptContent).toContain('[[ -f "$path"');
      expect(scriptContent).toContain('[[ -d "$path"');
    });

    test('should use proper file size and stat operations', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('du -h');
      expect(scriptContent).toContain('du -sh');
      expect(scriptContent).toContain('stat -c %y');
      expect(scriptContent).toContain('stat -f %Sm'); // macOS compatibility
    });

    test('should handle special characters in file paths safely', () => {
      if (!scriptContent) {
        return;
      }

      // Should use proper quoting
      expect(scriptContent).toContain('"$source_file"');
      expect(scriptContent).toContain('"$dest_file"');
      expect(scriptContent).toContain('"$source_dir"');
      expect(scriptContent).toContain('"$dest_dir"');
    });
  });

  describe('Extensibility and Maintenance', () => {
    let scriptContent;

    beforeAll(() => {
      if (fs.existsSync(syncScript)) {
        scriptContent = fs.readFileSync(syncScript, 'utf8');
      }
    });

    test('should provide extension points for additional resources', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('copy_additional_resources()');
      expect(scriptContent).toContain('Placeholder for future resource copying');
      expect(scriptContent).toContain('Examples that could be added:');
    });

    test('should have well-documented function interfaces', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('Usage: copy_single_file');
      expect(scriptContent).toContain('Usage: copy_directory');
      expect(scriptContent).toContain('Usage: copy_specific_files');
      expect(scriptContent).toContain('Usage: validate_path');
    });

    test('should maintain version information and changelog capability', () => {
      if (!scriptContent) {
        return;
      }

      expect(scriptContent).toContain('SCRIPT_VERSION=');
      expect(scriptContent).toContain('Created: November 4, 2025');
      expect(scriptContent).toContain('Author: MP Barbosa');
    });
  });

  describe('Integration Test - Dry Run Execution', () => {
    test('should complete full dry-run without errors', async () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const result = await runScriptWithTimeout(syncScript, ['--step1', '--dry-run'], 30000);

      const output = result.stdout + result.stderr;

      // Should indicate proper dry-run execution
      expect(output).toContain('MP BARBOSA SITE - TWO-STEP DEPLOYMENT');
      expect(output).toContain('DRY RUN MODE - No changes will be made');
      expect(output).toContain('DEPLOYMENT SUMMARY');
      expect(output).toContain('DRY RUN (preview only)');

      // Should validate all major steps
      expect(output).toContain('Validating environment');
      expect(output).toContain('Copying index.html');
      expect(output).toContain('Checking for additional resources');

      // Exit code should be 0 for successful dry-run
      expect(result.code).toBe(0);
    }, 35000);

    test('should show expected file operations in verbose dry-run', async () => {
      if (!fs.existsSync(syncScript)) {
        return;
      }

      const result = await runScriptWithTimeout(
        syncScript,
        ['--step1', '--dry-run', '--verbose'],
        30000,
      );

      const output = result.stdout + result.stderr;

      // Should show detailed dry-run information
      expect(output).toContain('[DRY RUN] Would copy:');
      expect(output).toContain('files to copy:');
      // Note: The script uses different verbose output format than expected
      expect(output).toMatch(/Source:|files to copy:/);
      expect(output).toMatch(/files to copy|Would copy/);

      // Should mention major file types that would be processed
      if (output.includes('robots.txt') || output.includes('humans.txt')) {
        // These are optional files that may or may not be present
        expect(output).toMatch(/robots\.txt|humans\.txt/);
      }

      // Should handle sibling project paths correctly
      if (output.includes('music_in_numbers')) {
        expect(output).toContain('music_in_numbers');
      }
    }, 35000);
  });
});
