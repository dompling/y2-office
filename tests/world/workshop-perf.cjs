const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function settings(env) {
  function integer(key, fallback, min, max) {
    const value = Number(env[key] ?? fallback);
    assert(Number.isInteger(value) && value >= min && value <= max, key + " must be " + min + ".." + max);
    return value;
  }
  return {
    headed: !!integer("Y2_HEADED", 0, 0, 1),
    rounds: integer("Y2_PERF_ROUNDS", 3, 1, 30),
    warmup: integer("Y2_PERF_WARMUP", 20, 1, 600),
    samples: integer("Y2_PERF_SAMPLES", 120, 2, 3600),
    cycles: integer("Y2_PERF_CYCLES", 3, 1, 50),
    timeoutMs: integer("Y2_PERF_TIMEOUT_MS", 90000, 1000, 3600000),
    slowBlankMs: integer("Y2_PERF_BLANK_MS", 50, 1, 1000),
  };
}

function stats(values) {
  assert(values.length && values.every(x => Number.isFinite(x) && x >= 0), "invalid sample");
  const sorted = [...values].sort((a,b) => a-b);
  const rank = p => sorted[Math.ceil(p * sorted.length) - 1];
  return {n: sorted.length, p50: rank(.5), p95: rank(.95), p99: rank(.99), max: sorted.at(-1)};
}

// Wrap the two constructors only in the in-memory test build. Fail on source drift.
function instrument(source, kind) {
  const pattern = /new T\.WebGLRenderer\(\{[^{}]*\}\)/g;
  assert.equal(source.match(pattern)?.length, 1, "expected one renderer in " + kind);
  return source.replace(pattern, 'window.__trackRenderer($&, "' + kind + '")');
}

async function bundle(options) {
  const seen = new Set();
  const plugin = {name: "workshop-probe", setup(build) {
    build.onLoad({filter: /[\\/]world[\\/](life[\\/]observe\.ts|editor[\\/]RenovationPanel\.tsx)$/}, ({path: file}) => {
      const kind = file.endsWith(".tsx") ? "decor" : "life";
      seen.add(kind);
      return {loader: kind === "decor" ? "tsx" : "ts", contents: instrument(fs.readFileSync(file, "utf8"), kind)};
    });
  }};
  const result = await require("esbuild").build({...options, plugins: [...(options.plugins??[]),plugin]});
  assert.equal(seen.size, 2, "missing workshop probe");
  return result.outputFiles[0].text;
}

// Runs in the page. Keep only numbers, never a global reference to a renderer or canvas.
function installProbe() {
  const state = window.__resources = {renderers: [], losses: 0, foregroundLost: false};
  const check = () => {
    if (document.hidden || !document.hasFocus()) state.foregroundLost = true;
  };
  check();
  window.addEventListener("blur", () => { state.foregroundLost = true; });
  document.addEventListener("visibilitychange", check);
  window.__trackRenderer = (renderer, kind) => {
    const row = {kind, frames: 0, peak: {}, disposed: false};
    state.renderers.push(row);
    renderer.domElement.addEventListener("webglcontextlost", () => { if (!row.disposed) state.losses++; });
    const {render, dispose, info} = renderer;
    const memory = () => ({geometries: info.memory.geometries, textures: info.memory.textures});
    renderer.render = function(...args) {
      const result = render.apply(this, args);
      const now = performance.now();
      row.frames++;
      row.last = {calls: info.render.calls, triangles: info.render.triangles, ...memory()};
      for (const k in row.last) row.peak[k] = Math.max(row.peak[k] || 0, row.last[k]);
      if (kind === "life") window.__renderSample?.(now, row.last);
      return result;
    };
    renderer.dispose = function(...args) {
      row.beforeDispose = memory();
      const result = dispose.apply(this, args);
      row.afterDispose = memory();
      row.disposed = true;
      return result;
    };
    return renderer;
  };
}

