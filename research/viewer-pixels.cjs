'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');

const root = path.resolve(process.argv[2] || '.');
const out = path.resolve(process.argv[3] || 'visual-results');
fs.mkdirSync(out, { recursive: true });
const puppeteer = createRequire(path.join(root, 'upstream', 'package.json'))('puppeteer');
const builds = Object.fromEntries(['baseline', 'candidate'].map(v =>
    [v, fs.readFileSync(path.join(root, 'visual-build', v + '.js'))]));
const delayMs = 500;
const initialCases = [
    { id: 'warm-early-out', warm: true, hold: 100, reverse: null, animation: false, ajax: true },
    { id: 'warm-partial-out', warm: true, hold: 650, reverse: null, animation: false, ajax: true },
    { id: 'warm-partial-reverse', warm: true, hold: 650, reverse: 150, animation: false, ajax: true },
    { id: 'cold-early-out', warm: false, hold: 100, reverse: null, animation: false, ajax: true },
    { id: 'warm-complete-out', warm: true, hold: 'complete', reverse: null, animation: false, ajax: true },
    { id: 'animated-out', warm: true, hold: 650, reverse: null, animation: true, ajax: true },
];
const animatedCases = [
    { id: 'animated-out', warm: true, hold: 650, reverse: null, animation: true, ajax: true },
    { id: 'animated-reverse-early', warm: true, hold: 650, reverse: 150, animation: true, ajax: true },
    { id: 'animated-reverse-settled', warm: true, hold: 650, reverse: 350, animation: true, ajax: true },
    { id: 'animated-reverse-late', warm: true, hold: 650, reverse: 600, animation: true, ajax: true },
    { id: 'animated-idle-out', warm: true, hold: 'idle', reverse: null, animation: true, ajax: true },
];
const batch = process.argv[4] || 'initial';
assert.ok(['initial', 'animated'].includes(batch), 'unknown batch');
const cases = batch === 'animated' ? animatedCases : initialCases;
const order = ['baseline', 'candidate', 'candidate', 'baseline'];
const colour = level => 40 + (level - 8) * 45;
const tileCache = new Map();

function crc32(buf) {
    let crc = 0xffffffff;
    for (const byte of buf) {
        crc ^= byte;
        for (let j = 0; j < 8; j++) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
    const name = Buffer.from(type);
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length, 0);
    name.copy(result, 4);
    data.copy(result, 8);
    result.writeUInt32BE(crc32(Buffer.concat([name, data])), result.length - 4);
    return result;
}
function pngTile(level, x, y) {
    const key = level + '/' + x + '/' + y;
    if (tileCache.has(key)) return tileCache.get(key);
    const size = 128;
    const worldSize = 2 ** level;
    const rows = Buffer.alloc((size * 3 + 1) * size);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const px = (x * size + i + 0.5) / worldSize;
            const py = (y * size + j + 0.5) / worldSize;
            const p = j * (size * 3 + 1) + 1 + i * 3;
            // Red identifies the pyramid level; green/blue display a common world-space pattern.
            // This is a diagnostic image, not a natural photograph or perceptual quality score.
            rows[p] = colour(level);
            rows[p + 1] = Math.max(0, Math.min(255, Math.floor(85 + 45 * Math.sin(px * 2 * Math.PI * 7) +
                45 * Math.cos(py * 2 * Math.PI * 11) +
                55 * (Math.floor(px * 16) % 2 === Math.floor(py * 16) % 2))));
            rows[p + 2] = Math.round(135 + 75 * Math.sin((px + py) * 2 * Math.PI * 24));
        }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size, 0);
    header.writeUInt32BE(size, 4);
    header[8] = 8;
    header[9] = 2; // opaque RGB
    const png = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header),
        chunk('IDAT', zlib.deflateSync(rows)),
        chunk('IEND', Buffer.alloc(0)),
    ]);
    tileCache.set(key, png);
    return png;
}
const sessions = new Map();
const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const lib = /^\/lib\/(baseline|candidate)\.js$/.exec(pathname);
    if (lib) {
        res.writeHead(200, { 'Content-Type': 'application/javascript', 'Cache-Control': 'no-store' });
        return res.end(builds[lib[1]]);
    }
    const page = /^\/page\/(baseline|candidate)$/.exec(pathname);
    if (page) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#111;}#viewer{width:512px;height:512px;background:#111;}</style><div id="viewer"></div><script src="/lib/' + page[1] + '.js"></script>');
    }
    const tile = /^\/tile\/([a-z0-9-]+)\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(pathname);
    if (tile) {
        const [, id, l, x, y] = tile;
        const session = sessions.get(id);
        if (!session) { res.writeHead(404); return res.end(); }
        const level = Number(l);
        const event = { level, x: Number(x), y: Number(y), startMs: performance.now() - session.start };
        session.requests.push(event);
        const timer = setTimeout(() => {
            if (res.destroyed) return;
            const png = pngTile(level, Number(x), Number(y));
            res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': png.length });
            event.endMs = performance.now() - session.start;
            event.result = 'response';
            res.end(png);
        }, delayMs);
        res.on('close', () => {
            clearTimeout(timer);
            if (!event.result) {
                event.endMs = performance.now() - session.start;
                event.result = 'aborted';
            }
        });
        return;
    }
    res.writeHead(404);
    res.end();
});

