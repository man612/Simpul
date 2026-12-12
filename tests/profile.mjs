import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import browserConfig from './browser.cjs';
import { describeFixture, fixture } from './fixtures.mjs';
import { sampler, settleMs, summarize } from './perf-metrics.mjs';
import { browserScenarios } from './perf-scenarios.mjs';
import { startChromeTrace } from './chrome-trace.mjs';

const viewport = { width: 390, height: 844 };
const pwd = fileURLToPath(new URL('..', import.meta.url));

function git(...args) {
  return execFileSync('git', args, { cwd: pwd, encoding: 'utf8' }).trim();
}

async function cgroup(name) {
  return readFile('/sys/fs/cgroup/' + name, 'utf8').then(value => value.trim(), () => null);
}

async function browserGraphics(browser) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const debug = gl?.getExtension('WEBGL_debug_renderer_info');
      const result = {
        webgl2: Boolean(gl),
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
      };
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return result;
    });
  } finally {
    await page.close();
  }
}

function revision(server) {
  return server.app.inject('/api/workspace').then(response => {
    assert.equal(response.statusCode, 200);
    return response.json();
  });
}

function printSummary(report) {
  const format = ({ n, p50, p95, max }) => n ? [p50, p95, max].join('/') : '—';
  const rows = Object.entries(report.summary).map(([scenario, metrics]) => ({
    scenario,
    actions: metrics.actionReadyMs.n,
    'ready ms p50/p95/max': format(metrics.actionReadyMs),
    'rAF gaps': metrics.rafGapMs.n,
    'rAF ms p50/p95/max': format(metrics.rafGapMs),
    'worst gap/action p95': metrics.worstRafGapPerActionMs.p95,
    'long tasks': metrics.longTaskDurationMs.n,
    'Event Timing IDs': metrics.eventTimingMs.n,
    'heap bytes p50/p95/max': format(metrics.heapBytesAfter),
  }));
  console.table(rows);
}

export async function profile(server, args, postgres = null) {
  if (new Set(args).size !== args.length || args.some(arg => arg !== '--trace' && !/^--samples=\d+$/.test(arg))
      || args.filter(arg => arg.startsWith('--samples=')).length > 1) {
    throw new Error('Usage: npm run test:perf -- [--samples=20] [--engine=docker|podman] [--trace]');
  }
  const count = Number(args.find(arg => arg.startsWith('--samples='))?.split('=')[1] ?? 20);
  assert.ok(count >= 1 && count <= 100, 'Sample count must be 1–100');
  const { data } = await revision(server);
  // Hash the canonical generator output, independent of JSONB object key ordering.
  const generated = fixture('large');
  assert.deepEqual(data, generated);
  const browser = await browserConfig.launchBrowser();
  try {
    const graphics = await browserGraphics(browser);
    const timestamp = new Date().toISOString();
    const directory = new URL('../test-results/', import.meta.url);
    await mkdir(directory, { recursive: true });
    const timestampFile = 'perf-' + timestamp.replaceAll(':', '-');
    const traceFile = args.includes('--trace') ? new URL(timestampFile + '.trace.json', directory) : null;
    const report = {
      timestamp,
      commit: git('rev-parse', 'HEAD'),
      dirty: Boolean(git('status', '--porcelain')),
      environment: {
        platform: process.platform, os: os.release(), arch: os.arch(),
        node: process.version, cpu: os.cpus()[0]?.model, availableCpu: os.availableParallelism(),
        memoryBytes: os.totalmem(), cpuMax: await cgroup('cpu.max'), memoryMax: await cgroup('memory.max'),
        chromium: browser.version(), executableOverride: Boolean(browserConfig.executablePath),
        launchArgs: browserConfig.args, graphics, headless: true, viewport, deviceScaleFactor: 1,
        database: server.database, postgres, reducedMotion: 'no-preference', serviceWorkers: 'block',
      },
      fixture: describeFixture('large', generated),
      method: { count, discardedWarmups: 1, settleMs, percentiles: 'nearest rank', metricsInMsUnlessNamedOtherwise: true },
      diagnosticTrace: traceFile ? { file: timestampFile + '.trace.json', recordedDuring: 'discarded warmup' } : null,
      omitted: [
        'Field INP (Event Timing in the report is a local, thresholded diagnostic)',
        'React commits (normal production build)',
        'Physical refresh rate, GPU/VRAM timings and Android',
      ],
      skipped: graphics.webgl2 ? [] : ['scene-open, scene-orbit, scene-zoom, scene-select: WebGL2 unavailable'],
      samples: {},
      summary: {},
    };
    console.log('Profile environment', JSON.stringify(report.environment));
    console.log('Fixture', JSON.stringify(report.fixture));
    for (let iteration = 0; iteration <= count; iteration++) {
      const context = await browser.newContext({
        viewport, deviceScaleFactor: 1, reducedMotion: 'no-preference', serviceWorkers: 'block',
      });
      const trace = iteration === 0 && traceFile ? await startChromeTrace(browser, traceFile) : null;
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.setDefaultNavigationTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const measure = await sampler(page);
        await browserScenarios(page, server.origin, async (name, run, options) => {
          try {
            const result = await measure(run, options);
            if (iteration > 0) (report.samples[name] ??= []).push(result);
          } catch (error) {
            // Report captured browser errors even when readiness times out.
            if (errors.length) console.error('Uncaught app errors during ' + name + ':', JSON.stringify(errors));
            throw new Error(name + ' failed on iteration ' + iteration, { cause: error });
          }
        }, graphics.webgl2);
        assert.deepEqual(errors, [], 'Uncaught app errors');
      } finally {
        try {
          if (trace) await trace();
        } finally {
          await context.close();
        }
      }
      const after = await revision(server);
      assert.equal(after.data.length, data.length + 1);
      const restored = await server.app.inject({
        method: 'PUT', url: '/api/workspace', payload: { revision: after.revision, data },
      });
      assert.equal(restored.statusCode, 200, 'Restore only the runner-owned synthetic workspace');
      console.log(iteration ? 'Profile sample ' + iteration + '/' + count : 'Profile warmup discarded');
    }
    for (const [name, samples] of Object.entries(report.samples)) {
      assert.equal(samples.length, count);
      report.summary[name] = summarize(samples);
    }
    assert.ok(Object.keys(report.summary).length > 0);
    printSummary(report);
    for (const reason of report.skipped) console.log('SKIPPED:', reason);
    const reportFile = new URL(timestampFile + '.json', directory);
    await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    console.log('Profile JSON:', fileURLToPath(reportFile));
  } finally {
    await browser.close();
  }
}