// rAF and render-return have different clocks. The simulation may skip draws.
function collect({warmup, samples, game}) {
  return new Promise(resolve => {
    const raf = [], render = [], peak = {};
    function stream(target) {
      let previous, count = 0;
      return (now, metrics) => {
        if (target.length === samples) return;
        if (count++ >= warmup) {
          target.push(+(now - previous).toFixed(3));
          for (const k in metrics) peak[k] = Math.max(peak[k] || 0, metrics[k]);
        }
        previous = now;
        if (raf.length === samples && (!game || render.length === samples)) {
          cancelAnimationFrame(frame);
          delete window.__renderSample;
          resolve({raf, ...(game ? {render, peak} : {}), visible: !document.hidden,
            focused: document.hasFocus(), foregroundLost: window.__resources.foregroundLost});
        }
      };
    }
    const tick = stream(raf);
    let frame;
    function draw() {
      frame = requestAnimationFrame(draw);
      tick(performance.now());
    }
    if (game) window.__renderSample = stream(render);
    frame = requestAnimationFrame(draw);
  });
}

async function deadline(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(label + " timed out after " + ms + "ms")), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function renovate(page, press, config, result) {
  const cdp = await page.context().newCDPSession(page);
  async function snapshot() {
    const {usedSize} = await cdp.send("Runtime.getHeapUsage");
    const {nodes, jsEventListeners} = await cdp.send("Memory.getDOMCounters");
    const live = await page.evaluate(() => window.__resources.renderers
      .filter(r => !r.disposed).map(r => ({kind: r.kind, ...r.last})));
    return {heapBytes: usedSize, nodes, jsEventListeners, live};
  }
  const home = page.locator('canvas[data-scene="home"][data-floor="1"]');
  const button = name => page.getByRole("button", {name, exact:true});
  await press("暂停");
  await page.locator('button[aria-pressed="true"]').filter({hasText:/^暂停$/}).waitFor();
  const clock = () => page.locator("header strong").textContent();
  const pausedAt = await clock();
  result.before = await snapshot();
  result.cycles = [];
  for (let i = 0; i < config.cycles; i++) {
    const started = await page.evaluate(() => {
      const gaps = [];
      let previous = performance.now(), id;
      function tick() {
        const now = performance.now();
        gaps.push(+(now-previous).toFixed(3));
        previous = now;
        id = requestAnimationFrame(tick);
      }
      id = requestAnimationFrame(tick);
      window.__stopCycle = () => {
        cancelAnimationFrame(id);
        delete window.__stopCycle;
        return {gaps, end: performance.now()};
      };
      return previous;
    });
    await press("暂停装修");
    await page.getByLabel("拖动家具").waitFor();
    const finish = await button("胡桃木").isEnabled() ? "胡桃木" : "浅石灰";
    await press(finish);
    await press("应用装修");
    await button("应用装修").waitFor({state: "detached"});
    assert(await button(finish).isDisabled(), "finish was not applied");
    const applied = await snapshot();
    await press("撤销装修");
    assert(await button(finish).isEnabled(), "undo did not restore finish");
    const undone = await snapshot();
    await press("返回生活");
    await home.waitFor();
    assert.equal(await clock(), pausedAt);
    assert.equal(await button("暂停").getAttribute("aria-pressed"), "true");
    const {gaps, end} = await page.evaluate(() => window.__stopCycle());
    result.cycles.push({elapsedMs: +(end-started).toFixed(2), rafMs: stats(gaps), applied, undone, returned: await snapshot()});
  }
  await press("返回建造");
  await page.getByLabel("建造平面图").waitFor();
  // Allow React passive effects to finish. No forced GC or context loss.
  await page.waitForFunction(() => window.__resources.renderers.every(r => r.disposed));
  result.after = await snapshot();
  await cdp.detach();
}