async function execute(page, config, id, capture) {
    return page.evaluate(async ({ config, id, capture }) => {
        const OSD = window.OpenSeadragon;
        if (!OSD) throw new Error('OpenSeadragon did not load');
        const baseZoom = 0.49, fineZoom = 1.96, outZoom = 0.98;
        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        const source = new OSD.TileSource({
            width: 4096, height: 4096, tileSize: 128, tileOverlap: 0,
            minLevel: 8, maxLevel: 12,
        });
        source.getTileUrl = (l, x, y) => '/tile/' + id + '/' + l + '/' + x + '/' + y + '.png';
        source.hasTransparency = () => false; // generated RGB fixture really is opaque
        const viewer = OSD({
            id: 'viewer', drawer: 'canvas', showNavigationControl: false,
            showNavigator: false, showSequenceControl: false, showReferenceStrip: false,
            mouseNavEnabled: false, autoResize: false, minZoomLevel: 0.4,
            defaultZoomLevel: config.warm ? baseZoom : fineZoom,
            maxZoomPixelRatio: 4, minZoomImageRatio: 0.4, visibilityRatio: 0.5,
            animationTime: 0.18, springStiffness: 6.5, blendTime: 0,
            immediateRender: true, alwaysBlend: false, minPixelRatio: 0.5,
            imageLoaderLimit: 8, maxTilesPerFrame: 8, maxImageCacheCount: 200,
            loadTilesWithAjax: config.ajax, tileRetryMax: 0, timeout: 8000,
        });
        let drawCount = 0;
        const failed = [];
        viewer.addHandler('update-viewport', () => { drawCount++; });
        viewer.addHandler('tile-load-failed', e => failed.push(String(e.message || e.tile?.url || 'tile failed')));
        await Promise.race([
            new Promise((resolve, reject) => {
                viewer.addOnceHandler('open', resolve);
                viewer.addOnceHandler('open-failed', e => reject(new Error('open failed: ' + e.message)));
                viewer.open(source);
            }),
            sleep(12000).then(() => { throw new Error('open timed out'); }),
        ]);
        const canvas = viewer.drawer.canvas;
        if (!canvas || viewer.drawer.getType() !== 'canvas') throw new Error('Canvas drawer unavailable');
        const ctx = canvas.getContext('2d');
        const levelColour = level => 40 + (level - 8) * 45;
        const targetLevel = zoom => Math.max(8, Math.min(12, Math.floor(Math.log2(512 * zoom / 0.5))));
        const centre = new OSD.Point(0.5, 0.5);
        function command(zoom, immediately) {
            const priorDraw = drawCount;
            viewer.viewport.zoomTo(zoom, centre, immediately);
            viewer.viewport.panTo(centre, immediately);
            return { time: performance.now(), drawCount: priorDraw, zoom, level: targetLevel(zoom) };
        }
        function sample(width, level) {
            const x = Math.floor((canvas.width - width) / 2);
            const y = Math.floor((canvas.height - width) / 2);
            // Compare every actual canvas pixel in the interior ROI; no tile-state proxy.
            const data = ctx.getImageData(x, y, width, width).data;
            let visible = 0, sharp = 0;
            const threshold = levelColour(level) - 4;
            for (let p = 0; p < data.length; p += 4) {
                if (data[p + 3] >= 250) {
                    visible++;
                    if (data[p] >= threshold) sharp++;
                }
            }
            const n = width * width;
            return { visible: visible / n, sharp: sharp / n };
        }
        async function waitForSharp(width, level, maxMs, description) {
            const deadline = performance.now() + maxMs;
            while (performance.now() < deadline) {
                const s = sample(width, level);
                if (s.sharp >= 0.999 && s.visible >= 0.999) return;
                await sleep(40);
            }
            throw new Error(description + ' did not achieve full diagnostic sharp coverage; zoom=' +
                viewer.viewport.getZoom(true) + ', sample=' + JSON.stringify(sample(width, level)));
        }

        if (config.warm) {
            command(baseZoom, true);
            await waitForSharp(220, 8, 12000, 'coarse warm-up');
            await sleep(100);
        }
        const fine = command(fineZoom, true);
        if (config.hold === 'complete' || config.hold === 'idle') {
            await waitForSharp(480, 10, 12000, 'fine warm-up');
            if (config.hold === 'idle') {
                const deadline = performance.now() + 15000;
                while (viewer.imageLoader.jobsInProgress || viewer.imageLoader.jobQueue.length) {
                    if (performance.now() > deadline) throw new Error('idle control did not reach an empty loader');
                    await sleep(40);
                }
            }
            await sleep(100);
        } else {
            await sleep(config.hold);
        }
        const pre = sample(480, 10);
        const loadBefore = {
            visible: pre.visible, sharp: pre.sharp, zoom: viewer.viewport.getZoom(true),
            jobs: viewer.imageLoader.jobsInProgress,
            queued: viewer.imageLoader.jobQueue.length,
        };
        let action = command(outZoom, !config.animation);
        const start = action.time;
        let reverse = null;
        const samples = [];
        const frames = [];
        let nextCapture = 0;
        let nextSample = 0;
        const duration = 4200;
        while (performance.now() - start <= duration) {
            await new Promise(requestAnimationFrame);
            let now = performance.now();
            if (config.reverse !== null && reverse === null && now - start >= config.reverse) {
                reverse = command(fineZoom, !config.animation);
                action = reverse;
                now = performance.now();
            }
            const age = now - start;
            if (age >= nextSample) {
                nextSample = age + 30;
                const zoom = viewer.viewport.getZoom(true);
                const settled = Math.abs(zoom - action.zoom) < 0.005 && drawCount > action.drawCount;
                const target = targetLevel(zoom);
                const px = sample(480, target);
                samples.push({
                    t: Math.round(age * 10) / 10, phase: reverse ? 'reverse' : 'out',
                    zoom, target, settled, drawCount, visible: px.visible, sharp: px.sharp,
                });
            }
            if (capture && age >= nextCapture) {
                const n = Math.round(nextCapture / 100);
                frames.push({ n, t: Math.round(age), data: canvas.toDataURL('image/png') });
                nextCapture += 100;
            }
        }
        const after = sample(480, targetLevel(action.zoom));
        const final = {
            visible: after.visible, sharp: after.sharp, zoom: viewer.viewport.getZoom(true),
            jobs: viewer.imageLoader.jobsInProgress, queued: viewer.imageLoader.jobQueue.length,
        };
        const reverseMs = reverse ? reverse.time - start : null;
        const viewport = { width: canvas.width, height: canvas.height, roi: 480, scale: window.devicePixelRatio };
        viewer.destroy();
        return {
            samples, frames, failed, before: loadBefore, final,
            fineToOutMs: start - fine.time, reverseMs,
            viewport,
        };
    }, { config, id, capture });
}

