import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';

export const settleMs = 400;

export function installObserver() {
  let active;
  window.startQaProfile = () => {
    const run = { start: performance.now(), frames: [], longTasks: [], events: [], observers: [] };
    active = run;
    let previous;
    function frame(now) {
      if (active !== run) return;
      if (previous !== undefined) run.frames.push(now - previous);
      previous = now;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    function collect(type, output, map, options = {}) {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) return false;
      const record = entries => output.push(...entries.filter(entry => entry.startTime >= run.start).map(map));
      const observer = new PerformanceObserver(list => record(list.getEntries()));
      observer.observe({ type, ...options });
      run.observers.push(() => {
        record(observer.takeRecords());
        observer.disconnect();
      });
      return true;
    }
    run.hasLongTasks = collect('longtask', run.longTasks, entry => entry.duration);
    run.hasEventTiming = collect('event', run.events, entry => ({
      id: entry.interactionId, name: entry.name, ms: entry.duration,
    }), { durationThreshold: 16 });
  };
  window.stopQaProfile = () => {
    const run = active;
    active = null;
    run.observers.forEach(stop => stop());
    return {
      frames: run.frames,
      longTasks: run.hasLongTasks ? run.longTasks : null,
      events: run.hasEventTiming ? run.events : null,
      observationMs: performance.now() - run.start,
    };
  };
  window.startQaProfile();
}

export async function sampler(page) {
  await page.addInitScript(installObserver);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const counters = async () => Object.fromEntries(
    (await cdp.send('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]),
  );
  return async function measure(action, { navigation = false } = {}) {
    if (!navigation) {
      await page.evaluate(() => new Promise(resolve => {
        window.startQaProfile();
        requestAnimationFrame(resolve);
      }));
    }
    const start = await counters();
    const started = performance.now();
    const details = await action();
    const readyMs = performance.now() - started;
    await setTimeout(settleMs);
    const sample = await page.evaluate(() => window.stopQaProfile());
    const end = await counters();
    assert.ok(sample.frames.length >= 2, 'Missing requestAnimationFrame interval samples');
    const delta = (metric, scale = 1) => {
      if (!(metric in end)) return null;
      const previous = start[metric] ?? 0;
      return (end[metric] >= previous ? end[metric] - previous : end[metric]) * scale;
    };
    return {
      readyMs, ...sample,
      scriptMs: delta('ScriptDuration', 1000),
      layoutMs: delta('LayoutDuration', 1000),
      layouts: delta('LayoutCount'),
      styleRecalculations: delta('RecalcStyleCount'),
      heapBytes: end.JSHeapUsedSize ?? null,
      domNodes: end.Nodes ?? null,
      details: details ?? null,
    };
  };
}

export function percentiles(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return { n: 0, p50: null, p95: null, max: null };
  const quantile = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(2);
  return { n: sorted.length, p50: quantile(0.5), p95: quantile(0.95), max: quantile(1) };
}

export function summarize(samples) {
  const stats = metric => percentiles(samples.map(sample => sample[metric]));
  const frames = samples.flatMap(sample => sample.frames);
  const taskSamples = samples.filter(sample => sample.longTasks !== null);
  const events = samples.flatMap(sample => {
    const byId = new Map();
    for (const event of sample.events ?? []) {
      if (event.id) byId.set(event.id, Math.max(event.ms, byId.get(event.id) ?? 0));
    }
    return [...byId.values()];
  });
  return {
    actionReadyMs: stats('readyMs'),
    rafGapMs: percentiles(frames),
    worstRafGapPerActionMs: percentiles(samples.map(sample => Math.max(...sample.frames))),
    longTasksPerAction: percentiles(taskSamples.map(sample => sample.longTasks.length)),
    longTaskDurationMs: percentiles(taskSamples.flatMap(sample => sample.longTasks)),
    eventTimingMs: percentiles(events),
    scriptMs: stats('scriptMs'),
    layoutMs: stats('layoutMs'),
    layouts: stats('layouts'),
    styleRecalculations: stats('styleRecalculations'),
    heapBytesAfter: stats('heapBytes'),
    domNodesAfter: stats('domNodes'),
  };
}
