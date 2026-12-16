import { describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const helper = resolve('..', 'scripts/lib/failure.mjs');
const helperUrl = pathToFileURL(helper).href;

async function tempDir() {
  return mkdtemp(join(tmpdir(), 'failure-shots-'));
}

function fakePage(text, { closed = false } = {}) {
  const shots = [];
  return {
    shots,
    isClosed: () => closed,
    locator: (selector) => ({
      innerText: async (options) => {
        expect(selector).toBe('body');
        expect(options).toEqual({ timeout: 5000 });
        return text;
      },
    }),
    screenshot: async ({ path, fullPage, timeout }) => {
      shots.push({ path, fullPage, timeout });
      await import('node:fs/promises').then(({ writeFile }) =>
        writeFile(path, `png:${text}:${fullPage}`),
      );
    },
  };
}

// Suite source must pair each created page with its watcher, and capture inside
// every catch that closes the browser afterwards. Kept as small functions so a
// synthetic fixture can prove the guard itself fails on a missing watcher.
const unwatchedPages = (text) => {
  const missing = [];
  for (const match of text.matchAll(/\b(\w+)\s*=\s*await\s+[^;\n]*\.newPage\(\)/g)) {
    const [, name] = match;
    const nearby = text.slice(match.index, match.index + 400);
    const watched = new RegExp(`watchPage\\(\\s*${name}(?![\\w$])`).test(nearby);
    if (!watched) missing.push(name);
  }
  return missing;
};

const uncapturedCatches = (text) => {
  const missing = [];
  const open = /catch\s*(?:\([^)]*\))?\s*\{/g;
  let match;
  while ((match = open.exec(text))) {
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth += 1;
      else if (text[i] === '}') depth -= 1;
      i += 1;
    }
    const body = text.slice(match.index + match[0].length, i - 1);
    const after = text.slice(i, i + 240);
    if (
      /finally\s*\{[^}]*await browser\.close/.test(after) &&
      !/await\s+captureFailure\(/.test(body)
    ) {
      missing.push(match.index);
    }
  }
  return missing;
};

describe('browser failure shots', () => {
  it('keeps a full-page screenshot and visible text on an uncaught error, then exits non-zero', async () => {
    const dir = await tempDir();
    try {
      const code = `
        import { installFailureHook, watchPage } from ${JSON.stringify(helperUrl)};
        import { writeFileSync } from 'node:fs';
        import { writeFile } from 'node:fs/promises';
        import { join } from 'node:path';
        const page = {
          isClosed: () => false,
          locator: (selector) => ({
            innerText: async () => 'the reports screen never drew its weeks',
          }),
          screenshot: async ({ path, fullPage }) => {
            await writeFile(path, 'png:' + JSON.stringify({ fullPage }));
          },
        };
        installFailureHook('web-e2e', {
          shotsDir: ${JSON.stringify(dir)},
          onExit: () => writeFileSync(join(${JSON.stringify(dir)}, 'cleaned.txt'), 'yes'),
        });
        watchPage(page, 'app');
        await Promise.reject(new Error('locator.waitFor: Timeout 30000ms exceeded'));
      `;
      const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
        encoding: 'utf8',
        timeout: 15000,
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('web-e2e-FAIL');
      expect(run.stderr).toContain('the reports screen never drew its weeks');
      expect(run.stderr).toContain('Timeout 30000ms exceeded');

      const files = (await readdir(dir)).sort();
      expect(files).toEqual(['cleaned.txt', 'web-e2e-FAIL.png', 'web-e2e-FAIL.txt']);
      expect(await readFile(join(dir, 'cleaned.txt'), 'utf8')).toBe('yes');
      expect(await readFile(join(dir, 'web-e2e-FAIL.txt'), 'utf8')).toBe(
        'the reports screen never drew its weeks',
      );
      expect(await readFile(join(dir, 'web-e2e-FAIL.png'), 'utf8')).toBe(
        'png:{"fullPage":true}',
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('labels every open page, skips closed ones, and never overwrites a colliding label', async () => {
    const mod = await import(`${helperUrl}?multi`);
    const dir = await tempDir();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const admin = fakePage('Admin page');
      const member = fakePage('Member page');
      const closed = fakePage('Gone page', { closed: true });
      const first = fakePage('First colliding page');
      const second = fakePage('Second colliding page');
      const unlabelled = fakePage('Unlabelled page');
      mod.watchPage(admin, 'admin');
      mod.watchPage(member, 'member');
      mod.watchPage(closed, 'closed');
      mod.watchPage(first, 'a b');
      mod.watchPage(second, 'a/b');
      mod.watchPage(unlabelled);
      const reason = new Error('boom');
      await mod.captureFailure(reason, { shotsDir: dir });
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('boom'));

      expect((await readdir(dir)).sort()).toEqual([
        'suite-FAIL-a-b-2.png',
        'suite-FAIL-a-b-2.txt',
        'suite-FAIL-a-b.png',
        'suite-FAIL-a-b.txt',
        'suite-FAIL-admin.png',
        'suite-FAIL-admin.txt',
        'suite-FAIL-member.png',
        'suite-FAIL-member.txt',
        'suite-FAIL-page-5.png',
        'suite-FAIL-page-5.txt',
      ]);
      expect(await readFile(join(dir, 'suite-FAIL-admin.txt'), 'utf8')).toBe('Admin page');
      expect(await readFile(join(dir, 'suite-FAIL-member.txt'), 'utf8')).toBe('Member page');
      expect(await readFile(join(dir, 'suite-FAIL-a-b.txt'), 'utf8')).toBe('First colliding page');
      expect(await readFile(join(dir, 'suite-FAIL-a-b-2.txt'), 'utf8')).toBe('Second colliding page');
      expect(await readFile(join(dir, 'suite-FAIL-page-5.txt'), 'utf8')).toBe('Unlabelled page');
      expect(admin.shots).toEqual([
        { path: join(dir, 'suite-FAIL-admin.png'), fullPage: true, timeout: 10000 },
      ]);
      expect(closed.shots).toEqual([]);
    } finally {
      logged.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('never throws when the page is gone, so the real error is not masked', async () => {
    const mod = await import(`${helperUrl}?broken`);
    const dir = await tempDir();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const broken = {
        isClosed: () => false,
        locator: () => ({
          innerText: async () => {
            throw new Error('page crashed');
          },
        }),
        screenshot: async () => {
          throw new Error('page crashed');
        },
      };
      mod.watchPage(broken, 'app');
      await expect(mod.captureFailure(new Error('original'), { shotsDir: dir })).resolves.toBe(
        undefined,
      );
      expect(await readdir(dir)).toEqual([]);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('original'));
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('could not read visible text'));
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('could not screenshot'));
    } finally {
      logged.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('the process hook still logs the original error and exits 1 with a broken page', async () => {
    const dir = await tempDir();
    try {
      const code = `
        import { installFailureHook, watchPage } from ${JSON.stringify(helperUrl)};
        const page = {
          isClosed: () => false,
          locator: () => ({ innerText: async () => { throw new Error('page crashed'); } }),
          screenshot: async () => { throw new Error('page crashed'); },
        };
        installFailureHook('broken-suite', { shotsDir: ${JSON.stringify(dir)} });
        watchPage(page, 'app');
        throw new Error('original failure');
      `;
      const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
        encoding: 'utf8',
        timeout: 15000,
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('original failure');
      expect(run.stderr).toContain('could not read visible text');
      expect(run.stderr).toContain('could not screenshot');
      expect(await readdir(dir)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('is wired into every Playwright suite', async () => {
    const { readFile: read, readdir } = await import('node:fs/promises');
    const dir = resolve('..', 'scripts');
    const suites = (await readdir(dir)).filter((f) => f.endsWith('-e2e.mjs'));
    const browserSuites = [];
    for (const suite of suites) {
      const text = await read(join(dir, suite), 'utf8');
      if (!/launchBrowser\(|chromium\.launch\(/.test(text)) continue;
      browserSuites.push(suite);
      const hookAt = text.search(/installFailureHook\('/);
      expect(hookAt, `${suite} installs the failure hook`).toBeGreaterThan(-1);
      const launchAt = text.search(/await launchBrowser\(|chromium\.launch\(/);
      expect(launchAt, `${suite} launches a browser`).toBeGreaterThan(-1);
      expect(
        hookAt,
        `${suite} installs the failure hook before launching Chromium`,
      ).toBeLessThan(launchAt);
      expect(unwatchedPages(text), `${suite} watches each page it creates`).toEqual([]);
      for (const match of text.matchAll(/\.(?:waitForEvent|on)\(\s*['"]popup['"]/g)) {
        const nearby = text.slice(Math.max(0, match.index - 500), match.index + 500);
        expect(nearby, `${suite} watches popup pages`).toContain('watchPage(');
      }
      expect(
        uncapturedCatches(text),
        `${suite} captures failure evidence before browser.close`,
      ).toEqual([]);
      expect(
        text,
        `${suite} captures its own catch before closing the browser`,
      ).toMatch(/await captureFailure\(/);
    }
    expect(browserSuites.sort()).toEqual(['push-e2e.mjs', 'screens-e2e.mjs', 'web-e2e.mjs']);
    expect(
      unwatchedPages(
        "const p = await ctx.newPage();\nconst q = await ctx.newPage();\nwatchPage(p, 'p');\n",
      ),
    ).toEqual(['q']);
    expect(
      unwatchedPages("const p = await ctx.newPage();\nwatchPage(p, 'p');\n"),
    ).toEqual([]);
    expect(
      unwatchedPages("const p = await ctx.newPage();\nwatchPage(page, 'x');\n"),
    ).toEqual(['p']);
    expect(
      uncapturedCatches(
        'try { work(); } catch (e) { throw e; } finally { await browser.close(); }',
      ),
    ).toHaveLength(1);
    expect(
      uncapturedCatches(
        'try { work(); } catch { log(); } finally { await browser.close(); }',
      ),
    ).toHaveLength(1);
    expect(
      uncapturedCatches(
        'try { work(); } catch (e) { if (e) { log(e); } throw e; } finally { await browser.close(); }',
      ),
    ).toHaveLength(1);
    expect(
      uncapturedCatches(
        'try { work(); } catch (e) { await captureFailure(e); throw e; } finally { await browser.close(); }',
      ),
    ).toEqual([]);
  });
});