function summarize(result, requests, config) {
    const rows = result.samples;
    const finalAction = result.reverseMs ?? 0;
    const finalPhase = config.reverse === null ? 'out' : 'reverse';
    const finalRows = rows.filter(r => r.phase === finalPhase && r.t >= finalAction);
    function stableTime(metric, requireSettled) {
        // three consecutive >=99.9% frames; timing relative to last zoom command
        for (let i = 0; i + 2 < finalRows.length; i++) {
            if (finalRows.slice(i, i + 3).every(r => r[metric] >= 0.999 && (!requireSettled || r.settled))) {
                return +(finalRows[i].t - finalAction).toFixed(1);
            }
        }
        return null;
    }
    function deficit(which, list) {
        let total = 0;
        for (let i = 0; i + 1 < list.length; i++) {
            total += (1 - list[i][which]) * (list[i+1].t - list[i].t);
        }
        return +total.toFixed(1);
    }
    return {
        preVisible: result.before.visible, preSharp: result.before.sharp,
        preJobs: result.before.jobs, preQueued: result.before.queued,
        minVisible: Math.min(...rows.map(r => r.visible)),
        visibleDeficitMs: deficit('visible', rows),
        sharpDeficitMs: deficit('sharp', finalRows),
        timeToVisibleMs: stableTime('visible', false),
        timeToSharpMs: stableTime('sharp', true),
        finalVisible: result.final.visible, finalSharp: result.final.sharp,
        aborted: requests.filter(r => r.result === 'aborted').length,
        started: requests.length, failed: result.failed.length,
        samples: rows.length, actualHoldMs: +result.fineToOutMs.toFixed(1),
        actualReverseMs: result.reverseMs === null ? null : +result.reverseMs.toFixed(1),
    };
}
function median(numbers) {
    const values = numbers.filter(x => x !== null).sort((a, b) => a - b);
    if (!values.length) return null;
    return (values[Math.floor((values.length - 1) / 2)] + values[Math.ceil((values.length - 1) / 2)]) / 2;
}
function report(results) {
    const groups = cases.map(c => {
        const by = {};
        for (const variant of ['baseline', 'candidate']) {
            const records = results.filter(r => r.case === c.id && r.variant === variant);
            const metrics = {};
            for (const k of ['preVisible', 'preSharp', 'preJobs', 'preQueued', 'minVisible', 'visibleDeficitMs', 'sharpDeficitMs', 'timeToVisibleMs', 'timeToSharpMs', 'aborted', 'started']) {
                const vals = records.map(r => r.metrics[k]);
                // A missing recovery time is a censored observation, not a fast trial.
                metrics[k] = vals.some(v => v === null) ? null : median(vals);
            }
            by[variant] = metrics;
        }
        return { case: c.id, ...by };
    });
    fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ batch, delayMs, order, cases, groups, results }, null, 2));
    const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const format = n => n === null ? 'not reached' : Number(n).toFixed(1);
    let html = '<!doctype html><meta charset=utf-8><title>OpenSeadragon rendered-pixel A/B</title><style>body{font:15px system-ui;margin:24px;background:#f6f6f6;color:#222}section{margin:28px 0}table{border-collapse:collapse}td,th{padding:7px;border:1px solid #bbb;text-align:right}th:first-child,td:first-child{text-align:left}.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px;max-width:930px}img{width:100%;background:#111;display:block}.controls{margin:12px 0}input{width:min(100%,780px)}small{color:#555}</style><h1>Actual Canvas Viewer A/B</h1><p>500 ms tile response; 512×512 viewport, entire 480×480 central ROI sampled. False colour marks pyramid resolution, not natural visual appearance. The player uses actual captured CanvasDrawer frames at approximately 100 ms spacing. Exact timestamps are shown; one representative paired trial per scenario. Numerical summaries use two trials per variant.</p><table><tr><th>Scenario</th><th>Visible deficit ms B/C</th><th>Sharp deficit ms B/C</th><th>Stable sharp ms B/C</th><th>Minimum visible % B/C</th></tr>';
    for (const g of groups) {
        const b = g.baseline, c = g.candidate;
        html += '<tr><td>' + esc(g.case) + '</td><td>' + format(b.visibleDeficitMs) + ' / ' + format(c.visibleDeficitMs) + '</td><td>' + format(b.sharpDeficitMs) + ' / ' + format(c.sharpDeficitMs) + '</td><td>' + format(b.timeToSharpMs) + ' / ' + format(c.timeToSharpMs) + '</td><td>' + format(100*b.minVisible) + ' / ' + format(100*c.minVisible) + '</td></tr>';
    }
    html += '</table>';
    for (const cfg of cases) {
        const b = results.find(r => r.case === cfg.id && r.variant === 'baseline' && r.frames.length);
        const c = results.find(r => r.case === cfg.id && r.variant === 'candidate' && r.frames.length);
        if (!b || !c) continue;
        const n = Math.min(b.frames.length,c.frames.length);
        const id = cfg.id;
        html += '<section id="' + id + '"><h2>' + id + '</h2><div class=pair><div>Baseline<img alt="Baseline rendered frame" id="' + id + '-b" src="' + b.frames[0].file + '"></div><div>Candidate<img alt="Candidate rendered frame" id="' + id + '-c" src="' + c.frames[0].file + '"></div></div><div class=controls><button data-play="' + id + '">Play / Pause</button> <span id="' + id + '-time"></span><br><input id="' + id + '-slider" type=range min=0 max="' + (n-1) + '" value=0></div></section>';
    }
    const frames = cases.map(cfg => {
        const b = results.find(r => r.case === cfg.id && r.variant === 'baseline' && r.frames.length);
        const c = results.find(r => r.case === cfg.id && r.variant === 'candidate' && r.frames.length);
        return { id: cfg.id, b: b?.frames, c: c?.frames };
    });
    html += '<script>const sets=' + JSON.stringify(frames) + ';for(const s of sets){if(!s.b||!s.c)continue;const el=x=>document.getElementById(s.id+"-"+x);const slider=el("slider");const n=Math.min(s.b.length,s.c.length);let timer=null;function draw(){const i=+slider.value;el("b").src=s.b[i].file;el("c").src=s.c[i].file;el("time").textContent="Baseline "+s.b[i].t+" ms | candidate "+s.c[i].t+" ms";}slider.oninput=draw;document.querySelector("[data-play="+s.id+"]").onclick=()=>{if(timer){clearInterval(timer);timer=null;return;}slider.value=0;draw();timer=setInterval(()=>{if(+slider.value>=n-1){clearInterval(timer);timer=null;return;}slider.value=+slider.value+1;draw();},100);};draw();}</script>';
    fs.writeFileSync(path.join(out, 'index.html'), html);
    console.log('VISUAL_GROUPS ' + JSON.stringify(groups));
}