async function measure(page, app, config, profile, out, game) {
  await page.route("https://workshop.invalid/**", route => route.fulfill({
    contentType: "text/html", body: '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>'
  }));
  await page.goto("https://workshop.invalid/local");
  await page.bringToFront();
  await page.evaluate(installProbe);
  const press = async name => {
    const b = page.getByRole("button", {name, exact:true});
    await (profile.isMobile ? b.tap() : b.click());
  };
  if (game) {
    const [w,h] = profile.isMobile ? [340,300] : [900,360];
    await page.addScriptTag({content: app});
    await page.addStyleTag({content: '.y2-workshop canvas{width:'+w+'px!important;height:'+h+'px!important;min-height:'+h+'px!important;flex:none!important}'});
    for (const label of ["主人","自由建造 · 试验","二维平面图","森间模板","居民生活","1F"]) await press(label);
    out.canvas = await page.locator('canvas[data-scene="home"][data-floor="1"]').evaluate(c => {
      const gl = c.getContext("webgl2") || c.getContext("webgl");
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return {pixels:[c.width,c.height], dpr:devicePixelRatio, renderer:ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown"};
    });
  }
  const raw = await deadline(page.evaluate(collect, {...config, game}), config.timeoutMs, "frame sample");
  Object.assign(out, raw, {rafMs: stats(raw.raf)});
  if (game) {
    out.renderMs = stats(raw.render);
    await renovate(page, press, config, out);
  }
}

function warnings(pair, config) {
  const flags = [];
  if (pair.blank.rafMs.p95 >= config.slowBlankMs) flags.push("slow-blank");
  for (const phase of ["blank","game"]) {
    const p = pair[phase];
    if (!p.visible || !p.focused || p.foregroundLost || p.resources.foregroundLost) flags.push(phase + "-background");
  }
  return flags;
}

function summary(pairs) {
  return ["desktop","touch"].map(view => {
    const rows = pairs.filter(p => p.view === view && p.complete);
    if (!rows.length) return {view, rounds:0};
    const cycles = rows.flatMap(p => p.game.cycles);
    return {view, rounds:rows.length, flagged:rows.filter(p => p.flags.length).length,
      blankRafP95Ms:stats(rows.map(p => p.blank.rafMs.p95)),
      gameRafP95Ms:stats(rows.map(p => p.game.rafMs.p95)),
      renderP95Ms:stats(rows.map(p => p.game.renderMs.p95)),
      cycleMs:stats(cycles.map(c => c.elapsedMs)),
      renderers:rows.reduce((sum,p) => sum + p.game.resources.renderers.length,0),
      disposed:rows.reduce((sum,p) => sum + p.game.resources.renderers.filter(r => r.disposed).length,0)};
  });
}

async function run(chromium, options) {
  const config = settings(process.env);
  const output = path.resolve(process.env.Y2_PERF_OUT || "workshop-perf-" + Date.now() + ".json");
  const report = {schemaVersion:1, startedAt:new Date().toISOString(), config,
    host:{platform:process.platform, arch:process.arch, node:process.version},
    scope:"isolated workshop, desktop and emulated touch", pairs:[], status:"running"};
  const app = await bundle(options);
  let browser;
  try {
    browser = await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME,args:["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}:{channel:"chrome"}), headless:!config.headed});
    report.host.chrome = browser.version();
    for (let n = 1; n <= config.rounds; n++) {
      for (const mobile of [false,true]) {
        const profile = {viewport:mobile ? {width:390,height:844} : {width:1366,height:850},
          isMobile:mobile, hasTouch:mobile, deviceScaleFactor:1};
        const pair = {round:n, view:mobile ? "touch" : "desktop", profile,
          order:n%2 ? ["blank","game"] : ["game","blank"], complete:false};
        report.pairs.push(pair);
        for (const phase of pair.order) {
          const out = pair[phase] = {errors:[]};
          const page = await browser.newPage(profile);
          page.setDefaultTimeout(Math.min(config.timeoutMs, 30000));
          page.on("pageerror", e => out.errors.push(e.message));
          try {
            await measure(page, app, config, profile, out, phase === "game");
          } finally {
            out.resources = await deadline(page.evaluate(() => window.__resources), 3000, "probe readback").catch(() => null);
            await page.close();
          }
          assert.deepEqual(out.errors, []);
          assert.equal(out.resources.losses, 0, "WebGL context lost");
          if (phase === "game") {
            const rows = out.resources.renderers;
            assert.equal(rows.filter(r => r.kind === "decor").length, config.cycles, "decor renderer churn");
            assert.equal(rows.filter(r => r.kind === "life").length, config.cycles + 1, "life renderer churn");
            assert(rows.every(r => r.disposed && r.frames > 0), "missing draw or dispose");
          }
        }
        pair.flags = warnings(pair, config);
        pair.complete = true;
        console.log("perf", pair.view, n, "blank/game rAF + render p95 ms",
          pair.blank.rafMs.p95, pair.game.rafMs.p95, pair.game.renderMs.p95, pair.flags);
      }
    }
    report.status = report.pairs.some(p => p.flags.length) ? "flagged" : "complete";
  } catch (e) {
    report.status = "failed";
    report.error = e.message.slice(0,1500);
    throw e;
  } finally {
    await browser?.close();
    report.summary = summary(report.pairs);
    fs.writeFileSync(output, JSON.stringify(report,null,2) + "\n");
    console.log("perf JSON", output, report.status);
  }
}

module.exports = {run, settings, stats, instrument, installProbe, collect, deadline, warnings, summary};
