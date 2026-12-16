// Renderiza o vídeo quadro a quadro.
//   node render.mjs                      -> out/ceu-azul.mp4 (com build/mix.wav)
//   node render.mjs --stills 0.5,3,10    -> out/stills/t_0.5.jpg ...
//   node render.mjs --from 10 --to 20    -> trecho, sem áudio (prévia rápida)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('[página]', m.text()); });
page.on('pageerror', e => console.log('[erro]', e.message));
await page.goto(`http://127.0.0.1:${port}/index.html?render=1`);
await page.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
const DUR = await page.evaluate(() => window.DURATION);
const FPS = 30;

const grab = t => page.evaluate(t => window.renderFrame(t), t);

if (args.stills) {
  const dir = path.join(ROOT, 'out', 'stills');
  fs.mkdirSync(dir, { recursive: true });
  for (const s of String(args.stills).split(',')) {
    const t = parseFloat(s);
    fs.writeFileSync(path.join(dir, `t_${t.toFixed(2)}.jpg`), Buffer.from(await grab(t), 'base64'));
  }
  console.log('stills em', dir);
} else {
  const from = args.from ? parseFloat(args.from) : 0;
  const to = args.to ? parseFloat(args.to) : DUR;
  const parcial = args.from || args.to;
  fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
  const out = path.join(ROOT, 'out', args.out || (parcial ? `trecho_${from}-${to}.mp4` : 'ceu-azul.mp4'));
  const audio = path.join(ROOT, 'build', 'mix.wav');
  const ffArgs = ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-'];
  if (!parcial && fs.existsSync(audio)) ffArgs.push('-i', audio, '-c:a', 'aac', '-b:a', '192k', '-shortest');
  ffArgs.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', out);
  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
  const n0 = Math.round(from * FPS), n1 = Math.round(to * FPS);
  const t0 = Date.now();
  for (let n = n0; n < n1; n++) {
    const buf = Buffer.from(await grab(n / FPS), 'base64');
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if ((n - n0) % 150 === 0) console.log(`quadro ${n - n0}/${n1 - n0}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  console.log('pronto:', out);
}
await browser.close();
server.close();