(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage',
            '--disable-background-timer-throttling','--disable-renderer-backgrounding'],
    });
    const results = [];
    try {
        // Pre-generate tiles used in requests to reduce first-run server variance.
        for (let l = 8; l <= 12; l++) {
            const n = 2 ** l / 128;
            // Only central half plus the full coarser grid is potentially visible.
            if (l > 10) continue;
            for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) pngTile(l,x,y);
        }
        for (const cfg of cases) {
            for (let i = 0; i < order.length; i++) {
                const variant = order[i];
                const id = cfg.id + '-' + i;
                const session = { start: performance.now(), requests: [] };
                sessions.set(id, session);
                const context = await browser.createBrowserContext();
                const page = await context.newPage();
                page.setDefaultTimeout(30000);
                await page.setViewport({ width: 512, height: 512, deviceScaleFactor: 1 });
                await page.goto(origin + '/page/' + variant, { waitUntil: 'load' });
                const result = await execute(page, cfg, id, i < 2);
                await context.close();
                await new Promise(r => setTimeout(r, 50));
                const metrics = summarize(result, session.requests, cfg);
                assert.ok(result.samples.length > 20, id + ': sample count insufficient');
                assert.ok(result.viewport.width === 512 && result.viewport.height === 512, id + ': wrong canvas size');
                const savedFrames = result.frames.map(f => {
                    const dir = path.join('frames', id);
                    const rel = path.join(dir, String(f.n).padStart(3, '0') + '.png');
                    fs.mkdirSync(path.join(out, dir), { recursive: true });
                    fs.writeFileSync(path.join(out, rel), Buffer.from(f.data.split(',')[1], 'base64'));
                    return { file: rel.replaceAll(path.sep, '/'), t: f.t };
                });
                const record = { case: cfg.id, variant, trial: i, metrics, samples: result.samples,
                    frames: savedFrames, requests: session.requests, pre: result.before, final: result.final,
                    tileFailures: result.failed, recovered: result.final.visible >= 0.999 && result.final.sharp >= 0.999 };
                results.push(record);
                fs.writeFileSync(path.join(out, 'progress.json'), JSON.stringify(results, null, 2));
                console.log('VISUAL_TRIAL ' + JSON.stringify({ case: cfg.id, variant, trial: i, ...metrics }));
            }
        }
        report(results);
        // Product regressions are reported after preserving every completed trial and its frames.
        if (results.some(r => !r.recovered || r.tileFailures.length)) {
            console.error('At least one trial did not recover or emitted a tile-load-failed event. See summary.json.');
            process.exitCode = 1;
        }
    } finally {
        await browser.close();
        server.close();
    }
})().catch(err => {
    console.error(err);
    server.close();
    process.exitCode = 1;
});
