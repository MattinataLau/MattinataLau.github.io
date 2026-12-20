// 喵屋钓客 · 网页版
import images from './sprites.js';

// 存档里的列表从 1 开始，食盆和家具则用稳定的槽位名。两者都存为对象。
// 只有多返回值用临时数组，避免和存档列表混用。
function multi(...parts) { return parts; }
function values(v) { return Array.isArray(v) ? v : [v]; }
function first(v) { return Array.isArray(v) ? v[0] : v; }
function present(v) { return v !== false && v != null; }
function fallback(v, alternative) { return present(v) ? v : alternative(); }
function when(v, result) { return present(v) ? result() : v; }
function modulo(a, b) { return a - Math.floor(a / b) * b; }
function sizeOf(items) {
  if (typeof items === 'string') return items.length;
  let n = 0;
  while (items[n + 1] !== undefined) n++;
  return n;
}
function append(items, ...entries) {
  let n = sizeOf(items);
  for (const entry of entries) items[++n] = entry;
}
function removeAt(items, index) {
  const n = sizeOf(items);
  if (index === undefined) index = n;
  if (index < 1 || index > n) return;
  const old = items[index];
  for (let i = index; i < n; i++) items[i] = items[i + 1];
  delete items[n];
  return old;
}
function sortBy(items, less) {
  const list = [];
  for (let i = 1; items[i] !== undefined; i++) list.push(items[i]);
  list.sort((a, b) => less(a,b) ? -1 : less(b,a) ? 1 : 0);
  list.forEach((v, i) => { items[i + 1] = v; });
}
function pairs(items) {
  return Object.keys(items).filter(k => items[k] !== undefined).map(k => [k, items[k]]);
}
function firstKey(items) { return Object.keys(items).find(k => items[k] !== undefined); }
function valueType(v) { return v == null ? 'nil' : typeof v === 'object' ? 'table' : typeof v; }
function toNumber(v) {
  if (v == null || v === '') return;
  const number = Number(v);
  return Number.isFinite(number) ? number : undefined;
}
function placementNumber(slot) {
  const match = /#(\d+)$/.exec(slot);
  return match ? Number(match[1]) : 0;
}
function attempt(fn, ...args) {
  try { return [true, fn(...args)]; } catch (e) { return [false, e]; }
}
function random(low, high) {
  if (low === undefined) return Math.random();
  if (high === undefined) { high = low; low = 1; }
  return low + Math.floor(Math.random() * (high - low + 1));
}
function localTime(format) {
  const d = new Date();
  const pad = n => (n < 10 ? '0' : '') + n;
  if (format === '*t') return { hour: d.getHours(), min: d.getMinutes() };
  return d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate()) + ' ' +
    pad(d.getHours()) + ':' + pad(d.getMinutes());
}


// 适配原游戏 Art / NanoVG 接口。所有坐标沿用场景的逻辑像素。
const Graphics = (function () {
  const sprites = new Map();
  const pending = new Map();
  const missing = { handle: 0, w: 0, h: 0 };
  const normalize = path => path.startsWith('./') ? path.slice(2) : path;

  function loadImage(path) {
    if (sprites.has(path)) return Promise.resolve();
    if (pending.has(path)) return pending.get(path);

    const request = new Promise((resolve, reject) => {
      const img = new Image();
      const timer = setTimeout(fail, 8000);
      function cleanup() {
        clearTimeout(timer);
        img.removeEventListener('load', ready);
        img.removeEventListener('error', fail);
        pending.delete(path);
      }
      function fail() {
        cleanup();
        img.removeAttribute('src');
        reject(new Error('图片加载失败 ' + path));
      }
      function ready() {
        if (!img.naturalWidth || !img.naturalHeight) return fail();
        cleanup();
        sprites.set(path, { handle: img, w: img.naturalWidth, h: img.naturalHeight });
        resolve();
      }
      img.addEventListener('load', ready);
      img.addEventListener('error', fail);
      img.src = images[path];
    });
    pending.set(path, request);
    return request;
  }

  // 同一批最多六张在途。等待本批结束再报错，重试时只补失败的文件。
  async function load(paths, onProgress) {
    const list = Array.from(new Set(paths.map(normalize)));
    for (const path of list) {
      if (!/^Images\/[a-z]+\/[a-z0-9_-]+\.png$/i.test(path)) {
        throw new Error('不支持的图片路径 ' + path);
      }
    }
    let next = 0;
    let done = 0;
    let error;
    async function worker() {
      while (!error && next < list.length) {
        const path = list[next++];
        try {
          await loadImage(path);
          done++;
          if (!error && onProgress) onProgress(done, list.length);
        } catch (err) {
          error = err;
        }
      }
    }
    const workers = [];
    for (let i = 0; i < Math.min(6, list.length); i++) workers.push(worker());
    await Promise.all(workers);
    if (error) throw error;
  }

  function Get(ctx, path) {
    return (path && sprites.get(normalize(path))) || missing;
  }

  function Size(ctx, path) {
    const item = Get(ctx, path);
    return multi(item.w, item.h);
  }

  function drawSprite(ctx, path, cx, cy, w, h, opts, feet) {
    const item = Get(ctx, path);
    if (!item.handle) return;
    if (w == null) w = h == null ? item.w : h * item.w / item.h;
    if (h == null) h = w * item.h / item.w;
    const ax = feet || opts.ax == null ? 0.5 : opts.ax;
    const ay = feet ? 1 : (opts.ay == null ? 0.5 : opts.ay);
    ctx.save();
    try {
      ctx.translate(cx, cy);
      if (opts.flip) ctx.scale(-1, 1);
      if (opts.rotate) ctx.rotate(opts.rotate);
      if (opts.alpha != null) ctx.globalAlpha *= clamp(opts.alpha);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(item.handle, -w * ax, -h * ay, w, h);
    } finally {
      ctx.restore();
    }
  }

  function Draw(ctx, path, cx, cy, w, h, opts = {}) {
    drawSprite(ctx, path, cx, cy, w, h, opts, false);
  }

  function DrawFeet(ctx, path, cx, bottomY, w, h, opts = {}) {
    drawSprite(ctx, path, cx, bottomY, w, h, opts, true);
  }

  const clamp = n => Math.max(0, Math.min(1, n));

  function nvgRGBA(r = 255, g = 255, b = 255, a = 255) {
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a / 255) + ')';
  }

  // Lua 颜色表下标从 1 开始，也接受已经转换的 CSS 颜色与渐变。
  function color(c) {
    return typeof c === 'object' && c[1] != null ? nvgRGBA(c[1], c[2], c[3], c[4]) : c;
  }

  const font = size => size + 'px "MiaoPixel", "PingFang SC", "Microsoft YaHei", sans-serif';

  function TextOutline(ctx, text, x, y, size, fill, outline, align, valign, width = 2) {
    ctx.save();
    try {
      ctx.font = font(size);
      ctx.textAlign = align || 'left';
      ctx.textBaseline = valign || 'middle';
      if (outline != null) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2 * Math.max(1, width);
        ctx.strokeStyle = color(outline);
        ctx.strokeText(String(text), x, y);
      }
      ctx.fillStyle = color(fill);
      ctx.fillText(String(text), x, y);
    } finally {
      ctx.restore();
    }
  }

  function Text(ctx, text, x, y, size, fill, align, valign) {
    TextOutline(ctx, text, x, y, size, fill, undefined, align, valign);
  }

  function TextWidth(ctx, text, size) {
    ctx.save();
    try {
      ctx.font = font(size);
      return ctx.measureText(String(text)).width;
    } finally {
      ctx.restore();
    }
  }

  // 像素家具按当前变换对齐物理像素，避免色块间产生细缝。
  // 旋转中的鱼摆和指针保留连续坐标。旧 WebView 无 getTransform 时也走连续坐标。
  const grids = new WeakMap();
  function nvgSave(ctx) {
    ctx.save();
    let state = grids.get(ctx);
    if (!state) {
      state = { grid: null, stack: [] };
      grids.set(ctx, state);
    }
    state.stack.push(state.grid);
  }

  function nvgRestore(ctx) {
    ctx.restore();
    const state = grids.get(ctx);
    if (state) state.grid = state.stack.pop();
  }

  function resetGrid(ctx) {
    const state = grids.get(ctx);
    if (state) state.grid = null;
  }

  function nvgShapeAntiAlias(ctx, enabled) {
    ctx.imageSmoothingEnabled = !!enabled;
    resetGrid(ctx);
    const state = grids.get(ctx);
    if (state && !enabled && typeof ctx.getTransform === 'function') {
      const m = ctx.getTransform();
      if (m.a && m.d && !m.b && !m.c) state.grid = m;
    }
  }

  function snap(n, scale, offset) {
    return (Math.round(n * scale + offset) - offset) / scale;
  }

  function nvgRect(ctx, x, y, w, h) {
    const state = grids.get(ctx);
    const m = state && state.grid;
    if (!m) return ctx.rect(x, y, w, h);
    const left = snap(x, m.a, m.e);
    const top = snap(y, m.d, m.f);
    ctx.rect(left, top, snap(x + w, m.a, m.e) - left, snap(y + h, m.d, m.f) - top);
  }

  function nvgRoundedRect(ctx, x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    if (!(r > 0)) return ctx.rect(x, y, w, h);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function nvgEllipse(ctx, x, y, rx, ry) {
    if (rx <= 0 || ry <= 0) return;
    ctx.moveTo(x + rx, y);
    if (rx === ry) {
      ctx.arc(x, y, rx, 0, Math.PI * 2);
    } else if (typeof ctx.ellipse === 'function') {
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.restore();
    }
    ctx.closePath();
  }

  function nvgLinearGradient(ctx, x1, y1, x2, y2, from, to) {
    const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    gradient.addColorStop(0, color(from));
    gradient.addColorStop(1, color(to));
    return gradient;
  }

  function nvgIntersectScissor(ctx, x, y, w, h) {
    ctx.beginPath();
    ctx.rect(x, y, Math.max(0, w), Math.max(0, h));
    ctx.clip();
    ctx.beginPath();
  }

  return {
    load,
    Art: { Get, Size, Draw, DrawFeet, Text, TextOutline, TextWidth },
    NVG_ROUND: 'round',
    nvgRGBA, nvgSave, nvgRestore, nvgShapeAntiAlias, nvgRect, nvgRoundedRect,
    nvgEllipse, nvgLinearGradient, nvgIntersectScissor,
    nvgCircle(ctx, x, y, r) { nvgEllipse(ctx, x, y, r, r); },
    nvgBeginPath(ctx) { ctx.beginPath(); },
    nvgClosePath(ctx) { ctx.closePath(); },
    nvgMoveTo(ctx, x, y) { ctx.moveTo(x, y); },
    nvgLineTo(ctx, x, y) { ctx.lineTo(x, y); },
    nvgQuadTo(ctx, x1, y1, x2, y2) { ctx.quadraticCurveTo(x1, y1, x2, y2); },
    nvgFill(ctx) { ctx.fill(); },
    nvgFillColor(ctx, c) { ctx.fillStyle = color(c); },
    nvgFillPaint(ctx, paint) { ctx.fillStyle = paint; },
    nvgStroke(ctx) { ctx.stroke(); },
    nvgStrokeColor(ctx, c) { ctx.strokeStyle = color(c); },
    nvgStrokeWidth(ctx, width) { ctx.lineWidth = width; },
    nvgLineCap(ctx, cap) { ctx.lineCap = cap; },
    nvgGlobalAlpha(ctx, alpha) { ctx.globalAlpha = clamp(alpha); },
    nvgTranslate(ctx, x, y) { resetGrid(ctx); ctx.translate(x, y); },
    nvgScale(ctx, x, y) { resetGrid(ctx); ctx.scale(x, y); },
    nvgRotate(ctx, angle) { resetGrid(ctx); ctx.rotate(angle); }
  };
}());


// 原版 Sound.lua 的采样率、音高与触发时序，按需合成为本地单声道 PCM。
const Sound = (function () {
  const twoPi = Math.PI * 2;
  // 时长、峰值、变体数量、采样率（游戏音效默认 32000 Hz）。
  const effects = {
    mc_plop:    [0.32, 0.50, 3],
    mc_coin:    [0.35, 0.45, 2],
    mc_meow:    [0.42, 0.42, 3],
    mc_shutter: [0.18, 0.55, 2],
    mc_unlock:  [0.75, 0.50, 2],
    mc_bottle:  [0.40, 0.48, 2],
    mc_buy:     [0.28, 0.45, 2],
    ui_click:   [0.09, 0.30, 1, 44100],
    ui_hover:   [0.06, 0.12, 1, 44100]
  };
  const buffers = new Map();
  const playing = new Set();
  let ctx;
  let paused = false;

  // 双二阶滤波器，水声的带通中心频率随时间下降。
  function filter(data, sampleRate, type, freq, q = 0.707, end = freq) {
    const step = Math.pow(end / freq, 1 / data.length);
    let u = 0, v = 0;
    let b0, b1, b2, a1, a2;
    for (let i = 0; i < data.length; i++) {
      if (!i || step !== 1) {
        const w = twoPi * freq / sampleRate;
        const cos = Math.cos(w);
        const alpha = Math.sin(w) / (2 * q);
        const norm = 1 / (1 + alpha);
        a1 = -2 * cos * norm;
        a2 = (1 - alpha) * norm;
        if (type === 'band') {
          b0 = alpha * norm;
          b1 = 0;
          b2 = -b0;
        } else {
          const sign = type === 'low' ? 1 : -1;
          b0 = (1 - sign * cos) * norm * 0.5;
          b1 = 2 * sign * b0;
          b2 = b0;
        }
        freq *= step;
      }
      const x = data[i];
      const y = b0 * x + u;
      u = b1 * x - a1 * y + v;
      v = b2 * x - a2 * y;
      data[i] = y;
    }
  }

  function normalize(data, peak) {
    let max = 0;
    for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
    if (max) for (let i = 0; i < data.length; i++) data[i] *= peak / max;
  }

  function build(name, variant, duration, peak, sampleRate = 32000) {
    const buffer = ctx.createBuffer(1, Math.round(duration * sampleRate), sampleRate);
    const pcm = buffer.getChannelData(0);

    // 噪声与相位使用独立的随机序列，不消耗钓鱼和猫咪行为的随机数。
    let seed = variant + 1;
    for (let i = 0; i < name.length; i++) seed = Math.imul(seed, 31) + name.charCodeAt(i);
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    function mix(start, length, amplitude, wave) {
      const at = Math.round(start * sampleRate);
      const count = Math.min(Math.round(length * sampleRate), pcm.length - at);
      for (let i = 0; i < count; i++) {
        const fade = Math.min(1, i / (sampleRate * 0.0004), (count - 1 - i) / (sampleRate * 0.001));
        pcm[at + i] += wave(i / sampleRate, i / count, i) * amplitude * fade;
      }
    }

    function ring(start, length, freq, decay, amplitude) {
      const phase = random() * twoPi;
      mix(start, length, amplitude, t => Math.sin(phase + twoPi * freq * t) * Math.exp(-t / decay));
    }

    function sweep(start, length, from, to, amplitude, power = 1) {
      const ratio = Math.pow(to / from, 1 / (sampleRate * length));
      let freq = from;
      let phase = 0;
      mix(start, length, amplitude, (t, progress) => {
        phase += twoPi * freq / sampleRate;
        freq *= ratio;
        return Math.sin(phase) * Math.sin(Math.PI * Math.pow(progress, power));
      });
    }

    function noise(length) {
      const result = new Float32Array(Math.round(length * sampleRate));
      for (let i = 0; i < result.length; i++) result[i] = random() * 2 - 1;
      return result;
    }

    function envelope(t, decay, attack) {
      return Math.exp(-t / decay) * (attack ? 1 - Math.exp(-t / attack) : 1);
    }

    function burst(start, length, decay, low, high, amplitude, attack) {
      const samples = noise(length);
      filter(samples, sampleRate, 'high', low);
      if (high) filter(samples, sampleRate, 'low', high);
      for (let i = 0; i < samples.length; i++) samples[i] *= envelope(i / sampleRate, decay, attack);
      normalize(samples, 1);
      mix(start, length, amplitude, (t, progress, i) => samples[i]);
    }

    if (name === 'mc_plop') {
      const f = [660, 740, 600][variant];
      const wash = noise(0.234);
      filter(wash, sampleRate, 'band', 1500, 0.8, 520);
      mix(0, 0.234, 0.81, (t, progress, i) => wash[i] * envelope(t, 0.068, 0.007));
      burst(0.01, 0.208, 0.056, 3000, 0, 0.225, 0.012);
      for (let i = 0; i < 4; i++) {
        const base = 500 + random() * 1200;
        sweep(0.03 + random() * 0.126, 0.008 + random() * 0.012, base,
          base * (1.3 + random() * 0.6), 0.09 + random() * 0.18);
      }
      sweep(0.08, 0.12, f, f * 1.5, 0.35);
    } else if (name === 'mc_coin') {
      const f = [1320, 1180][variant];
      ring(0, 0.28, f, 0.07, 1);
      ring(0, 0.28, f * 1.5, 0.06, 0.6);
      ring(0, 0.28, f * 2, 0.04, 0.4);
      ring(0.07, 0.22, f * 1.25, 0.05, 0.56);
    } else if (name === 'mc_meow') {
      const f = [560, 640, 500][variant];
      sweep(0, 0.2, f, f * 1.55, 0.8);
      sweep(0.17, 0.24, f * 1.5, f * 0.82, 0.9, 0.6);
      filter(pcm, sampleRate, 'low', 2200, 0.7);
    } else if (name === 'mc_shutter') {
      burst(0, 0.05, 0.012, 1800, 0, 1);
      burst(0.055, 0.07, 0.02, 900, 5000, 0.8);
      let phase = 0;
      mix(0.05, 0.06, 0.35, t => {
        phase += twoPi * (90 + 130 * Math.exp(-t / 0.02)) / sampleRate;
        return Math.sin(phase) * envelope(t, 0.02, 0.0006);
      });
    } else if (name === 'mc_unlock') {
      [660, 880, 1100, 1320].forEach((f, i) => {
        ring(i * 0.085, 0.3, f, 0.09, 0.7);
        ring(i * 0.085, 0.3, f * 2, 0.05, 0.245);
      });
    } else if (name === 'mc_bottle') {
      ring(0, 0.35, 1480, 0.09, 1);
      ring(0, 0.35, 2220, 0.07, 0.5);
      ring(0, 0.35, 2960, 0.04, 0.3);
      sweep(0, 0.09, 420, 780, 0.35);
    } else if (name === 'mc_buy') {
      ring(0, 0.2, 880, 0.05, 1);
      ring(0, 0.2, 1175, 0.04, 0.6);
      burst(0, 0.03, 0.008, 2500, 0, 0.4);
    } else if (name === 'ui_click') {
      ring(0, 0.08, 1820, 0.009, 1);
      ring(0, 0.08, 2730, 0.007, 0.6);
      ring(0, 0.08, 640, 0.012, 0.5);
      burst(0, 0.004, 0.001, 2500, 0, 0.5);
    } else {
      ring(0, 0.05, 3200, 0.008, 1);
      ring(0, 0.05, 4800, 0.005, 0.3);
    }

    normalize(pcm, peak);
    return buffer;
  }

  // WebView 可以禁用 Web Audio 或拒绝自动恢复，始终允许静音游戏。
  function setState(method) {
    if (!ctx || typeof ctx[method] !== 'function') return;
    try {
      const result = ctx[method]();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_) {}
  }

  function resume() {
    const suspended = paused || (ctx && ctx.state !== 'running');
    paused = false;
    if (suspended) setState('resume');
  }

  function Init() {
    if (!ctx || ctx.state === 'closed') {
      if (typeof window === 'undefined') return;
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      try {
        ctx = new Context();
      } catch (_) {
        return;
      }
    }
    resume();
  }

  function stop(voice) {
    playing.delete(voice);
    voice.node.onended = null;
    try { voice.node.stop(); } catch (_) {}
    voice.node.disconnect();
    voice.gain.disconnect();
  }

  function pause() {
    paused = true;
    playing.forEach(stop);
    setState('suspend');
  }

  function Play(name, volume = 0.7) {
    if (!ctx || paused || ctx.state === 'closed' || volume <= 0) return;
    if (!Object.prototype.hasOwnProperty.call(effects, name)) return;
    const [length, peak, variants, rate] = effects[name];
    const variant = Math.floor(Math.random() * variants);
    const key = name + variant;
    let voice;
    try {
      if (!buffers.has(key)) buffers.set(key, build(name, variant, length, peak, rate));
      if (playing.size >= 10) stop(playing.values().next().value);
      const node = ctx.createBufferSource();
      const gain = ctx.createGain();
      voice = { node, gain };
      node.buffer = buffers.get(key);
      gain.gain.value = Math.min(1, volume);
      node.connect(gain);
      gain.connect(ctx.destination);
      node.onended = () => {
        playing.delete(voice);
        node.disconnect();
        gain.disconnect();
      };
      playing.add(voice);
      node.start();
    } catch (_) {
      if (voice) stop(voice);
    }
  }

  return { Init, Play, pause, resume };
}());


function createGame(Graphics,Sound,Storage){
const modules={"game.Art":Graphics.Art,"game.Sound":Sound};
const {nvgRGBA,nvgBeginPath,nvgRoundedRect,nvgRect,nvgFillColor,nvgFill,nvgSave,nvgTranslate,nvgRotate,nvgRestore,nvgScale,nvgGlobalAlpha,nvgShapeAntiAlias,nvgStrokeColor,nvgStrokeWidth,nvgMoveTo,nvgLineTo,nvgStroke,nvgFillPaint,nvgLinearGradient,nvgEllipse,nvgClosePath,nvgLineCap,NVG_ROUND,nvgQuadTo,nvgCircle,nvgIntersectScissor}=Graphics;
const KEY_ESCAPE="Escape", KEY_SPACE=" ", KEY_RETURN="Enter";
modules['game.Data'] = (function () {
  // 游戏数据：鱼、杂物、漂流瓶、家具、零食、猫咪与拍照回忆
  let D = {};
  D.GAME_TITLE = '喵屋钓客';
  D.DESIGN_W = 390;
  D.DESIGN_H = 844;
  D.BUCKET_CAP = 12;
  D.TRIP_BOTTLE_LIMIT = 2;
  // 治愈系像素调色板
  D.C = {
    INK: { 1: 74, 2: 58, 3: 74, 4: 255 },
    INK_SOFT: { 1: 122, 2: 100, 3: 108, 4: 255 },
    CREAM: { 1: 255, 2: 246, 3: 224, 4: 255 },
    PAPER: { 1: 255, 2: 236, 3: 198, 4: 255 },
    WHITE: { 1: 255, 2: 252, 3: 244, 4: 255 },
    YELLOW: { 1: 255, 2: 202, 3: 86, 4: 255 },
    YELLOW_L: { 1: 255, 2: 228, 3: 148, 4: 255 },
    YELLOW_D: { 1: 226, 2: 158, 3: 52, 4: 255 },
    ORANGE: { 1: 242, 2: 156, 3: 88, 4: 255 },
    CORAL: { 1: 234, 2: 122, 3: 104, 4: 255 },
    CORAL_D: { 1: 190, 2: 86, 3: 82, 4: 255 },
    PINK: { 1: 248, 2: 178, 3: 172, 4: 255 },
    TEAL: { 1: 122, 2: 198, 3: 194, 4: 255 },
    TEAL_L: { 1: 176, 2: 226, 3: 220, 4: 255 },
    TEAL_D: { 1: 72, 2: 142, 3: 152, 4: 255 },
    SKY: { 1: 190, 2: 228, 3: 226, 4: 255 },
    SAGE: { 1: 156, 2: 196, 3: 140, 4: 255 },
    SAGE_D: { 1: 94, 2: 142, 3: 104, 4: 255 },
    WOOD: { 1: 196, 2: 146, 3: 102, 4: 255 },
    WOOD_D: { 1: 150, 2: 102, 3: 74, 4: 255 },
    WOOD_L: { 1: 228, 2: 190, 3: 142, 4: 255 },
    WALL: { 1: 255, 2: 236, 3: 206, 4: 255 },
    WALL_D: { 1: 242, 2: 214, 3: 178, 4: 255 },
    FLOOR: { 1: 232, 2: 186, 3: 132, 4: 255 },
    FLOOR_D: { 1: 208, 2: 160, 3: 108, 4: 255 },
    SHADOW: { 1: 60, 2: 44, 3: 62, 4: 255 },
    DIM: { 1: 44, 2: 34, 3: 52, 4: 255 },
    MUTED: { 1: 168, 2: 150, 3: 150, 4: 255 },
    LOCKED: { 1: 108, 2: 96, 3: 108, 4: 255 }
  };
  // 可钓物品 -------------------------------------------------------------
  D.CATCH = {
    fish_zhi: {
      id: 'fish_zhi',
      name: '鲫鱼',
      kind: 'fish',
      img: 'Images/items/fish_zhi.png',
      price: 6,
      keep: true,
      weight: 30,
      desc: '雾湖里最常见的小家伙。'
    },
    fish_li: {
      id: 'fish_li',
      name: '鲤鱼',
      kind: 'fish',
      img: 'Images/items/fish_li.png',
      price: 10,
      keep: true,
      weight: 16,
      desc: '鳞片闪着暖洋洋的光。'
    },
    fish_lu: {
      id: 'fish_lu',
      name: '鲈鱼',
      kind: 'fish',
      img: 'Images/items/fish_lu.png',
      price: 16,
      keep: true,
      weight: 8,
      desc: '滑溜溜的，很机灵。'
    },
    fish_hetun: {
      id: 'fish_hetun',
      name: '河豚',
      kind: 'fish',
      img: 'Images/items/fish_hetun.png',
      price: 24,
      keep: false,
      weight: 5,
      desc: '气鼓鼓！不能喂猫，只能卖钱。'
    },
    fish_jinli: {
      id: 'fish_jinli',
      name: '锦鲤',
      kind: 'fish',
      img: 'Images/items/fish_jinli.png',
      price: 40,
      keep: true,
      weight: 2,
      desc: '钓到它，今天会有好运气。'
    },
    trash_boot: {
      id: 'trash_boot',
      name: '旧靴子',
      kind: 'trash',
      img: 'Images/items/trash_boot.png',
      price: 2,
      weight: 7
    },
    trash_can: {
      id: 'trash_can',
      name: '易拉罐',
      kind: 'trash',
      img: 'Images/items/trash_can.png',
      price: 2,
      weight: 8
    },
    trash_bag: {
      id: 'trash_bag',
      name: '塑料袋',
      kind: 'trash',
      img: 'Images/items/trash_bag.png',
      price: 1,
      weight: 7
    },
    trash_bottle: {
      id: 'trash_bottle',
      name: '空玻璃瓶',
      kind: 'trash',
      img: 'Images/items/trash_bottle.png',
      price: 2,
      weight: 5
    },
    msg_bottle: {
      id: 'msg_bottle',
      name: '漂流瓶',
      kind: 'note',
      img: 'Images/items/msg_bottle.png',
      price: 0,
      weight: 12,
      desc: '读完后要放回湖里哦。'
    }
  };
  D.CATCH_ORDER = {
    1: 'fish_zhi',
    2: 'fish_li',
    3: 'fish_lu',
    4: 'fish_hetun',
    5: 'fish_jinli',
    6: 'trash_boot',
    7: 'trash_can',
    8: 'trash_bag',
    9: 'trash_bottle',
    10: 'msg_bottle'
  };
  D.BOTTLE_NOTES = {
    1: '“雨停的时候，湖面像一面镜子。”\n—— 一个路过的旅人',
    2: '“今天也辛苦啦，记得好好吃饭。”',
    3: '“我家的猫，最喜欢晒下午三点的太阳。”',
    4: '“如果生活有点苦，就去钓一条鱼吧。”',
    5: '“把心事折成小船放进湖里，\n它会漂到该去的地方。”',
    6: '“猫猫说：罐头的盖子，\n是世界上最动听的声音。”',
    7: '“雾湖的黄昏，是橘子汽水的颜色。”',
    8: '“慢慢来，湖边的风会等你的。”',
    9: '“今天只做成了一件事也没关系。\n我家的猫花了整整一个下午，\n才决定睡在哪儿。”',
    10: '“希望你今天遇到的所有红灯，\n都是在给后面的好运争取时间。”',
    11: '“如果今天没有人夸你，\n那就由我来吧。\n能在这么大的湖里捡到我的瓶子，\n你可真厉害！”',
    12: '“人偶尔也可以像猫一样，\n晒晒太阳，伸个懒腰，\n心安理得地浪费一个下午。”',
    13: '“我好像喜欢上了一个人。\n今天特意绕了很远的路，\n假装和他偶遇。\n可惜他今天没出门。”',
    14: '“今天开会的时候，\n我在心里举了七次手。\n散会的时候，\n两只手还揣在兜里。”',
    15: '“小时候以为长大了就有钱了。\n现在长大了，\n我开始怀疑自己是不是还没长大。”',
    16: '“我和最好的朋友吵架了。\n刚刚看到一个特别好笑的视频，\n习惯性地点开了她的头像。\n唉。”',
    17: '“离开家已经两年了。\n每次妈妈问我过得好不好，\n我都说挺好的。\n其实今天特别想吃她做的面。”',
    18: '“捡到瓶子的你，\n今天是特意来钓鱼的，\n还是想找个安静的地方待一会儿？”',
    19: '“你家附近有没有一家小店，\n你一推门，\n老板就知道你要吃什么？”',
    20: '“如果鱼也会钓人，\n它得在鱼钩上挂点什么，\n你才愿意上钩？”',
    21: '“如果猫咪也会给人类取名字，\n你觉得你的猫会叫你什么？\n我的那只大概叫我‘开罐的’。”',
    22: '“假如明天多出来一个小时，\n但只能用来做没用的事，\n你打算怎么浪费它？”'
  };
  // 家具 / 零食 ----------------------------------------------------------
  D.ROOM_FLOOR_Y = 440;
  D.ROOM_NAV_Y = 768;
  D.WINDOW = { x: 214, y: 120, w: 124, h: 130 };
  let window = D.WINDOW;
  let windAnchor = { x: window.x + window.w / 2, y: window.y - 12 };
  // 拖动预览、落位和读取旧存档共用同一范围。风铃以挂绳顶端为锚点。
  D.ClampFurniturePosition = function (item, x, y) {
    if (item.id === 'decor_wind') {
      return multi(Math.max(window.x + 22, Math.min(window.x + window.w - 22, x)), windAnchor.y);
    }
    let [w, h] = values(D.FurnitureSize(item));
    if (present(item.wall)) {
      // 挂件以底边中心定位。保留顶栏、护墙板和整扇窗帘的空间。
      let edge = 12 + w / 2;
      x = Math.max(edge, Math.min(D.DESIGN_W - edge, x));
      y = Math.max(70 + h, Math.min(D.ROOM_FLOOR_Y - 56, y));
      let [left, below] = [window.x - 30 - w / 2, window.y + window.h + 20 + h];
      if (x > left && y < below) {
        if (x - left < below - y) {
          x = left;
        } else {
          y = below;
        }
      }
      return multi(x, y);
    }
    let margin = Math.max(24, Math.ceil(w / 2));
    let back =
      D.ROOM_FLOOR_Y +
      fallback(
        when(item.id === 'decor_rug', () => Math.ceil(h)),
        () => 20
      );
    return multi(
      Math.max(margin, Math.min(D.DESIGN_W - margin, x)),
      Math.max(back, Math.min(D.ROOM_NAV_Y - 20, y))
    );
  };
  D.ITEMS = {
    bed_peach: {
      id: 'bed_peach',
      name: '蜜桃软垫',
      tab: 'bed',
      slot: 'bed',
      price: 60,
      tags: { 1: 'bed', 2: 'peach' },
      desc: '蓬松的桃粉垫，墨墨的最爱。'
    },
    bed_cloud: {
      id: 'bed_cloud',
      name: '云朵软垫',
      tab: 'bed',
      slot: 'bed',
      price: 60,
      tags: { 1: 'bed', 2: 'cloud' },
      desc: '枕着云朵，做个甜甜的梦。'
    },
    tower_cat: {
      id: 'tower_cat',
      name: '草莓猫爬架',
      tab: 'tower',
      slot: 'tower',
      price: 180,
      tags: { 1: 'tower', 2: 'high' },
      perchHeight: 88,
      desc: '猫耳跳台下，藏着草莓小窝。'
    },
    tower_moon: {
      id: 'tower_moon',
      name: '月牙猫爬架',
      tab: 'tower',
      slot: 'tower',
      price: 180,
      tags: { 1: 'tower', 2: 'high' },
      perchHeight: 72,
      desc: '爬上月牙，伸爪够星星。'
    },
    toy_yarn: {
      id: 'toy_yarn',
      name: '毛线球',
      tab: 'toy',
      slot: 'toy',
      price: 30,
      tags: { 1: 'toy' },
      img: 'Images/furniture/toy_yarn.png',
      desc: '滚来滚去的粉色毛线球。'
    },
    toy_nip: {
      id: 'toy_nip',
      name: '猫薄荷球',
      tab: 'toy',
      slot: 'toy',
      price: 55,
      tags: { 1: 'toy' },
      img: 'Images/furniture/toy_nip.png',
      desc: '猫薄荷的味道让猫猫上头。'
    },
    bowl_clay: {
      id: 'bowl_clay',
      name: '陶土食盆',
      tab: 'bowl',
      slot: 'bowl',
      price: 15,
      tags: { 1: 'bowl' },
      cap: 3,
      img: 'Images/furniture/food_clay.png',
      desc: '朴素又结实的陶土盆。'
    },
    bowl_plate: {
      id: 'bowl_plate',
      name: '陶瓷餐盘',
      tab: 'bowl',
      slot: 'bowl',
      price: 45,
      tags: { 1: 'bowl' },
      cap: 4,
      img: 'Images/furniture/food_plate.png',
      desc: '干干净净的陶瓷盘。'
    },
    bowl_dish: {
      id: 'bowl_dish',
      name: '小鱼干盘',
      tab: 'bowl',
      slot: 'bowl',
      price: 90,
      tags: { 1: 'bowl' },
      cap: 5,
      img: 'Images/furniture/food_dish.png',
      desc: '装得满满当当的大盘子。'
    },
    decor_plant: {
      id: 'decor_plant',
      name: '绿植盆栽',
      tab: 'decor',
      slot: 'decor_plant',
      price: 40,
      tags: { 1: 'nature' },
      anchor: { x: 54, y: 696 },
      img: 'Images/furniture/decor_plant.png',
      desc: '一盆绿油油的植物，闻起来像春天。'
    },
    decor_wind: {
      id: 'decor_wind',
      name: '风铃',
      tab: 'decor',
      slot: 'decor_wind',
      price: 50,
      tags: { 1: 'nature' },
      anchor: windAnchor,
      img: 'Images/furniture/decor_wind.png',
      desc: '仅限窗户上沿，可左右拖动。'
    },
    decor_lamp: {
      id: 'decor_lamp',
      name: '猫咪摆钟',
      tab: 'decor',
      slot: 'decor_lamp',
      price: 55,
      tags: { 1: 'clock' },
      wall: true,
      anchor: { x: 96, y: 232 },
      desc: '挂在墙上，小金鱼摇呀摇。'
    },
    decor_rug: {
      id: 'decor_rug',
      name: '小地毯',
      tab: 'decor',
      slot: 'decor_rug',
      price: 65,
      tags: { 1: 'cozy' },
      anchor: { x: 214, y: 706 },
      img: 'Images/furniture/decor_rug.png',
      desc: '踩上去暖乎乎的。'
    },
    decor_tank: {
      id: 'decor_tank',
      name: '小鱼缸',
      tab: 'decor',
      slot: 'decor_tank',
      price: 110,
      tags: { 1: 'fish', 2: 'cozy' },
      anchor: { x: 308, y: 648 },
      img: 'Images/furniture/decor_tank.png',
      desc: '猫咪专属的小电视。'
    },
    decor_music: {
      id: 'decor_music',
      name: '唱片机',
      tab: 'decor',
      slot: 'decor_music',
      price: 95,
      tags: { 1: 'music', 2: 'cozy' },
      anchor: { x: 282, y: 690 },
      img: 'Images/furniture/decor_music.png',
      desc: '老唱片机，放着温柔的曲子。'
    },
    snack_can: {
      id: 'snack_can',
      name: '鲔鱼罐头',
      tab: 'snack',
      slot: 'snack',
      price: 12,
      gain: 2,
      tags: {},
      img: 'Images/furniture/snack_can.png',
      desc: '香喷喷的，食盆 +2 份。'
    },
    snack_dry: {
      id: 'snack_dry',
      name: '小鱼干',
      tab: 'snack',
      slot: 'snack',
      price: 18,
      gain: 3,
      tags: {},
      img: 'Images/items/fishdry.png',
      desc: '脆脆的小鱼干，食盆 +3 份。'
    }
  };
  D.SHOP_TABS = {
    1: { id: 'bed', label: '猫窝' },
    2: { id: 'tower', label: '爬架' },
    3: { id: 'toy', label: '玩具' },
    4: { id: 'bowl', label: '食盆' },
    5: { id: 'decor', label: '装饰' },
    6: { id: 'snack', label: '零食' }
  };
  D.TAB_ITEMS = {
    bed: { 1: 'bed_peach', 2: 'bed_cloud' },
    tower: { 1: 'tower_cat', 2: 'tower_moon' },
    toy: { 1: 'toy_yarn', 2: 'toy_nip' },
    bowl: { 1: 'bowl_clay', 2: 'bowl_plate', 3: 'bowl_dish' },
    decor: {
      1: 'decor_plant',
      2: 'decor_wind',
      3: 'decor_lamp',
      4: 'decor_rug',
      5: 'decor_tank',
      6: 'decor_music'
    },
    snack: { 1: 'snack_can', 2: 'snack_dry' }
  };
  // 猫咪与拍照回忆 --------------------------------------------------------
  // 到访只检查猫的 need。回忆单独指定所需的一件家具、家具类别或固定地点。
  // 没有 rule 的是自然动作。使用原有的 cat.id + key 作为相册存档键。
  let rules = {
    bed: { slot: 'bed', hint: '摆放任意一款猫窝' },
    tower: { slot: 'tower', hint: '摆放任意一款猫爬架' },
    toy: { slot: 'toy', hint: '摆放毛线球或猫薄荷球' },
    yarn: { item: 'toy_yarn', hint: '摆放毛线球', action: '扑毛线' },
    plant: { item: 'decor_plant', hint: '摆放绿植盆栽', action: '闻绿植' },
    wind: { item: 'decor_wind', hint: '在窗户上沿挂上风铃', action: '在窗下听风铃' },
    window: {
      spot: { x: window.x + window.w / 2, y: D.ROOM_FLOOR_Y + 46 },
      hint: '窗户就在猫屋右侧',
      action: '在窗边发呆'
    },
    tank: { item: 'decor_tank', hint: '摆放小鱼缸' },
    music: { item: 'decor_music', hint: '摆放唱片机', action: '听唱片' },
    rug: { item: 'decor_rug', hint: '铺上小地毯', action: '坐在地毯上' },
    meal: { slot: 'bowl', food: 'any', hint: '在食盆里放鱼或零食' },
    fish: { slot: 'bowl', food: 'fish', hint: '在食盆里放入钓来的鱼' },
    snack: { slot: 'bowl', food: 'snack', hint: '从储物柜选购零食放入食盆', action: '吃零食' }
  };
  D.CATS = {
    1: {
      id: 'daju',
      name: '大橘',
      title: '贪吃的大橘猫',
      portrait: 'Images/cats/daju_head.png',
      needText: '给食盆加鱼或零食',
      need: function (tags, food) {
        return when(tags.bowl, () => food > 0);
      },
      intro: '圆滚滚的大橘循着饭香来啦！',
      moments: {
        1: { key: 'eat', title: '大口干饭', rule: rules.meal, caption: '干饭不积极，思想有问题！' },
        2: {
          key: 'fish_eat',
          title: '吃到最爱的鱼',
          rule: rules.fish,
          caption: '食盆里有鱼的时候，猫猫吃得格外开心。'
        },
        3: { key: 'sleep', title: '呼噜大睡', rule: rules.bed, caption: '吃饱就睡，橘势大好。' },
        4: { key: 'sit', title: '揣手手', caption: '两只小手藏起来，像一块烤面包。' },
        5: { key: 'groom', title: '舔爪洗香香', caption: '饭后必须认真洗脸。' }
      }
    },
    2: {
      id: 'momo',
      name: '墨墨',
      title: '夜行小黑猫',
      portrait: 'Images/cats/momo_head.png',
      needText: '摆放蜜桃软垫',
      need: function (tags) {
        return tags.peach;
      },
      intro: '黑漆漆的墨墨悄悄溜进来了。',
      moments: {
        1: { key: 'climb', title: '登高望远', rule: rules.tower, caption: '站得高，才看得清整个家。' },
        2: { key: 'sit', title: '暗中观察', caption: '黑夜里，只有一双金色眼睛。' },
        3: { key: 'sleep', title: '团成黑煤球', rule: rules.bed, caption: '抱着尾巴睡得真香。' },
        4: { key: 'play', title: '深夜跑酷', rule: rules.toy, caption: '凌晨三点的神秘运动会。' }
      }
    },
    3: {
      id: 'huahua',
      name: '花花',
      title: '爱干净的三花',
      portrait: 'Images/cats/huahua_head.png',
      needText: '给猫屋添一件玩具',
      need: function (tags) {
        return tags.toy;
      },
      intro: '三花小姑娘花花来串门了！',
      moments: {
        1: { key: 'play', title: '扑毛线', rule: rules.yarn, caption: '一爪按住，谁也别想抢！' },
        2: { key: 'groom', title: '优雅梳妆', caption: '三花小姑娘最注重仪容。' },
        3: { key: 'eat', title: '斯文干饭', rule: rules.meal, caption: '小口小口，保持优雅。' },
        4: { key: 'fish_eat', title: '小口吃鱼', rule: rules.fish, caption: '这条鱼好新鲜，慢慢享用。' },
        5: { key: 'sniff', title: '闻香香', rule: rules.plant, caption: '这盆草闻起来像春天。' }
      }
    },
    4: {
      id: 'xuetuan',
      name: '雪团',
      title: '软绵绵的白猫',
      portrait: 'Images/cats/xuetuan_head.png',
      needText: '摆放云朵软垫或挂上猫咪摆钟',
      need: function (tags) {
        return fallback(tags.cloud, () => tags.clock);
      },
      intro: '雪团踩着云朵一样的步子来了。',
      moments: {
        1: { key: 'sleep', title: '睡成棉花糖', rule: rules.bed, caption: '白白的，软软的，像一朵云。' },
        2: { key: 'sit', title: '窗边发呆', rule: rules.window, caption: '在看天上的云飘过去。' },
        3: { key: 'groom', title: '舔成蓬蓬球', caption: '雪白就是每天舔出来的。' },
        4: { key: 'lookfish', title: '看鱼发呆', rule: rules.tank, caption: '小鱼游了一圈又一圈。' }
      }
    },
    5: {
      id: 'daimao',
      name: '玳瑁',
      title: '午后打盹的玳瑁',
      portrait: 'Images/cats/daimao_head.png',
      needText: '摆放绿植盆栽或风铃',
      need: function (tags) {
        return tags.nature;
      },
      intro: '玳瑁慢悠悠地踱进了猫屋。',
      moments: {
        1: { key: 'sniff', title: '花盆里的秘密', rule: rules.plant, caption: '和绿植说悄悄话。' },
        2: { key: 'sit', title: '听风铃', rule: rules.wind, caption: '风一吹，它就竖起耳朵。' },
        3: { key: 'sleep', title: '午后打盹', rule: rules.bed, caption: '太阳晒得暖暖的。' },
        4: { key: 'walk', title: '巡视领地', caption: '优雅地走一圈，检查每个角落。' }
      }
    },
    6: {
      id: 'nuomi',
      name: '糯米',
      title: '黏人的小糯米',
      portrait: 'Images/cats/nuomi_head.png',
      needText: '摆放小地毯、唱片机或小鱼缸',
      need: function (tags) {
        return tags.cozy;
      },
      intro: '糯米闻着舒服的味道找来了。',
      moments: {
        1: { key: 'music', title: '听唱片', rule: rules.music, caption: '眯着眼听音乐的老灵魂。' },
        2: { key: 'sit', title: '小面包', rule: rules.rug, caption: '在地毯上烤成了一块小面包。' },
        3: { key: 'eat', title: '偷吃小零食', rule: rules.snack, caption: '嘴角还沾着一点小鱼干。' },
        4: { key: 'fish_eat', title: '埋头吃鱼', rule: rules.fish, caption: '这块鱼肉吃得一干二净。' },
        5: { key: 'walk', title: '慢悠悠散步', caption: '一步一步，不着急。' }
      }
    }
  };
  D.CAT_BY_ID = {};
  for (let ignored1 = 1, items1 = D.CATS; items1[ignored1] !== undefined; ignored1++) {
    let cat = items1[ignored1];
    D.CAT_BY_ID[cat.id] = cat;
  }
  D.TotalMoments = function () {
    let n = 0;
    for (let ignored2 = 1, items2 = D.CATS; items2[ignored2] !== undefined; ignored2++) {
      let cat = items2[ignored2];
      n = n + sizeOf(cat.moments);
    }
    return n;
  };
  D.FindMoment = function (catId, key) {
    let cat = D.CAT_BY_ID[catId];
    if (!present(cat)) {
      return undefined;
    }
    for (let i = 1, items3 = cat.moments; items3[i] !== undefined; i++) {
      let m = items3[i];
      if (m.key === key) {
        return multi(m, i);
      }
    }
    return undefined;
  };
  // 猫咪行为显示名（用于场景提示）
  D.BEHAVIOR_NAME = {
    sleep: '睡觉',
    eat: '干饭',
    fish_eat: '吃鱼',
    play: '玩耍',
    groom: '舔毛',
    climb: '爬高高',
    sit: '发呆',
    lookfish: '看鱼',
    music: '听音乐',
    sniff: '闻香香',
    walk: '散步'
  };
  D.MomentAction = function (moment) {
    return fallback(
      when(moment.rule, () => moment.rule.action),
      () => D.BEHAVIOR_NAME[moment.key]
    );
  };
  D.MOMENT_SPRITE = {
    eat: 'eat',
    fish_eat: 'eat',
    climb: 'play',
    lookfish: 'sit',
    music: 'sleep',
    sniff: 'walk'
  };
  // 各家具的原图尺寸和像素缩放，自动摆放、命中测试、绘制共用。
  let FURNITURE_SCALE = {
    bed_peach: { 1: 84, 2: 40, 3: 3.5 },
    bed_cloud: { 1: 84, 2: 48, 3: 3.5 },
    tower_cat: { 1: 80, 2: 104, 3: 3.5 },
    tower_moon: { 1: 76, 2: 100, 3: 3.5 },
    toy_yarn: { 1: 60, 2: 60, 3: 1.7 },
    toy_nip: { 1: 68, 2: 60, 3: 1.65 },
    bowl_clay: { 1: 100, 2: 60, 3: 1.75 },
    bowl_plate: { 1: 100, 2: 52, 3: 1.75 },
    bowl_dish: { 1: 100, 2: 60, 3: 1.7 },
    decor_plant: { 1: 112, 2: 144, 3: 1.3 },
    decor_wind: { 1: 72, 2: 128, 3: 1.25 },
    decor_lamp: { 1: 76, 2: 112, 3: 3.5 },
    decor_rug: { 1: 232, 2: 80, 3: 1.45 },
    decor_tank: { 1: 144, 2: 124, 3: 1.3 },
    decor_music: { 1: 120, 2: 108, 3: 1.35 }
  };
  let FURNITURE_GLOBAL_SCALE = 1 / 3.5;
  D.FurnitureSize = function (item) {
    let dims = FURNITURE_SCALE[item.id];
    if (!present(dims)) {
      return multi(32, 32);
    }
    let scale = dims[3] * FURNITURE_GLOBAL_SCALE;
    return multi(dims[1] * scale, dims[2] * scale);
  };
  return D;
})();

modules['game.Game'] = (function () {
  // 游戏全局状态与数值逻辑（不依赖 UI；由 UIRoot 驱动、Scene 读取）
  let D = modules['game.Data'];
  let Game = {};
  let SAVE_VERSION = 4;
  Game.state = undefined;
  Game.events_ = {};
  // 事件：OnCatchAdded / OnMessage / OnCatchChanged / OnCatArrived / OnMomentUnlocked / OnPhaseChanged / OnShopChanged...
  Game.On = function (name, fn) {
    Game.events_[name] = fallback(Game.events_[name], () => ({}));
    append(Game.events_[name], fn);
  };
  Game.Emit = function (name, ...args) {
    let list = Game.events_[name];
    if (!present(list)) {
      return;
    }
    for (let ignored1 = 1, items1 = list; items1[ignored1] !== undefined; ignored1++) {
      let fn = items1[ignored1];
      fn(...args);
    }
  };
  function NewState() {
    return {
      version: SAVE_VERSION,
      coins: 0,
      bucket: 0,
      bucketItems: {},
      fish: {},
      notes: 0,
      tripNotes: 0,
      owned: { bed_peach: 1, bowl_clay: 1 },
      placed: { bed: 'bed_peach', bowl: 'bowl_clay' },
      placedPos: {},
      food: 0,
      bowls: {},
      spareSnacks: 0,
      cats: {},
      firstArrival: {},
      moments: {},
      momentOrder: {},
      seenDishes: {},
      autoFish: true,
      trashSold: 0,
      caught: {},
      lastSell: undefined,
      tutorialDone: false,
      placeCounter: 0
    };
  }
  Game.Reset = function () {
    Game.state = NewState();
    Game.Emit('OnChanged');
  };
  function CountFood(foods) {
    let n = 0;
    for (let [ignored2, count] of pairs(foods)) {
      n = n + count;
    }
    return n;
  }
  // 没有空位时暂存收起的零食，避免丢失，也不把零食算成可出售的鱼。
  function DistributeSnacks(amount) {
    let st = Game.state;
    let left = st.spareSnacks + amount;
    if (left > 0) {
      for (let ignored3 = 1, items2 = Game.Bowls(); items2[ignored3] !== undefined; ignored3++) {
        let entry = items2[ignored3];
        let slot = entry.slot;
        let bowl = fallback(st.bowls[slot], () => ({}));
        let n = Math.min(left, entry.item.cap - CountFood(bowl));
        if (n > 0) {
          bowl.fish_snack = fallback(bowl.fish_snack, () => 0) + n;
          st.bowls[slot] = bowl;
          left = left - n;
        }
        if (left === 0) {
          break;
        }
      }
    }
    st.spareSnacks = left;
    st.food = Game.BowlFishCount();
  }
  function RestoreBowls(data) {
    let st = Game.state;
    let bowls = data.bowls;
    if (valueType(bowls) !== 'table') {
      // v1 把所有鱼记在同一个食盆里，更早的存档只有一个份数。
      let contents = fallback(
        when(valueType(data.bowlFish) === 'table', () => data.bowlFish),
        () => ({})
      );
      if (!present(firstKey(contents))) {
        contents = { fish_snack: data.food };
      }
      bowls = { bowl: contents };
    }
    st.spareSnacks = Math.max(0, Math.floor(fallback(toNumber(data.spareSnacks), () => 0)));
    for (let [slot, foods] of pairs(bowls)) {
      if (valueType(foods) === 'table') {
        let [space, bowl] = [Game.FoodCap(slot), {}];
        for (let ignored4 = 1, items3 = D.CATCH_ORDER; items3[ignored4] !== undefined; ignored4++) {
          let id = items3[ignored4];
          if (present(D.CATCH[id].keep)) {
            let n = Math.max(0, Math.floor(fallback(toNumber(foods[id]), () => 0)));
            if (n > space) {
              st.fish[id] = fallback(st.fish[id], () => 0) + n - space;
            }
            if (n > 0 && space > 0) {
              bowl[id] = Math.min(space, n);
              space = space - bowl[id];
            }
          }
        }
        let snacks = Math.max(0, Math.floor(fallback(toNumber(foods.fish_snack), () => 0)));
        if (snacks > space) {
          st.spareSnacks = st.spareSnacks + snacks - space;
        }
        if (snacks > 0 && space > 0) {
          bowl.fish_snack = Math.min(snacks, space);
        }
        if (present(firstKey(bowl))) {
          st.bowls[slot] = bowl;
        }
      }
    }
    DistributeSnacks(0);
  }
  // 先按旧款分别计算库存，再合并到新款。原来的槽号和坐标不变。
  let replacement = { bed_box: 'bed_peach', bed_house: 'bed_cloud' };
  function RestoreFurniture(st, data) {
    let counts = {};
    if (valueType(data.placed) === 'table') {
      if (fallback(toNumber(data.version), () => 1) >= 2) {
        st.placed = {};
      }
      for (let [slot, oldId] of pairs(data.placed)) {
        let id = fallback(replacement[oldId], () => oldId);
        let item = D.ITEMS[id];
        if (valueType(slot) === 'string' && present(item) && item.tab !== 'snack') {
          st.placed[slot] = id;
          counts[oldId] = fallback(counts[oldId], () => 0) + 1;
          st.placeCounter = Math.max(
            st.placeCounter,
            fallback(toNumber(placementNumber(slot)), () => 0)
          );
        } else {
          st.placed[slot] = undefined;
        }
      }
    }
    // 早期存档只记录是否解锁，至少保留一件或已摆出的全部件数。
    if (valueType(data.owned) === 'table') {
      for (let [id, value] of pairs(data.owned)) {
        let count = value === true ? 1 : Math.floor(fallback(toNumber(value), () => 0));
        counts[id] = Math.max(
          fallback(counts[id], () => 0),
          count
        );
      }
    }
    let owned = {};
    for (let [oldId, count] of pairs(counts)) {
      let id = fallback(replacement[oldId], () => oldId);
      let item = D.ITEMS[id];
      if (count > 0 && present(item) && item.tab !== 'snack') {
        owned[id] = fallback(owned[id], () => 0) + count;
      }
    }
    for (let [id, count] of pairs(owned)) {
      st.owned[id] = count;
    }
  }
  function SellTrash(st, def, count) {
    let gain = def.price * count;
    st.coins = st.coins + gain;
    st.trashSold = st.trashSold + count;
    return gain;
  }
  // 旧版本的鱼篓可能还有未结算的杂物。付款并移出鱼篓，避免回家时重复出售。
  function SellLegacyTrash(st) {
    let sold = 0;
    for (let [id, count] of pairs(st.bucketItems)) {
      let def = D.CATCH[id];
      if (present(def) && def.kind === 'trash' && count > 0) {
        SellTrash(st, def, count);
        sold = sold + count;
        st.bucketItems[id] = undefined;
      }
    }
    st.bucket = Math.max(0, st.bucket - sold);
    return sold > 0;
  }
  let FreePosition;
  Game.Load = function () {
    let data = Storage.read();
    if (present(data)) {
      let st = NewState();
      st.coins = fallback(toNumber(data.coins), () => 0);
      st.bucket = Math.floor(fallback(toNumber(data.bucket), () => 0));
      if (valueType(data.bucketItems) === 'table') {
        for (let [k, v] of pairs(data.bucketItems)) {
          st.bucketItems[k] = Math.floor(fallback(toNumber(v), () => 0));
        }
      }
      st.notes = Math.floor(fallback(toNumber(data.notes), () => 0));
      st.tripNotes = Math.max(
        0,
        Math.min(D.TRIP_BOTTLE_LIMIT, Math.floor(fallback(toNumber(data.tripNotes), () => 0)))
      );
      st.trashSold = Math.floor(fallback(toNumber(data.trashSold), () => 0));
      st.autoFish = data.autoFish !== false;
      st.tutorialDone = data.tutorialDone === true;
      st.placeCounter = Math.floor(fallback(toNumber(data.placeCounter), () => 0));
      if (valueType(data.fish) === 'table') {
        for (let [k, v] of pairs(data.fish)) {
          st.fish[k] = Math.floor(fallback(toNumber(v), () => 0));
        }
      }
      if (valueType(data.caught) === 'table') {
        for (let [k, v] of pairs(data.caught)) {
          st.caught[k] = Math.floor(fallback(toNumber(v), () => 0));
        }
      }
      RestoreFurniture(st, data);
      if (valueType(data.placedPos) === 'table') {
        for (let [k, v] of pairs(data.placedPos)) {
          let item = D.ITEMS[st.placed[k]];
          let x = when(valueType(v) === 'table', () => toNumber(v.x));
          let y = when(valueType(v) === 'table', () => toNumber(v.y));
          if (present(item) && present(x) && present(y) && !(present(item.wall) && y >= D.ROOM_FLOOR_Y)) {
            [x, y] = values(D.ClampFurniturePosition(item, x, y));
            st.placedPos[k] = { x: x, y: y };
          }
        }
      }
      if (valueType(data.cats) === 'table') {
        for (let [k, v] of pairs(data.cats)) {
          if (present(v)) {
            st.cats[k] = true;
          }
        }
      }
      if (valueType(data.firstArrival) === 'table') {
        for (let ignored5 = 1, items4 = data.firstArrival; items4[ignored5] !== undefined; ignored5++) {
          let id = items4[ignored5];
          append(st.firstArrival, id);
        }
      }
      if (valueType(data.moments) === 'table') {
        for (let [k, v] of pairs(data.moments)) {
          if (valueType(v) === 'table') {
            st.moments[k] = { time: fallback(v.time, () => ''), order: fallback(v.order, () => 0) };
          }
        }
      }
      if (valueType(data.momentOrder) === 'table') {
        for (let ignored6 = 1, items5 = data.momentOrder; items5[ignored6] !== undefined; ignored6++) {
          let k = items5[ignored6];
          append(st.momentOrder, k);
        }
      }
      Game.state = st;
      // 旧夜灯曾摆在地上。按原槽位顺序逐件找空墙，保留已手动调整的挂件位置。
      for (let ignored7 = 1, items6 = Game.PlacedList('decor'); items6[ignored7] !== undefined; ignored7++) {
        let entry = items6[ignored7];
        if (present(entry.item.wall) && !present(st.placedPos[entry.slot])) {
          let [x, y] = values(FreePosition(entry.item));
          st.placedPos[entry.slot] = { x: x, y: y };
        }
      }
      RestoreBowls(data);
      if (present(SellLegacyTrash(st))) {
        Game.Save();
      }
    } else {
      Game.state = NewState();
    }
    Game.Emit('OnChanged');
  };
  Game.Save = function () {
    let st = Game.state;
    if (!present(st)) {
      return;
    }
    let payload = {
      version: SAVE_VERSION,
      coins: st.coins,
      bucket: st.bucket,
      bucketItems: st.bucketItems,
      fish: st.fish,
      notes: st.notes,
      tripNotes: st.tripNotes,
      owned: st.owned,
      placed: st.placed,
      placedPos: st.placedPos,
      food: st.food,
      bowls: st.bowls,
      spareSnacks: st.spareSnacks,
      cats: st.cats,
      firstArrival: st.firstArrival,
      moments: st.moments,
      momentOrder: st.momentOrder,
      autoFish: st.autoFish,
      trashSold: st.trashSold,
      caught: st.caught,
      tutorialDone: st.tutorialDone,
      placeCounter: st.placeCounter
    };
    Storage.save(payload);
  };
  // 查询 ------------------------------------------------------------------
  Game.OwnedCount = function (id) {
    return fallback(Game.state.owned[id], () => 0);
  };
  Game.PlacedCount = function (id) {
    let count = 0;
    for (let [ignored8, placedId] of pairs(Game.state.placed)) {
      if (placedId === id) {
        count = count + 1;
      }
    }
    return count;
  };
  Game.HasItem = function (id) {
    return Game.OwnedCount(id) > 0;
  };
  Game.InStorage = function (id) {
    return Game.OwnedCount(id) > Game.PlacedCount(id);
  };
  Game.PlacedId = function (slot) {
    return Game.state.placed[slot];
  };
  Game.PlacedItem = function (slot) {
    return D.ITEMS[Game.PlacedId(slot)];
  };
  // 旧存档没有手动拖动过的家具沿用原坐标。
  let DEFAULT_POS = {
    bed: { x: 102, y: 692 },
    bowl: { x: 205, y: 700 },
    toy: { x: 266, y: 688 },
    tower: { x: 332, y: 692 }
  };
  Game.GetPlacedPosition = function (slot) {
    let item = Game.PlacedItem(slot);
    if (!present(item)) {
      return multi(undefined, undefined);
    }
    let p = fallback(
      fallback(Game.state.placedPos[slot], () => item.anchor),
      () => DEFAULT_POS[item.slot]
    );
    return multi(p.x, p.y);
  };
  Game.SetPlacedPosition = function (slot, x, y) {
    let item = Game.PlacedItem(slot);
    if (!present(item)) {
      return false;
    }
    let [clampedX, clampedY] = values(D.ClampFurniturePosition(item, x, y));
    Game.state.placedPos[slot] = { x: clampedX, y: clampedY };
    Game.Save();
    Game.Emit('OnChanged');
    Game.Emit('OnFurnitureMoved', slot, clampedX, clampedY);
    return true;
  };
  Game.PlacedList = function (tab) {
    let list = {};
    for (let [slot, id] of pairs(Game.state.placed)) {
      let item = D.ITEMS[id];
      if (present(item) && (!present(tab) || item.tab === tab)) {
        list[sizeOf(list) + 1] = {
          slot: slot,
          id: id,
          item: item,
          order: fallback(toNumber(placementNumber(slot)), () => 0)
        };
      }
    }
    sortBy(list, function (a, b) {
      if (a.item.slot !== b.item.slot) {
        return a.item.slot < b.item.slot;
      }
      if (a.order !== b.order) {
        return a.order < b.order;
      }
      return a.slot < b.slot;
    });
    return list;
  };
  Game.Bowls = function () {
    return Game.PlacedList('bowl');
  };
  Game.Tags = function () {
    let tags = {};
    for (let [ignored9, v] of pairs(Game.state.placed)) {
      if (valueType(v) === 'string') {
        let item = D.ITEMS[v];
        if (present(item) && present(item.tags)) {
          for (let ignored10 = 1, items7 = item.tags; items7[ignored10] !== undefined; ignored10++) {
            let t = items7[ignored10];
            tags[t] = true;
          }
        }
      }
    }
    return tags;
  };
  Game.FoodCap = function (slot) {
    if (present(slot)) {
      let item = Game.PlacedItem(slot);
      return fallback(
        when(item, () => item.cap),
        () => 0
      );
    }
    let total = 0;
    for (let [ignored11, id] of pairs(Game.state.placed)) {
      let item = D.ITEMS[id];
      if (present(item) && present(item.cap)) {
        total = total + item.cap;
      }
    }
    return total;
  };
  Game.CatCount = function () {
    return sizeOf(Game.state.firstArrival);
  };
  Game.MomentCount = function () {
    return sizeOf(Game.state.momentOrder);
  };
  Game.HasMoment = function (catId, key) {
    let moments = Game.state.moments;
    return moments[String(catId) + (String(':') + key)] !== undefined;
  };
  Game.CatDiscovered = function (catId) {
    return Game.state.cats[catId] === true;
  };
  // 钓鱼 ------------------------------------------------------------------
  Game.AddBucket = function () {
    let st = Game.state;
    if (st.bucket >= D.BUCKET_CAP) {
      return false;
    }
    st.bucket = st.bucket + 1;
    return true;
  };
  // 每次收竿只结算和保存一次。杂物立即换成金币，漂流瓶只计数，只有鱼占格。
  Game.AddCatch = function (id) {
    let st = Game.state;
    let def = D.CATCH[id];
    if (!present(def)) {
      return false;
    }
    let gain = 0;
    if (def.kind === 'note') {
      if (st.tripNotes >= D.TRIP_BOTTLE_LIMIT) {
        return false;
      }
      st.tripNotes = st.tripNotes + 1;
      st.notes = st.notes + 1;
    } else if (def.kind === 'trash') {
      gain = SellTrash(st, def, 1);
    } else {
      if (!present(Game.AddBucket())) {
        return false;
      }
      st.bucketItems[id] = fallback(st.bucketItems[id], () => 0) + 1;
    }
    st.caught[id] = fallback(st.caught[id], () => 0) + 1;
    Game.Save();
    Game.Emit('OnCatchChanged');
    return multi(true, gain);
  };
  // 回家结束本趟。普通鱼进库存，河豚在这里卖掉，累计读瓶进度保留。
  Game.StoreBucket = function () {
    let st = Game.state;
    let fishList = {};
    let [fishTotal, coins] = [0, 0];
    for (let [id, cnt] of pairs(fallback(st.bucketItems, () => ({})))) {
      let def = D.CATCH[id];
      if (present(def) && cnt > 0) {
        if (def.kind === 'fish' && present(def.keep)) {
          st.fish[id] = fallback(st.fish[id], () => 0) + cnt;
          fishTotal = fishTotal + cnt;
          append(fishList, { id: id, count: cnt, def: def });
        } else if (def.kind === 'snack') {
          DistributeSnacks(cnt);
        } else if (def.kind === 'fish') {
          coins = coins + def.price * cnt;
        }
      }
    }
    st.coins = st.coins + coins;
    st.tripNotes = 0;
    st.bucket = 0;
    st.bucketItems = {};
    sortBy(fishList, function (a, b) {
      return fallback(a.def.price, () => 0) > fallback(b.def.price, () => 0);
    });
    Game.Save();
    Game.Emit('OnChanged');
    return { fishList: fishList, fishTotal: fishTotal, coins: coins };
  };
  Game.BucketItems = function () {
    let st = Game.state;
    let list = {};
    let catchItems = st.bucketItems;
    for (let ignored12 = 1, items8 = D.CATCH_ORDER; items8[ignored12] !== undefined; ignored12++) {
      let id = items8[ignored12];
      let cnt = fallback(catchItems[id], () => 0);
      if (cnt > 0) {
        append(list, { id: id, count: cnt, def: D.CATCH[id] });
      }
    }
    return list;
  };
  // 卖鱼：卖掉指定数量的某鱼种
  Game.SellFish = function (id, count) {
    let st = Game.state;
    let def = D.CATCH[id];
    if (!present(def) || !present(def.keep)) {
      return 0;
    }
    let have = fallback(st.fish[id], () => 0);
    let n = Math.min(
      have,
      fallback(count, () => have)
    );
    if (n <= 0) {
      return 0;
    }
    st.fish[id] = have - n;
    if (st.fish[id] <= 0) {
      st.fish[id] = undefined;
    }
    let gain = def.price * n;
    st.coins = st.coins + gain;
    Game.Save();
    Game.Emit('OnChanged');
    return gain;
  };
  Game.SellAllFish = function () {
    let st = Game.state;
    let gain = 0;
    for (let [id, n] of pairs(st.fish)) {
      let def = D.CATCH[id];
      if (present(def) && present(def.price)) {
        gain = gain + def.price * n;
      }
    }
    st.fish = {};
    st.coins = st.coins + gain;
    Game.Save();
    Game.Emit('OnChanged');
    return gain;
  };
  Game.TotalFishCount = function () {
    let n = 0;
    for (let [ignored13, v] of pairs(Game.state.fish)) {
      n = n + v;
    }
    return n;
  };
  // 每只食盆只保存已经放入的食物。所有食盆都从 st.fish 取鱼。
  Game.BowlFishCount = function (slot) {
    let bowls = Game.state.bowls;
    if (present(slot)) {
      return fallback(
        when(bowls[slot], () => CountFood(bowls[slot])),
        () => 0
      );
    }
    let n = 0;
    for (let [ignored14, bowl] of pairs(bowls)) {
      n = n + CountFood(bowl);
    }
    return n;
  };
  let SNACK = { id: 'fish_snack', kind: 'snack', name: '猫咪零食', img: D.ITEMS.snack_can.img };
  Game.BowlContents = function (slot) {
    let [result, counts] = [{}, {}];
    for (let [key, foods] of pairs(Game.state.bowls)) {
      if (!present(slot) || slot === key) {
        for (let [id, count] of pairs(foods)) {
          counts[id] = fallback(counts[id], () => 0) + count;
        }
      }
    }
    function Append(def) {
      let n = counts[def.id];
      if (present(n) && n > 0) {
        result[sizeOf(result) + 1] = { id: def.id, count: n, def: def };
      }
    }
    for (let ignored15 = 1, items9 = D.CATCH_ORDER; items9[ignored15] !== undefined; ignored15++) {
      let id = items9[ignored15];
      Append(D.CATCH[id]);
    }
    Append(SNACK);
    return result;
  };
  // 兼容未指定食盆的旧入口。明确选中一只盆时，绝不改动另一只。
  Game.PutFishInBowl = function (id, count, slot) {
    let st = Game.state;
    let def = D.CATCH[id];
    if (!present(def) || def.kind !== 'fish' || !present(def.keep)) {
      return multi(0, '这种鱼不能喂猫');
    }
    if (!present(slot)) {
      for (let ignored16 = 1, items10 = Game.Bowls(); items10[ignored16] !== undefined; ignored16++) {
        let entry = items10[ignored16];
        slot = entry.slot;
        if (Game.BowlFishCount(slot) < entry.item.cap) {
          break;
        }
      }
    }
    if (!present(slot) || Game.FoodCap(slot) === 0) {
      return multi(0, '先摆一个食盆吧');
    }
    let have = fallback(st.fish[id], () => 0);
    if (have <= 0) {
      return multi(0, '没有这条鱼啦');
    }
    let space = Game.FoodCap(slot) - Game.BowlFishCount(slot);
    if (space <= 0) {
      return multi(0, '这只食盆已经满啦');
    }
    let n = Math.min(have, Math.floor(fallback(count, () => 1)), space);
    if (n <= 0) {
      return multi(0, '请选择放入的数量');
    }
    st.fish[id] = fallback(
      when(have > n, () => have - n),
      () => undefined
    );
    let bowl = fallback(st.bowls[slot], () => ({}));
    bowl[id] = fallback(bowl[id], () => 0) + n;
    st.bowls[slot] = bowl;
    st.food = Game.BowlFishCount();
    Game.CheckArrivals();
    Game.Save();
    Game.Emit('OnChanged');
    Game.Emit('OnBowlChanged', slot);
    Game.Emit('OnFoodAdded', id, n, slot);
    return n;
  };
  Game.ConsumeFishFromBowl = function (id, slot) {
    let st = Game.state;
    if (!present(slot)) {
      for (let ignored17 = 1, items11 = Game.Bowls(); items11[ignored17] !== undefined; ignored17++) {
        let entry = items11[ignored17];
        let foods = st.bowls[entry.slot];
        if (present(foods) && present(foods[id])) {
          slot = entry.slot;
          break;
        }
      }
    }
    let bowl = st.bowls[slot];
    if (!present(bowl) || !present(bowl[id])) {
      return multi(false, undefined);
    }
    bowl[id] = fallback(
      when(bowl[id] > 1, () => bowl[id] - 1),
      () => undefined
    );
    DistributeSnacks(0);
    Game.Save();
    Game.Emit('OnChanged');
    Game.Emit('OnBowlChanged', slot);
    Game.Emit('OnFoodEaten', id, slot);
    if (st.food === 0) {
      Game.Emit('OnFoodEmpty');
    }
    return multi(true, id);
  };
  Game.ConsumeFood = function (preferredId, slot) {
    let contents = Game.BowlContents(slot);
    if (sizeOf(contents) === 0) {
      return multi(false, undefined);
    }
    let id = contents[1].id;
    for (let ignored18 = 1, items12 = contents; items12[ignored18] !== undefined; ignored18++) {
      let entry = items12[ignored18];
      if (entry.id === preferredId) {
        id = preferredId;
        break;
      }
    }
    return Game.ConsumeFishFromBowl(id, slot);
  };
  Game.FeedFish = Game.PutFishInBowl;
  // 自动摆放优先靠近默认位置，留出可点击的间距。空间不够时选择重叠最少的位置。
  function PlacementLayer(item) {
    if (present(item.wall)) {
      return 'wall';
    }
    if (item.id === 'decor_wind') {
      return 'window';
    }
    if (item.id === 'decor_rug') {
      return 'rug';
    }
    return 'floor';
  }
  FreePosition = function (item) {
    let home = fallback(item.anchor, () => DEFAULT_POS[item.slot]);
    let [w, h] = values(D.FurnitureSize(item));
    let [layer, neighbors] = [PlacementLayer(item), {}];
    for (let ignored19 = 1, items13 = Game.PlacedList(); items13[ignored19] !== undefined; ignored19++) {
      let entry = items13[ignored19];
      if (
        PlacementLayer(entry.item) === layer &&
        (!present(item.wall) || present(Game.state.placedPos[entry.slot]))
      ) {
        let [x, y] = values(Game.GetPlacedPosition(entry.slot));
        let [ow, oh] = values(D.FurnitureSize(entry.item));
        neighbors[sizeOf(neighbors) + 1] = {
          x: x,
          y: y - oh / 2,
          dx: (w + ow) / 2 + 6,
          dy: (h + oh) / 2 + 6
        };
      }
    }
    let bestX, bestY, bestOverlap, bestDistance;
    function Try(x, y) {
      if (present(item.wall)) {
        [x, y] = values(D.ClampFurniturePosition(item, x, y));
      }
      let distance = Math.pow(x - home.x, 2) + Math.pow(y - home.y, 2);
      let overlap = 0;
      for (let ignored20 = 1, items14 = neighbors; items14[ignored20] !== undefined; ignored20++) {
        let other = items14[ignored20];
        let dx = other.dx - Math.abs(x - other.x);
        let dy = other.dy - Math.abs(y - h / 2 - other.y);
        if (dx > 0 && dy > 0) {
          overlap = overlap + dx * dy;
        }
      }
      if (
        !present(bestOverlap) ||
        overlap < bestOverlap ||
        (overlap === bestOverlap && distance < bestDistance)
      ) {
        [bestX, bestY, bestOverlap, bestDistance] = [x, y, overlap, distance];
      }
    }
    Try(home.x, home.y);
    if (bestOverlap > 0) {
      let [x1, y1] = values(D.ClampFurniturePosition(item, 0, 0));
      let [x2, y2] = values(D.ClampFurniturePosition(item, D.DESIGN_W, D.DESIGN_H));
      let edge = Math.ceil(w / 2) + 4;
      for (let x = Math.max(x1, edge), limit15 = Math.min(x2, D.DESIGN_W - edge); x <= limit15; x += 10) {
        for (let y = y2, limit16 = y1; y >= limit16; y += -10) {
          Try(x, y);
        }
      }
    }
    return multi(bestX, bestY);
  };
  // 储物柜优先摆放已有家具。再次检查库存，避免旧的购买按钮在收起后误扣钱。
  function PlaceFurniture(item, purchase) {
    let id = item.id;
    let st = Game.state;
    if (present(purchase)) {
      if (present(Game.InStorage(id))) {
        return multi(false, String('请先摆放储物柜里的') + item.name);
      }
      if (st.coins < item.price) {
        return multi(false, '金币不够');
      }
    } else if (!present(Game.InStorage(id))) {
      return multi(false, String('没有可摆放的') + (String(item.name) + '，请先去储物柜购买'));
    }
    let slot = item.slot;
    let [x, y] = values(FreePosition(item));
    if (present(purchase)) {
      st.coins = st.coins - item.price;
      st.owned[id] = Game.OwnedCount(id) + 1;
    }
    st.placeCounter = st.placeCounter + 1;
    if (present(st.placed[slot])) {
      slot = String(slot) + (String('#') + st.placeCounter);
    }
    st.placed[slot] = id;
    st.placedPos[slot] = { x: x, y: y };
    if (item.tab === 'bowl') {
      DistributeSnacks(0);
    }
    Game.CheckArrivals();
    Game.Save();
    if (present(purchase)) {
      Game.Emit('OnShopChanged');
    }
    Game.Emit('OnChanged');
    return multi(true, String('已摆放') + item.name, slot);
  }
  Game.Place = function (id) {
    let item = D.ITEMS[id];
    if (!present(item) || !present(item.slot) || item.tab === 'snack') {
      return multi(false, '无法摆放');
    }
    return PlaceFurniture(item, false);
  };
  Game.Unplace = function (slot) {
    let st = Game.state;
    let item = Game.PlacedItem(slot);
    if (!present(item)) {
      return multi(false, '家具已收起');
    }
    [st.placed[slot], st.placedPos[slot]] = [undefined, undefined];
    let returned = 0;
    if (item.tab === 'bowl') {
      let bowl = fallback(st.bowls[slot], () => ({}));
      st.bowls[slot] = undefined;
      for (let [id, n] of pairs(bowl)) {
        if (id !== 'fish_snack') {
          st.fish[id] = fallback(st.fish[id], () => 0) + n;
          returned = returned + n;
        }
      }
      DistributeSnacks(fallback(bowl.fish_snack, () => 0));
      Game.Emit('OnBowlChanged', slot);
    }
    Game.Save();
    Game.Emit('OnChanged');
    if (returned > 0) {
      return multi(true, String('已收起，退回 ') + (String(returned) + ' 条鱼'));
    }
    return multi(true, String('已收起') + item.name);
  };
  // 购买 ------------------------------------------------------------------
  Game.CanBuy = function (id) {
    let def = D.ITEMS[id];
    if (!present(def) || !present(def.slot)) {
      return false;
    }
    if (def.tab === 'snack') {
      if (Game.BowlFishCount() >= Game.FoodCap()) {
        return false;
      }
    } else if (present(Game.InStorage(id))) {
      return false;
    }
    return Game.state.coins >= def.price;
  };
  function AddSnack(def, price) {
    let st = Game.state;
    if (Game.FoodCap() === 0) {
      return multi(false, '先摆一个食盆吧');
    }
    let amount = Math.min(def.gain, Game.FoodCap() - Game.BowlFishCount());
    if (amount <= 0) {
      return multi(false, '食盆已经满满当当啦');
    }
    if (st.coins < price) {
      return multi(false, '金币不够');
    }
    st.coins = st.coins - price;
    DistributeSnacks(amount);
    Game.CheckArrivals();
    Game.Save();
    Game.Emit('OnShopChanged');
    Game.Emit('OnChanged');
    Game.Emit('OnBowlChanged');
    Game.Emit('OnFoodAdded', 'fish_snack', amount);
    return multi(true, amount);
  }
  Game.Buy = function (id) {
    let def = D.ITEMS[id];
    if (!present(def) || !present(def.slot)) {
      return multi(false, '没有这个物品');
    }
    if (def.tab === 'snack') {
      let [ok, amount] = values(AddSnack(def, def.price));
      if (!present(ok)) {
        return multi(false, amount);
      }
      return multi(true, String('食盆 +') + (String(amount) + ' 份'));
    }
    return PlaceFurniture(def, true);
  };
  Game.UseSnack = function (id) {
    let def = D.ITEMS[id];
    if (!present(def) || def.tab !== 'snack') {
      return multi(false, '这不是零食');
    }
    if (!present(Game.HasItem(id))) {
      return multi(false, '还没买过这个零食');
    }
    return AddSnack(def, 0);
  };
  // 猫咪到访 ----------------------------------------------------------------
  // 返回本次新到访的猫列表
  Game.CheckArrivals = function () {
    let st = Game.state;
    let tags = Game.Tags();
    let arrived = {};
    for (let ignored21 = 1, items17 = D.CATS; items17[ignored21] !== undefined; ignored21++) {
      let cat = items17[ignored21];
      if (!present(st.cats[cat.id])) {
        let ok = false;
        let [good, res] = values(attempt(cat.need, tags, st.food));
        if (present(good)) {
          ok = res === true;
        }
        if (present(ok)) {
          st.cats[cat.id] = true;
          append(st.firstArrival, cat.id);
          append(arrived, cat);
        }
      }
    }
    if (sizeOf(arrived) > 0) {
      Game.Save();
      for (let ignored22 = 1, items18 = arrived; items18[ignored22] !== undefined; ignored22++) {
        let cat = items18[ignored22];
        Game.Emit('OnCatArrived', cat);
      }
    }
    return arrived;
  };
  // 回忆的目标必须是场景里正在使用的那一件，拥有同款或摆着另一件都不能替代。
  Game.MatchesFurniture = function (rule, item) {
    if (!present(item) || !present(rule)) {
      return false;
    }
    if (present(rule.item)) {
      return rule.item === item.id;
    }
    return rule.slot === item.slot;
  };
  function MatchesFood(kind, id) {
    if (id === 'fish_snack') {
      return fallback(kind === 'snack', () => kind === 'any');
    }
    let fish = D.CATCH[id];
    return when(
      when(
        when(fish, () => fish.keep),
        () => fish.kind === 'fish'
      ),
      () => fallback(kind === 'fish', () => kind === 'any')
    );
  }
  // 选盆和真正开吃时都检查一次，途中可能被别的猫吃掉最后一份。
  Game.MomentFood = function (slot, kind) {
    let bowl = Game.state.bowls[slot];
    if (!present(bowl)) {
      return undefined;
    }
    if (fallback(bowl.fish_snack, () => 0) > 0 && present(MatchesFood(kind, 'fish_snack'))) {
      return 'fish_snack';
    }
    for (let ignored23 = 1, items19 = D.CATCH_ORDER; items19[ignored23] !== undefined; ignored23++) {
      let id = items19[ignored23];
      if (fallback(bowl[id], () => 0) > 0 && present(MatchesFood(kind, id))) {
        return id;
      }
    }
    return undefined;
  };
  // 显示的精灵不等于可拍的回忆。路过摆件、刚进屋坐下、到盆边尚未吃到都要区分。
  Game.ActiveMoment = function (catId, actor) {
    if (!present(actor) || actor.catId !== catId || !present(Game.CatDiscovered(catId))) {
      return undefined;
    }
    let moment = first(D.FindMoment(catId, actor.behavior));
    if (!present(moment)) {
      return undefined;
    }
    if (!present(actor.arrived) && moment.key !== 'walk') {
      return undefined;
    }
    let rule = moment.rule;
    if (!present(rule)) {
      return moment;
    }
    if (actor.x !== actor.tx || actor.y !== actor.ty) {
      return undefined;
    }
    if (present(rule.spot)) {
      if (actor.x === rule.spot.x && actor.y === rule.spot.y) {
        return moment;
      }
      return undefined;
    }
    let slot = actor.targetSlot;
    let item = Game.PlacedItem(slot);
    if (!present(Game.MatchesFurniture(rule, item)) || actor.targetId !== item.id) {
      return undefined;
    }
    let [x, y] = values(Game.GetPlacedPosition(slot));
    if (actor.anchorX !== x || actor.anchorY !== y) {
      return undefined;
    }
    // 最后一口吃完后碗可以是空的，按本次实际吃掉的食物判定。
    if (
      present(rule.food) &&
      !(present(actor.ate) && present(MatchesFood(rule.food, actor.lastEatenFishId)))
    ) {
      // 最后一口吃完后碗可以是空的，按本次实际吃掉的食物判定。
      return undefined;
    }
    return moment;
  };
  // 快门按下时立即记录，关闭照片前即使猫改变动作也不影响这次拍摄。
  Game.UnlockMoment = function (catId, key, actor) {
    let st = Game.state;
    let mk = String(catId) + (String(':') + key);
    if (present(st.moments[mk])) {
      return false;
    }
    let moment = Game.ActiveMoment(catId, actor);
    if (!present(moment) || moment.key !== key) {
      return false;
    }
    st.moments[mk] = { time: localTime('%Y-%m-%d %H:%M'), order: sizeOf(st.momentOrder) + 1 };
    append(st.momentOrder, mk);
    Game.Save();
    Game.Emit('OnMomentUnlocked', D.CAT_BY_ID[catId], moment);
    return true;
  };
  // 统计 ----------------------------------------------------------------
  Game.CollectionFor = function (catId) {
    let cat = D.CAT_BY_ID[catId];
    if (!present(cat)) {
      return multi(0, 0);
    }
    let have = 0;
    for (let ignored24 = 1, items20 = cat.moments; items20[ignored24] !== undefined; ignored24++) {
      let m = items20[ignored24];
      if (present(Game.state.moments[String(catId) + (String(':') + m.key)])) {
        have = have + 1;
      }
    }
    return multi(have, sizeOf(cat.moments));
  };
  Game.NextHint = function () {
    let st = Game.state;
    for (let ignored25 = 1, items21 = D.CATS; items21[ignored25] !== undefined; ignored25++) {
      let cat = items21[ignored25];
      if (!present(st.cats[cat.id])) {
        return multi(String('下一位客人：') + cat.needText, cat);
      }
    }
    // 全部猫都来过：提示拍照
    if (Game.MomentCount() < D.TotalMoments()) {
      return '还有猫咪的可爱瞬间没拍下来，多拍几张吧！';
    }
    return '所有猫咪和回忆都收集齐啦！继续享受湖边时光吧～';
  };
  return Game;
})();

modules['ui.Draw'] = (function () {
  // 像素风 UI 绘制原语（NanoVG 直接绘制，统一使用设计坐标 390x844）
  let D = modules['game.Data'];
  let Art = modules['game.Art'];
  let Draw = {};
  let C = D.C;
  function col(c) {
    if (valueType(c) === 'table') {
      return nvgRGBA(
        c[1],
        c[2],
        c[3],
        fallback(c[4], () => 255)
      );
    }
    return c;
  }
  Draw.Rect = function (nvg, x, y, w, h, color, radius) {
    nvgBeginPath(nvg);
    if (present(radius) && radius > 0) {
      nvgRoundedRect(nvg, x, y, w, h, radius);
    } else {
      nvgRect(nvg, x, y, w, h);
    }
    nvgFillColor(nvg, col(color));
    nvgFill(nvg);
  };
  // 月牙猫爬架。38 × 50 像素网格，每四个数是 x、y、宽、高。
  // 同色矩形共用一次填充，储物柜缩略图和房间里用同一组图层。
  let moonTower = {
    1: {
      color: { 1: 66, 2: 48, 3: 52 },
      rects: {
        1: 12,
        2: 0,
        3: 6,
        4: 2,
        5: 10,
        6: 1,
        7: 7,
        8: 2,
        9: 9,
        10: 2,
        11: 2,
        12: 10,
        13: 8,
        14: 3,
        15: 7,
        16: 1,
        17: 7,
        18: 4,
        19: 7,
        20: 5,
        21: 21,
        22: 6,
        23: 1,
        24: 5,
        25: 8,
        26: 7,
        27: 7,
        28: 4,
        29: 20,
        30: 7,
        31: 3,
        32: 1,
        33: 20,
        34: 7,
        35: 1,
        36: 5,
        37: 8,
        38: 8,
        39: 15,
        40: 2,
        41: 11,
        42: 8,
        43: 9,
        44: 5,
        45: 4,
        46: 13,
        47: 31,
        48: 5,
        49: 5,
        50: 13,
        51: 29,
        52: 6,
        53: 9,
        54: 13,
        55: 6,
        56: 15,
        57: 21,
        58: 13,
        59: 6,
        60: 37,
        61: 31,
        62: 13,
        63: 1,
        64: 10,
        65: 3,
        66: 14,
        67: 33,
        68: 3,
        69: 30,
        70: 23,
        71: 3,
        72: 1,
        73: 29,
        74: 24,
        75: 5,
        76: 1,
        77: 29,
        78: 24,
        79: 1,
        80: 8,
        81: 33,
        82: 24,
        83: 1,
        84: 8,
        85: 27,
        86: 25,
        87: 10,
        88: 2,
        89: 27,
        90: 25,
        91: 9,
        92: 3,
        93: 28,
        94: 25,
        95: 7,
        96: 6,
        97: 4,
        98: 28,
        99: 16,
        100: 22,
        101: 3,
        102: 29,
        103: 18,
        104: 3,
        105: 20,
        106: 33,
        107: 17,
        108: 5,
        109: 37,
        110: 34,
        111: 1,
        112: 3,
        113: 2,
        114: 44,
        115: 33,
        116: 6,
        117: 1,
        118: 45,
        119: 35,
        120: 5,
        121: 0,
        122: 46,
        123: 37,
        124: 3
      }
    },
    2: {
      color: { 1: 196, 2: 158, 3: 112 },
      rects: {
        1: 10,
        2: 19,
        3: 4,
        4: 9,
        5: 22,
        6: 19,
        7: 4,
        8: 14,
        9: 5,
        10: 33,
        11: 10,
        12: 1,
        13: 15,
        14: 33,
        15: 4,
        16: 11,
        17: 22,
        18: 38,
        19: 4,
        20: 6,
        21: 2,
        22: 45,
        23: 33,
        24: 4,
        25: 35,
        26: 46,
        27: 1,
        28: 2
      }
    },
    3: {
      color: { 1: 244, 2: 210, 3: 162 },
      rects: {
        1: 11,
        2: 20,
        3: 2,
        4: 2,
        5: 23,
        6: 20,
        7: 2,
        8: 2,
        9: 11,
        10: 23,
        11: 2,
        12: 2,
        13: 23,
        14: 23,
        15: 2,
        16: 2,
        17: 11,
        18: 26,
        19: 2,
        20: 2,
        21: 23,
        22: 26,
        23: 2,
        24: 2,
        25: 23,
        26: 29,
        27: 2,
        28: 2,
        29: 23,
        30: 32,
        31: 2,
        32: 1,
        33: 6,
        34: 34,
        35: 11,
        36: 2,
        37: 6,
        38: 34,
        39: 2,
        40: 10,
        41: 15,
        42: 34,
        43: 2,
        44: 10,
        45: 23,
        46: 39,
        47: 2,
        48: 2,
        49: 23,
        50: 42,
        51: 2,
        52: 2,
        53: 2,
        54: 45,
        55: 33,
        56: 3,
        57: 1,
        58: 46,
        59: 1,
        60: 2
      }
    },
    4: {
      color: C.CREAM,
      rects: {
        1: 10,
        2: 20,
        3: 1,
        4: 2,
        5: 22,
        6: 20,
        7: 1,
        8: 2,
        9: 10,
        10: 23,
        11: 1,
        12: 2,
        13: 22,
        14: 23,
        15: 1,
        16: 2,
        17: 10,
        18: 26,
        19: 1,
        20: 2,
        21: 22,
        22: 26,
        23: 1,
        24: 2,
        25: 22,
        26: 29,
        27: 1,
        28: 2,
        29: 22,
        30: 32,
        31: 1,
        32: 1,
        33: 5,
        34: 34,
        35: 1,
        36: 10,
        37: 22,
        38: 39,
        39: 1,
        40: 2,
        41: 22,
        42: 42,
        43: 1,
        44: 2,
        45: 2,
        46: 45,
        47: 17,
        48: 1,
        49: 20,
        50: 45,
        51: 5,
        52: 1
      }
    },
    5: {
      color: { 1: 98, 2: 70, 3: 62 },
      rects: {
        1: 9,
        2: 35,
        3: 5,
        4: 1,
        5: 8,
        6: 36,
        7: 2,
        8: 1,
        9: 8,
        10: 36,
        11: 1,
        12: 2,
        13: 13,
        14: 36,
        15: 2,
        16: 1,
        17: 14,
        18: 36,
        19: 1,
        20: 2,
        21: 7,
        22: 37,
        23: 1,
        24: 7,
        25: 15,
        26: 37,
        27: 1,
        28: 7
      }
    },
    6: {
      color: { 1: 76, 2: 153, 3: 150 },
      rects: {
        1: 4,
        2: 14,
        3: 31,
        4: 3,
        5: 5,
        6: 14,
        7: 29,
        8: 4,
        9: 5,
        10: 29,
        11: 14,
        12: 3,
        13: 19,
        14: 29,
        15: 1,
        16: 2,
        17: 20,
        18: 34,
        19: 17,
        20: 3
      }
    },
    7: {
      color: { 1: 144, 2: 214, 3: 198 },
      rects: {
        1: 4,
        2: 14,
        3: 30,
        4: 2,
        5: 5,
        6: 14,
        7: 28,
        8: 3,
        9: 4,
        10: 29,
        11: 15,
        12: 2,
        13: 20,
        14: 34,
        15: 16,
        16: 2,
        17: 9,
        18: 42,
        19: 5,
        20: 2,
        21: 8,
        22: 43,
        23: 7,
        24: 1
      }
    },
    8: {
      color: { 1: 210, 2: 243, 3: 220 },
      rects: {
        1: 5,
        2: 14,
        3: 19,
        4: 1,
        5: 25,
        6: 14,
        7: 2,
        8: 1,
        9: 5,
        10: 29,
        11: 13,
        12: 1,
        13: 21,
        14: 34,
        15: 12,
        16: 1,
        17: 35,
        18: 34,
        19: 1,
        20: 1,
        21: 9,
        22: 42,
        23: 3,
        24: 1
      }
    },
    9: {
      color: C.YELLOW_D,
      rects: {
        1: 13,
        2: 1,
        3: 1,
        4: 3,
        5: 14,
        6: 1,
        7: 1,
        8: 2,
        9: 16,
        10: 1,
        11: 1,
        12: 1,
        13: 9,
        14: 3,
        15: 4,
        16: 8,
        17: 8,
        18: 7,
        19: 6,
        20: 2,
        21: 11,
        22: 8,
        23: 4,
        24: 4,
        25: 20,
        26: 8,
        27: 2,
        28: 2,
        29: 20,
        30: 8,
        31: 1,
        32: 3,
        33: 12,
        34: 9,
        35: 7,
        36: 4,
        37: 19,
        38: 9,
        39: 1,
        40: 3,
        41: 29,
        42: 25,
        43: 1,
        44: 6,
        45: 31,
        46: 25,
        47: 3,
        48: 5,
        49: 33,
        50: 25,
        51: 1,
        52: 6,
        53: 27,
        54: 26,
        55: 9,
        56: 1
      }
    },
    10: {
      color: C.YELLOW,
      rects: {
        1: 12,
        2: 1,
        3: 4,
        4: 1,
        5: 27,
        6: 1,
        7: 1,
        8: 1,
        9: 10,
        10: 2,
        11: 2,
        12: 9,
        13: 9,
        14: 3,
        15: 4,
        16: 1,
        17: 8,
        18: 4,
        19: 2,
        20: 4,
        21: 26,
        22: 4,
        23: 1,
        24: 5,
        25: 25,
        26: 5,
        27: 3,
        28: 3,
        29: 24,
        30: 6,
        31: 5,
        32: 1,
        33: 9,
        34: 7,
        35: 4,
        36: 2,
        37: 21,
        38: 7,
        39: 1,
        40: 2,
        41: 12,
        42: 8,
        43: 2,
        44: 2,
        45: 14,
        46: 9,
        47: 1,
        48: 1,
        49: 18,
        50: 9,
        51: 3,
        52: 1,
        53: 19,
        54: 9,
        55: 1,
        56: 2,
        57: 12,
        58: 10,
        59: 7,
        60: 2,
        61: 31,
        62: 23,
        63: 1,
        64: 1,
        65: 30,
        66: 24,
        67: 3,
        68: 1,
        69: 32,
        70: 24,
        71: 1,
        72: 6,
        73: 29,
        74: 25,
        75: 4,
        76: 4,
        77: 29,
        78: 25,
        79: 2,
        80: 5,
        81: 33,
        82: 25,
        83: 1,
        84: 2,
        85: 28,
        86: 26,
        87: 1,
        88: 1
      }
    },
    11: {
      color: C.YELLOW_L,
      rects: {
        1: 12,
        2: 2,
        3: 2,
        4: 1,
        5: 11,
        6: 3,
        7: 1,
        8: 1,
        9: 10,
        10: 4,
        11: 1,
        12: 1,
        13: 9,
        14: 5,
        15: 1,
        16: 3,
        17: 26,
        18: 5,
        19: 1,
        20: 2,
        21: 10,
        22: 8,
        23: 1,
        24: 1,
        25: 31,
        26: 24,
        27: 1,
        28: 3,
        29: 30,
        30: 26,
        31: 1,
        32: 1
      }
    }
  };
  // 加载时按颜色合并连续的横条，房间、储物柜共用同一份像素图。
  function PixelSprite(rows, palette) {
    let [layers, byColor] = [{}, {}];
    for (let y = 1, items1 = rows; items1[y] !== undefined; y++) {
      let row = items1[y];
      let x = 1;
      while (x <= sizeOf(row)) {
        let key = row.slice(x - 1, x);
        let last = x;
        while (row.slice(last + 1 - 1, last + 1) === key) {
          last = last + 1;
        }
        if (present(palette[key])) {
          let layer = byColor[key];
          if (!present(layer)) {
            layer = { color: palette[key], rects: {} };
            byColor[key] = layer;
            layers[sizeOf(layers) + 1] = layer;
          }
          let r = layer.rects;
          append(r, x - 1, y - 1, last - x + 1, 1);
        }
        x = last + 1;
      }
    }
    return { w: sizeOf(rows[1]), h: sizeOf(rows), layers: layers };
  }
  function SymmetricSprite(rows, palette) {
    for (let i = 1, items2 = rows; items2[i] !== undefined; i++) {
      let half = items2[i];
      rows[i] = String(half) + half.split('').reverse().join('');
    }
    return PixelSprite(rows, palette);
  }
  // 橘猫抱着湖绿色钟面，钟摆与指针分层绘制。坐标单位为一个像素格。
  let catClock = SymmetricSprite(
    {
      1: '.....##............',
      2: '....#oy#...........',
      3: '....#yyyo#.........',
      4: '....#yppyyo########',
      5: '....#ypppyyyyyoyyoo',
      6: '....#yppryyyyooyyoo',
      7: '....#ypoyyyyyoyyyoy',
      8: '....#oyyyyyyyyyyyew',
      9: '...#yyyyyyyyyyyyeew',
      10: '...#oyyoyyy##yyeeww',
      11: '...#aoyyyyy##yewwww',
      12: '.##ayyypppy##ewwwwr',
      13: '...#oyypppeewwww#w#',
      14: '..##aoyyeewwwwwww#w',
      15: '.....#oewwwwwwwwwww',
      16: '......######ewwwwee',
      17: '......#ewwww######h',
      18: '.....#ewwwwww#hdddd',
      19: '.....#ewwwwww#deeee',
      20: '.....#wepepew#eeee#',
      21: '......#eeeee#aeeee#',
      22: '......######daeeeee',
      23: '......#hhdeeeeeeeee',
      24: '.....#lldeaaeeeeeee',
      25: '.....#lldwwwwwwwwww',
      26: '.....#ldwwwwwwwwwww',
      27: '....#ttdwwwwwwwwwww',
      28: '....#ttdwwwwwwwwwww',
      29: '....#ttdw##wwwwwwww',
      30: '....#ttdw##wwwwwwww',
      31: '....#ttdwwwwwwwwwww',
      32: '....#ttdwwwwwwwwwww',
      33: '.....#tdwwwwwwwwwww',
      34: '.....#ttdwwwwwwwwww',
      35: '.....#ssdwaawwwwwww',
      36: '......#ssdwwwwwwwww',
      37: '......#sssdwwawwwww',
      38: '.......#ssddwawwww#',
      39: '........#sssdwwwww#',
      40: '........##ttsddwwww',
      41: '..........#tttsdddd',
      42: '...........##ttssss',
      43: '.............###sss',
      44: '................###'
    },
    {
      ['#']: { 1: 77, 2: 50, 3: 56 },
      a: { 1: 158, 2: 91, 3: 57 },
      o: { 1: 217, 2: 126, 3: 61 },
      y: { 1: 255, 2: 188, 3: 99 },
      p: { 1: 253, 2: 163, 3: 147 },
      r: { 1: 212, 2: 90, 3: 80 },
      w: { 1: 255, 2: 252, 3: 231 },
      e: { 1: 255, 2: 227, 3: 181 },
      h: { 1: 183, 2: 236, 3: 212 },
      l: { 1: 135, 2: 212, 3: 193 },
      t: { 1: 81, 2: 177, 3: 168 },
      s: { 1: 62, 2: 133, 3: 139 },
      d: { 1: 51, 2: 92, 3: 106 }
    }
  );
  catClock.h = 56;
  let goldfish = PixelSprite(
    {
      1: '....######......',
      2: '..##wwyyyy#...##',
      3: '.#wyyyyooyy#.#y#',
      4: '#yy#yyyooyyy#oo#',
      5: '#yy#yyyyoyyyoor#',
      6: '.#wwwwyyyoor#ro#',
      7: '..##wwwyor#..#r#',
      8: '....######....##'
    },
    { ['#']: { 1: 77, 2: 50, 3: 56 }, w: C.CREAM, y: C.YELLOW, o: C.ORANGE, r: C.CORAL }
  );
  let pixelFurniture = {
    decor_lamp: catClock,
    tower_cat: PixelSprite(
      {
        1: '......##........................##......',
        2: '.....#ww#......................#ww#.....',
        3: '.....#wpw#....................#wpw#.....',
        4: '.....#wrrw####################wrrw#.....',
        5: '.....#wppwwwwwwwwwwwwwwwwwwwwwwppw#.....',
        6: '.....#wwwwwwwwwwwwwwwwwwwwwwwwwwww#.....',
        7: '....#wwwwwwwwwwwwwwwwwwwwwwwwwwwwww#....',
        8: '....#weeeeeeeeeeeeeeeeeeeeeeeeeeeew#....',
        9: '....#weeeeeeeeee#eeeeee#eeeeeeeeeew#....',
        10: '....#weeeeepppee#eeeeee#eepppeeeeew#....',
        11: '.....#epppprrrpppe#ee#eppprrrppppe#.....',
        12: '.....#rrrrrrrrrrrrr##rrrrrrrrrrrrr#.....',
        13: '......#cccccccccccccccccccccccccc##.....',
        14: '.......############################.....',
        15: '.........#tuuuua#.....#tuuuua#....#.....',
        16: '.........#eeutyy#.....#eeutyy#....#.....',
        17: '.........#utyyye#.....#utyyye#....#.....',
        18: '.........#weeeut#.....#weeeut#....#.....',
        19: '.........#eeutyy#.....#eeutyy#...##.....',
        20: '.........#utyyye#.....#utyyye#..#uu#....',
        21: '.........#weeeut#.....#weeeut#.#yqqy#...',
        22: '..################....#eeutyy#.#qwqyu#..',
        23: '.#wwwwwwwwwwwwwwww#...#utyyye##yqqqyy#..',
        24: '#wllllllllllllllllg#..#weeeut##uuuuuu#..',
        25: '#llsssssssssssssssg#..#eeutyy#.##uu##...',
        26: '.#ggggggggggggg##g#...#utyyye#...##.....',
        27: '..#############sg#....#weeeut#..........',
        28: '........####ut#lg#.####eeutyy#..........',
        29: '.......#wlls##llg##sllg###############..',
        30: '........#lllslllgssssl#wwwwwwwwwwwwwww#.',
        31: '........##sslllllssgg#epppppppppppppppr#',
        32: '......###lllsslgsslssg##rrrrrrrrrrrrrrc#',
        33: '.....#p#llgg#slg#gssllg##ccccccccccccc#.',
        34: '....#wr###rr#sgg#rr###################..',
        35: '...#wrrrrqrrr#g#rrrrqrrrcc#ye#..........',
        36: '...#prrrrrraaa#aaaarrrrrcc#ut#..........',
        37: '..#prrqrrraweeeeeewarrrrrcc#y#..........',
        38: '..#rrrqrrawwwwwwwwwwarqrrcc#e#..........',
        39: '..#rrrrrawweaaaaaaewwaqrrcc#t#..........',
        40: '..#rrrrrawetkkkkkktewarrrcc#y#..........',
        41: '..#rqrratewakkkkkkawetarrcc#e#..........',
        42: '..#rqrratewakkkkkkawetaqccc#t#..........',
        43: '..#crrratewakkkkkkawetaqccc#y#..........',
        44: '...#crratewakkkkkkawetaccc#ye#..........',
        45: '...#ccratwwappppppawwtaccc#ut#..........',
        46: '...##ccatwwwrrrrrrwwwtacc############...',
        47: '..#ww####################wwwwwwwwwwww#..',
        48: '.#wllllllllllllllllllllllllllllllllllg#.',
        49: '.#wllllllllllllllllllllllllllllllssllg#.',
        50: '..#gggggggggggggggggggggggggggggggggg#..',
        51: '..#uyyyyyyuuuyyyyyyyyyyyyyyuuuyyyyyyu#..',
        52: '...##################################...'
      },
      {
        ['#']: { 1: 78, 2: 49, 3: 57 },
        k: { 1: 85, 2: 50, 3: 61 },
        a: { 1: 142, 2: 65, 3: 69 },
        w: { 1: 255, 2: 252, 3: 235 },
        e: { 1: 255, 2: 229, 3: 183 },
        t: { 1: 190, 2: 123, 3: 80 },
        u: { 1: 225, 2: 161, 3: 89 },
        y: { 1: 255, 2: 198, 3: 104 },
        q: { 1: 255, 2: 239, 3: 137 },
        p: { 1: 255, 2: 176, 3: 155 },
        r: { 1: 241, 2: 102, 3: 101 },
        c: { 1: 196, 2: 65, 3: 80 },
        l: { 1: 191, 2: 225, 3: 139 },
        s: { 1: 127, 2: 187, 3: 123 },
        g: { 1: 73, 2: 132, 3: 95 }
      }
    ),
    tower_moon: { w: 38, h: 50, layers: moonTower },
    bed_peach: SymmetricSprite(
      {
        1: '.....#####...........',
        2: '....#wwwww###########',
        3: '...#wwllllwwwwwwwwwww',
        4: '...#wllppplllllpppppp',
        5: '..#wllppppppppppppppp',
        6: '..#wlpppppppsstpppppp',
        7: '.#wllppppppsttspppppp',
        8: '.#wlppppppppwwppppppp',
        9: '#wlpppppppppppppppppp',
        10: '#wlpppplllppppppppppp',
        11: '#plppppppppppllllllll',
        12: '#psllpppppppppppppppp',
        13: '#tspssssssspppppppppp',
        14: '.#twwwwwwwwssssssssss',
        15: '.#tsssssssswwwwwstwws',
        16: '..#tssssssssssssstwww',
        17: '..#ttstttsttsssssstww',
        18: '...##tssssstttttttttw',
        19: '.....######ssssssssss',
        20: '...........##########'
      },
      {
        ['#']: { 1: 82, 2: 50, 3: 61 },
        t: { 1: 173, 2: 73, 3: 89 },
        s: { 1: 224, 2: 105, 3: 111 },
        p: { 1: 255, 2: 158, 3: 157 },
        l: { 1: 255, 2: 194, 3: 174 },
        w: { 1: 255, 2: 245, 3: 212 }
      }
    ),
    bed_cloud: SymmetricSprite(
      {
        1: '.................####',
        2: '...............##wwww',
        3: '..............#wwwwww',
        4: '........#######wwwwww',
        5: '......##wwwww##wwwwww',
        6: '.....#wwwwwwwwwwwwwwy',
        7: '....#wwwwwwwwwwwwwwyy',
        8: '....#wwwwwwwwwwwwyyyy',
        9: '..##wwwwwwwwwiwwwwgyy',
        10: '.#wwwwwwwwwwiiiiiwwyg',
        11: '.#wwwwwwwiiibbbbbbbbb',
        12: '#wwwwwwiibbblllllllll',
        13: '#wwwwiiibllliiiiiiiii',
        14: '#wwwiiiblliibbliiiiil',
        15: '#wiiibllliiiaabiiiill',
        16: '#ibbbllliiiiwwiiiiiii',
        17: '#blliiilliiiiiiiiiiii',
        18: '#lliiiiilllliiiiiiiii',
        19: '.#llliiiillllllllllll',
        20: '.#bllwwwwwwiiiiiiiiii',
        21: '..#bbllllllwwwwwwwwww',
        22: '...##abbbbbllllllllll',
        23: '.....######bbbbbbbbbb',
        24: '...........##########'
      },
      {
        ['#']: { 1: 64, 2: 55, 3: 80 },
        a: { 1: 83, 2: 104, 3: 159 },
        b: { 1: 119, 2: 152, 3: 207 },
        l: { 1: 155, 2: 202, 3: 238 },
        i: { 1: 212, 2: 237, 3: 250 },
        w: { 1: 255, 2: 253, 3: 245 },
        y: C.YELLOW,
        g: C.YELLOW_D
      }
    )
  };
  function DrawLayers(nvg, sprite) {
    for (let ignored1 = 1, items3 = sprite.layers; items3[ignored1] !== undefined; ignored1++) {
      let layer = items3[ignored1];
      let r = layer.rects;
      nvgBeginPath(nvg);
      for (let i = 1, limit4 = sizeOf(r); i <= limit4; i += 4) {
        nvgRect(nvg, r[i], r[i + 1], r[i + 2], r[i + 3]);
      }
      nvgFillColor(nvg, col(layer.color));
      nvgFill(nvg);
    }
  }
  let [clockTick, hour, minute] = [-1, 10, 10];
  function DrawCatClock(nvg, t) {
    // 挂在墙上时读取本地时间，储物柜缩略图固定为 10:10。
    if (present(t) && clockTick !== Math.floor(t)) {
      clockTick = Math.floor(t);
      let now = localTime('*t');
      [hour, minute] = [now.hour, now.min];
    }
    let m = fallback(
      when(t, () => minute),
      () => 10
    );
    let h =
      fallback(
        when(t, () => hour),
        () => 10
      ) +
      m / 60;
    nvgSave(nvg);
    nvgTranslate(nvg, 19, 40);
    nvgRotate(
      nvg,
      fallback(
        when(t, () => Math.sin(t * Math.PI) * 0.38),
        () => 0
      )
    );
    Draw.Rect(nvg, -1.5, 0, 3, 8, C.INK);
    Draw.Rect(nvg, -0.5, 0, 1, 8, C.YELLOW);
    nvgTranslate(nvg, -8, 6);
    DrawLayers(nvg, goldfish);
    nvgRestore(nvg);
    DrawLayers(nvg, catClock);
    nvgSave(nvg);
    nvgTranslate(nvg, 19, 29);
    nvgRotate(nvg, (h * Math.PI) / 6);
    Draw.Rect(nvg, -1, -5, 2, 6, C.INK);
    nvgRotate(nvg, (m * Math.PI) / 30 - (h * Math.PI) / 6);
    Draw.Rect(nvg, -0.75, -7.5, 1.5, 8.5, C.INK);
    nvgRestore(nvg);
    Draw.Rect(nvg, 17.5, 27.5, 3, 3, C.CORAL_D);
    Draw.Rect(nvg, 18, 28, 1, 1, C.YELLOW_L);
  }
  Draw.Furniture = function (nvg, item, cx, cy, w, h, opts) {
    let sprite = pixelFurniture[item.id];
    if (!present(sprite)) {
      return Art.Draw(nvg, item.img, cx, cy, w, h, opts);
    }
    opts = fallback(opts, () => ({}));
    let scale = Math.min(
      fallback(
        when(w, () => w / sprite.w),
        () => Infinity
      ),
      fallback(
        when(h, () => h / sprite.h),
        () => Infinity
      )
    );
    if (!present(w) && !present(h)) {
      scale = 2;
    }
    nvgSave(nvg);
    nvgTranslate(nvg, cx, cy);
    if (present(opts.flip)) {
      nvgScale(nvg, -1, 1);
    }
    if (present(opts.rotate)) {
      nvgRotate(nvg, opts.rotate);
    }
    nvgScale(nvg, scale, scale);
    nvgTranslate(nvg, -sprite.w * fallback(opts.ax, () => 0.5), -sprite.h * fallback(opts.ay, () => 0.5));
    if (present(opts.alpha)) {
      nvgGlobalAlpha(nvg, opts.alpha);
    }
    nvgShapeAntiAlias(nvg, 0);
    if (sprite === catClock) {
      DrawCatClock(nvg, opts.time);
    } else {
      DrawLayers(nvg, sprite);
    }
    nvgRestore(nvg);
  };
  Draw.Frame = function (nvg, x, y, w, h, fill, border, bw, radius, shadow) {
    bw = fallback(bw, () => 2);
    radius = fallback(radius, () => 0);
    if (present(shadow)) {
      Draw.Rect(nvg, x + shadow, y + shadow, w, h, C.INK, radius);
    }
    Draw.Rect(nvg, x, y, w, h, border, radius);
    Draw.Rect(nvg, x + bw, y + bw, w - bw * 2, h - bw * 2, fill, Math.max(0, radius - bw));
  };
  // 像素按钮：返回是否 hover（桌面端），rect 由调用方用 Hotspot 注册
  Draw.Button = function (nvg, x, y, w, h, label, opts) {
    opts = fallback(opts, () => ({}));
    let bg = fallback(opts.bg, () => C.YELLOW);
    let fg = fallback(opts.fg, () => C.INK);
    let border = fallback(opts.border, () => C.INK);
    let pressed = opts.pressed;
    let disabled = opts.disabled;
    let fontSize = fallback(opts.fontSize, () => 15);
    if (present(disabled)) {
      bg = C.LOCKED;
      fg = C.MUTED;
    }
    let off = present(pressed) ? 2 : 0;
    // hard shadow
    if (!present(pressed)) {
      Draw.Rect(
        nvg,
        x,
        y + 3,
        w,
        h,
        border,
        fallback(opts.radius, () => 4)
      );
    }
    Draw.Rect(
      nvg,
      x,
      y + off,
      w,
      h,
      border,
      fallback(opts.radius, () => 4)
    );
    if (fallback(opts.radius, () => 4) > 0) {
      nvgBeginPath(nvg);
      nvgRoundedRect(nvg, x + 2, y + 2 + off, w - 4, h - 4, Math.max(0, fallback(opts.radius, () => 4) - 2));
      nvgFillColor(nvg, col(bg));
      nvgFill(nvg);
    } else {
      Draw.Rect(nvg, x + 2, y + 2 + off, w - 4, h - 4, bg);
    }
    if (!present(disabled)) {
      // 顶部高光
      Draw.Rect(
        nvg,
        x + 3,
        y + 3 + off,
        w - 6,
        2,
        fallback(opts.highlight, () => C.YELLOW_L)
      );
    }
    if (present(label)) {
      Art.Text(nvg, label, x + w / 2, y + h / 2 + off + 1, fontSize, fg, 'center', 'middle');
    }
  };
  // 胶囊标签（HUD 用）
  Draw.Pill = function (nvg, x, y, w, h, fill, border) {
    Draw.Rect(nvg, x, y + 2, w, h, C.INK, h / 2);
    Draw.Rect(
      nvg,
      x,
      y,
      w,
      h,
      fallback(border, () => C.INK),
      h / 2
    );
    Draw.Rect(nvg, x + 2, y + 2, w - 4, h - 4, fill, (h - 4) / 2);
  };
  // 进度条
  Draw.Bar = function (nvg, x, y, w, h, frac, fill, bg) {
    frac = Math.max(0, Math.min(1, frac));
    Draw.Rect(nvg, x - 2, y - 2, w + 4, h + 4, C.INK, 4);
    Draw.Rect(
      nvg,
      x,
      y,
      w,
      h,
      fallback(bg, () => ({ 1: 236, 2: 224, 3: 204, 4: 255 })),
      2
    );
    if (frac > 0) {
      Draw.Rect(
        nvg,
        x,
        y,
        Math.max(4, Math.floor(w * frac)),
        h,
        fallback(fill, () => C.YELLOW),
        2
      );
      Draw.Rect(nvg, x + 2, y + 2, Math.max(0, Math.floor(w * frac) - 4), 2, C.YELLOW_L, 0);
    }
  };
  // 雨丝
  Draw.Rain = function (nvg, ox, oy, w, y0, y1, time, density, alpha) {
    density = fallback(density, () => 0.55);
    alpha = fallback(alpha, () => 110);
    nvgStrokeColor(nvg, nvgRGBA(230, 244, 250, alpha));
    nvgStrokeWidth(nvg, 1.5);
    let count = Math.floor(w * 0.22);
    for (let i = 1, limit5 = count; i <= limit5; i += 1) {
      let seed = i * 97.13;
      if (Math.sin(seed * 1.7) * 0.5 + 0.5 < density) {
        let sp = 220 + modulo(i, 5) * 40;
        let x = modulo(i * 53.7, w + 60) - 30 + ox;
        let len = 10 + modulo(i, 3) * 4;
        let t = modulo(time * sp + i * 131, y1 - y0 + 80);
        let y = y0 + t - 40;
        let yy1 = Math.min(y + len, y1);
        if (yy1 > y0 + 10) {
          nvgBeginPath(nvg);
          nvgMoveTo(nvg, x - 2, y);
          nvgLineTo(nvg, x - len * 0.22 - 2, yy1);
          nvgStroke(nvg);
        }
      }
    }
  };
  Draw.Hotspot = function (list, x, y, w, h, fn, opts) {
    list[sizeOf(list) + 1] = { x: x, y: y, w: w, h: h, fn: fn, opts: fallback(opts, () => ({})) };
  };
  // 检查某点是否在矩形内（设计坐标）
  Draw.InRect = function (px, py, x, y, w, h) {
    return when(
      when(
        when(px >= x, () => px <= x + w),
        () => py >= y
      ),
      () => py <= y + h
    );
  };
  return Draw;
})();

modules['scenes.Lake'] = (function () {
  // 湖边：标题画面与挂机钓鱼
  let D = modules['game.Data'];
  let Game = modules['game.Game'];
  let Art = modules['game.Art'];
  let Draw = modules['ui.Draw'];
  let Sound = modules['game.Sound'];
  let C = D.C;
  let Lake = {};
  let [W, H] = [D.DESIGN_W, D.DESIGN_H];
  let WATER_Y = 268;
  let SHORE_Y = 700;
  let S = {
    phase: 'idle',
    t: 0,
    targetX: 150,
    targetY: 460,
    rodTipX: 300,
    rodTipY: 470,
    bobX: 0,
    bobY: 0,
    castFromX: 0,
    castFromY: 0,
    nextBite: 0,
    biteTimer: 0,
    autoTimer: 0,
    lastCatch: undefined,
    ripple: {},
    splash: {},
    autoFish: false
  };
  Lake.Init = function (app) {
    S.phase = 'idle';
    S.autoFish = false;
  };
  Lake.Enter = function (app) {
    S.phase = 'idle';
    S.t = 0;
    S.autoFish = false;
    S.lastCatch = undefined;
    S.ripple = {};
    S.splash = {};
    S.autoTimer = 0;
    S.t = 0;
  };
  function WeightedPick() {
    // 最后一格留给鱼。未见过瓶子时，先让一个不占格的漂流瓶上钩。
    let st = Game.state;
    if (st.tripNotes === 0 && st.bucket === D.BUCKET_CAP - 1) {
      return D.CATCH.msg_bottle;
    }
    function Weight(def) {
      if (def.kind === 'note' && st.tripNotes >= D.TRIP_BOTTLE_LIMIT) {
        return 0;
      }
      return fallback(def.weight, () => 1);
    }
    let total = 0;
    for (let ignored1 = 1, items1 = D.CATCH_ORDER; items1[ignored1] !== undefined; ignored1++) {
      let id = items1[ignored1];
      total = total + Weight(D.CATCH[id]);
    }
    let r = random() * total;
    for (let ignored2 = 1, items2 = D.CATCH_ORDER; items2[ignored2] !== undefined; ignored2++) {
      let id = items2[ignored2];
      r = r - Weight(D.CATCH[id]);
      if (r < 0) {
        return D.CATCH[id];
      }
    }
    return D.CATCH[D.CATCH_ORDER[1]];
  }
  // 抛竿 -----------------------------------------------------------------
  function RodTip() {
    return multi(296, 492);
  }
  Lake.Cast = function (app) {
    if (S.phase !== 'idle') {
      return;
    }
    if (Game.state.bucket >= D.BUCKET_CAP) {
      app.Toast('鱼篓装满啦，回家一趟吧！');
      return;
    }
    S.targetX = 70 + random() * 240;
    S.targetY = 360 + random() * 210;
    [S.castFromX, S.castFromY] = values(RodTip());
    S.t = 0;
    S.phase = 'cast';
    S.lastCatch = undefined;
    Sound.Play('ui_click', 0.35);
  };
  function AddRipple(x, y, strength) {
    append(S.ripple, { x: x, y: y, t: 0, max: 1.4, r: fallback(strength, () => 1) });
  }
  function AddSplash(x, y, n, color) {
    for (let i = 1, limit3 = fallback(n, () => 8); i <= limit3; i += 1) {
      let a = -Math.PI * (0.15 + random() * 0.7);
      let sp = 40 + random() * 70;
      append(S.splash, {
        x: x + (random() - 0.5) * 14,
        y: y,
        vx: Math.cos(a) * sp * 0.7,
        vy: Math.sin(a) * sp,
        life: 0.5 + random() * 0.25,
        max: 0.6,
        color: fallback(color, () => C.TEAL_L),
        size: 2 + Math.floor(random() * 3)
      });
    }
  }
  function ShowBottle(app, onClose) {
    Sound.Play('mc_bottle', 0.7);
    let index = modulo(Game.state.notes - 1, sizeOf(D.BOTTLE_NOTES)) + 1;
    app.OpenModal({ kind: 'note', text: D.BOTTLE_NOTES[index], onClose: onClose });
  }
  function ReturnHome(app) {
    let result = Game.StoreBucket();
    if (result.fishTotal > 0 || result.coins > 0) {
      app.pendingHomeResult = result;
    }
    app.GoScene('house');
  }
  function OnCatch(app) {
    let def = WeightedPick();
    S.phase = 'idle';
    S.t = 0;
    AddSplash(S.targetX, S.targetY, 10, C.TEAL_L);
    AddRipple(S.targetX, S.targetY, 1.6);
    let [ok, gain] = values(Game.AddCatch(def.id));
    if (!present(ok)) {
      app.Toast('鱼篓满了，回家吧');
      return;
    }
    S.lastCatch = { def: def, t: 0, gain: gain };
    if (def.kind === 'note') {
      ShowBottle(app);
      S.autoTimer = 0.4;
      return;
    }
    if (gain > 0) {
      Sound.Play('mc_coin', 0.6);
    } else {
      Sound.Play('mc_plop', 0.75);
      app.Toast(String('钓到了 ') + (String(def.name) + '！'), def.img);
    }
    S.autoTimer = 1.1;
    if (def.id === 'fish_jinli') {
      Sound.Play('mc_unlock', 0.45);
    }
  }
  Lake.Update = function (app, dt) {
    S.t = S.t + dt;
    let clicked = S.clickFlash;
    S.clickFlash = undefined;
    if (S.phase === 'cast') {
      S.t = S.t + 0;
      if (S.t >= 0.42) {
        S.phase = 'wait';
        S.t = 0;
        S.nextBite = 1.0 + random() * 1.9;
        AddRipple(S.targetX, S.targetY, 1.0);
        Sound.Play('mc_plop', 0.45);
      }
    } else if (S.phase === 'wait') {
      if (S.t >= S.nextBite) {
        S.phase = 'bite';
        S.t = 0;
        S.biteTimer = 1.25;
        AddRipple(S.targetX, S.targetY, 1.3);
        Sound.Play('ui_hover', 0.6);
      }
    } else if (S.phase === 'bite') {
      if (present(S.autoFish) && S.t >= 0.55) {
        OnCatch(app);
        return;
      }
      S.biteTimer = S.biteTimer - dt;
      if (S.biteTimer <= 0) {
        S.phase = 'idle';
        S.t = 0;
        AddRipple(S.targetX, S.targetY, 0.7);
        Sound.Play('ui_click', 0.3);
        S.autoTimer = 0.9;
      }
    } else if (S.phase === 'idle') {
      if (
        present(S.autoFish) &&
        S.autoTimer <= 0 &&
        !present(app.modal) &&
        Game.state.bucket < D.BUCKET_CAP
      ) {
        Lake.Cast(app);
      }
      S.autoTimer = S.autoTimer - dt;
    }
    if (present(S.lastCatch)) {
      S.lastCatch.t = S.lastCatch.t + dt;
      if (S.lastCatch.t > 2.2 && app.modal === undefined) {
        S.lastCatch = undefined;
      }
    }
    for (let i = sizeOf(S.ripple), limit4 = 1; i >= limit4; i += -1) {
      let r = S.ripple[i];
      r.t = r.t + dt;
      if (r.t >= r.max) {
        removeAt(S.ripple, i);
      }
    }
    for (let i = sizeOf(S.splash), limit5 = 1; i >= limit5; i += -1) {
      let p = S.splash[i];
      p.life = p.life - dt;
      p.x = p.x + p.vx * dt;
      p.y = p.y + p.vy * dt;
      p.vy = p.vy + 170 * dt;
      if (p.life <= 0) {
        removeAt(S.splash, i);
      }
    }
  };
  // 点击湖泊/画面时：钓鱼交互
  Lake.OnTap = function (app, dx, dy) {
    if (present(app.modal)) {
      return;
    }
    if (S.phase === 'idle') {
      Lake.Cast(app);
    } else if (S.phase === 'bite') {
      OnCatch(app);
    }
  };
  // 绘制 -----------------------------------------------------------------
  function DrawSky(nvg, t) {
    // 阴天渐变天空
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, 0, W, 320);
    nvgFillPaint(
      nvg,
      nvgLinearGradient(nvg, 0, 0, 0, 320, nvgRGBA(158, 198, 206, 255), nvgRGBA(226, 236, 222, 255))
    );
    nvgFill(nvg);
    // 云朵
    let clouds = {
      1: { x: 70, y: 96, s: 1.0 },
      2: { x: 300, y: 70, s: 0.8 },
      3: { x: 230, y: 150, s: 1.25 },
      4: { x: 110, y: 186, s: 0.7 }
    };
    for (let i = 1, items6 = clouds; items6[i] !== undefined; i++) {
      let c = items6[i];
      let x = modulo(c.x + t * (4 + i), W + 140) - 70;
      let y = c.y;
      let s = c.s;
      nvgBeginPath(nvg);
      nvgEllipse(nvg, x, y, 46 * s, 20 * s);
      nvgEllipse(nvg, x - 30 * s, y + 6 * s, 30 * s, 15 * s);
      nvgEllipse(nvg, x + 34 * s, y + 5 * s, 34 * s, 16 * s);
      nvgEllipse(nvg, x + 6 * s, y - 12 * s, 28 * s, 16 * s);
      nvgFillColor(nvg, nvgRGBA(246, 248, 238, 235));
      nvgFill(nvg);
    }
    // 远山
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, 0, 300);
    nvgLineTo(nvg, 0, 240);
    nvgLineTo(nvg, 60, 200);
    nvgLineTo(nvg, 120, 248);
    nvgLineTo(nvg, 190, 190);
    nvgLineTo(nvg, 260, 240);
    nvgLineTo(nvg, 330, 206);
    nvgLineTo(nvg, W, 246);
    nvgLineTo(nvg, W, 300);
    nvgClosePath(nvg);
    nvgFillColor(nvg, nvgRGBA(118, 158, 164, 255));
    nvgFill(nvg);
    // 近山
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, 0, 310);
    nvgLineTo(nvg, 0, 266);
    nvgLineTo(nvg, 80, 244);
    nvgLineTo(nvg, 170, 276);
    nvgLineTo(nvg, 250, 252);
    nvgLineTo(nvg, 340, 272);
    nvgLineTo(nvg, W, 258);
    nvgLineTo(nvg, W, 310);
    nvgClosePath(nvg);
    nvgFillColor(nvg, nvgRGBA(84, 134, 128, 255));
    nvgFill(nvg);
    // 岸边树丛剪影
    for (let i = 0, limit7 = 6; i <= limit7; i += 1) {
      let x = 20 + i * 66;
      nvgBeginPath(nvg);
      nvgEllipse(nvg, x, 300, 34, 22);
      nvgEllipse(nvg, x + 22, 306, 26, 18);
      nvgFillColor(nvg, nvgRGBA(62, 112, 104, 255));
      nvgFill(nvg);
    }
  }
  function DrawWater(nvg, t) {
    // 湖面
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, WATER_Y, W, SHORE_Y - WATER_Y + 20);
    nvgFillPaint(
      nvg,
      nvgLinearGradient(nvg, 0, WATER_Y, 0, SHORE_Y, nvgRGBA(176, 214, 206, 255), nvgRGBA(98, 164, 170, 255))
    );
    nvgFill(nvg);
    // 水面倒影光带
    for (let i = 0, limit8 = 9; i <= limit8; i += 1) {
      let y = WATER_Y + 18 + i * 44;
      let a = 28 + modulo(i, 3) * 14;
      nvgBeginPath(nvg);
      let x = modulo(i * 83 + t * (6 + modulo(i, 4)), W + 120) - 60;
      nvgRoundedRect(nvg, x, y, 120 - modulo(i, 4) * 16, 5, 2);
      nvgFillColor(nvg, nvgRGBA(236, 248, 240, a));
      nvgFill(nvg);
    }
    // 波纹点
    nvgFillColor(nvg, nvgRGBA(236, 248, 240, 70));
    for (let i = 0, limit9 = 46; i <= limit9; i += 1) {
      let x = modulo(i * 61.3 + Math.sin(t * 0.7 + i) * 10, W);
      let y = WATER_Y + 22 + modulo(i * 37, SHORE_Y - WATER_Y - 60);
      let wob = Math.sin(t * 1.6 + i * 0.9);
      if (wob > 0.2) {
        nvgBeginPath(nvg);
        nvgRect(nvg, x, y, 10 + modulo(i, 3) * 4, 2);
        nvgFill(nvg);
      }
    }
    // 湖面边缘线
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, WATER_Y - 3, W, 5);
    nvgFillColor(nvg, nvgRGBA(214, 236, 228, 255));
    nvgFill(nvg);
  }
  function DrawShore(nvg, t) {
    // 近岸草地与芦苇（底部）
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, SHORE_Y, W, H - SHORE_Y);
    nvgFillColor(nvg, nvgRGBA(132, 168, 122, 255));
    nvgFill(nvg);
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, 0, SHORE_Y + 12);
    nvgRect(nvg, 0, SHORE_Y + 8, W, 60);
    nvgFillColor(nvg, nvgRGBA(112, 150, 108, 255));
    nvgFill(nvg);
    // 芦苇
    for (let i = 0, limit10 = 13; i <= limit10; i += 1) {
      let x = 12 + i * 30 + modulo(i, 3) * 6;
      if (x > 20 && x < 370) {
        let sway = Math.sin(t * 1.4 + i * 1.3) * 4;
        nvgBeginPath(nvg);
        nvgMoveTo(nvg, x, SHORE_Y + 16);
        nvgLineTo(nvg, x + sway, SHORE_Y - 26 - modulo(i, 3) * 12);
        nvgStrokeColor(nvg, nvgRGBA(86, 126, 92, 255));
        nvgStrokeWidth(nvg, 3);
        nvgStroke(nvg);
        let topY = SHORE_Y - 26 - modulo(i, 3) * 12;
        nvgBeginPath(nvg);
        nvgRoundedRect(nvg, x + sway - 3, topY - 14, 7, 16, 3);
        nvgFillColor(nvg, nvgRGBA(160, 118, 84, 255));
        nvgFill(nvg);
      }
    }
  }
  // 绘制小芽（坐在木栈桥上，拿着钓竿）
  function DrawXiaoyaAndRod(nvg, app, t) {
    // 木栈桥
    let [deckX, deckY, deckW, deckH] = [234, 612, 168, 92];
    Draw.Rect(nvg, deckX + 4, deckY + 4, deckW, deckH, C.INK, 3);
    Draw.Rect(nvg, deckX, deckY, deckW, deckH, C.WOOD_D, 3);
    for (let i = 0, limit11 = 3; i <= limit11; i += 1) {
      Draw.Rect(nvg, deckX + 4, deckY + 5 + i * 21, deckW - 8, 17, C.WOOD, 2);
      Draw.Rect(nvg, deckX + 8, deckY + 7 + i * 21, deckW - 16, 3, C.WOOD_L, 1);
      Draw.Rect(nvg, deckX + 14 + i * 38, deckY + 12 + i * 21, 4, 4, C.WOOD_D, 0);
      Draw.Rect(nvg, deckX + deckW - 22 - i * 30, deckY + 12 + i * 21, 4, 4, C.WOOD_D, 0);
    }
    // 栈桥木桩
    for (
      let ignored3 = 1, items12 = { 1: deckX + 10, 2: deckX + deckW - 24 };
      items12[ignored3] !== undefined;
      ignored3++
    ) {
      let px = items12[ignored3];
      Draw.Rect(nvg, px, deckY + deckH - 6, 14, 34, C.INK, 2);
      Draw.Rect(nvg, px + 2, deckY + deckH - 4, 10, 30, C.WOOD_D, 1);
    }
    // 水边阴影
    Draw.Rect(nvg, deckX - 4, deckY + deckH + 22, deckW + 8, 8, { 1: 70, 2: 120, 3: 128, 4: 90 }, 4);
    // 小芽坐姿（脚垂在栈桥边）
    let [bx, feetY] = [322, 676];
    let bob = Math.sin(t * 2.1) * 1.5;
    // 影子
    nvgBeginPath(nvg);
    nvgEllipse(nvg, bx, feetY + 2, 30, 6);
    nvgFillColor(nvg, nvgRGBA(60, 44, 62, 70));
    nvgFill(nvg);
    Art.DrawFeet(nvg, 'Images/chars/xiaoya.png', bx, feetY + bob, 92, 120);
  }
  function DrawRodAndLine(nvg, app, t) {
    let [tipX, tipY] = values(RodTip());
    // 钓竿
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, 336, 604);
    nvgLineTo(nvg, tipX, tipY - 118);
    nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgStrokeWidth(nvg, 6);
    nvgLineCap(nvg, NVG_ROUND);
    nvgStroke(nvg);
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, 336, 604);
    nvgLineTo(nvg, tipX, tipY - 118);
    nvgStrokeColor(nvg, nvgRGBA(196, 146, 102, 255));
    nvgStrokeWidth(nvg, 3.5);
    nvgStroke(nvg);
    let [rx, ry] = [tipX, tipY - 116];
    // 浮标位置
    if (S.phase === 'idle') {
      // 空闲：线垂在竿边，浮标挂在靠岸处
      nvgBeginPath(nvg);
      nvgMoveTo(nvg, rx, ry);
      nvgLineTo(nvg, rx + 4, ry + 34);
      nvgStrokeColor(nvg, nvgRGBA(244, 246, 240, 220));
      nvgStrokeWidth(nvg, 1.6);
      nvgStroke(nvg);
      return;
    }
    let bx, by, inWater;
    if (S.phase === 'cast') {
      let p = Math.min(1, S.t / 0.42);
      bx = S.castFromX + (S.targetX - S.castFromX) * p;
      let baseY = S.castFromY + (S.targetY - S.castFromY) * p;
      by = baseY - Math.sin(p * Math.PI) * 120;
      inWater = false;
    } else {
      bx = S.targetX;
      let bob = Math.sin(t * 3.2) * 2;
      if (S.phase === 'bite') {
        bob = Math.sin(t * 26) * 4;
        by = S.targetY + 5 + bob;
      } else {
        by = S.targetY + 2 + bob;
      }
      inWater = true;
    }
    [S.bobX, S.bobY] = [bx, by];
    // 鱼线（略微下垂）
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, rx, ry);
    let midX = (rx + bx) / 2;
    let midY = (ry + by) / 2 + 26;
    nvgQuadTo(nvg, midX, midY, bx, by);
    nvgStrokeColor(nvg, nvgRGBA(244, 246, 240, 210));
    nvgStrokeWidth(nvg, 1.5);
    nvgStroke(nvg);
    // 水中的环形涟漪
    if (present(inWater)) {
      for (let ignored4 = 1, items13 = S.ripple; items13[ignored4] !== undefined; ignored4++) {
        let r = items13[ignored4];
        let p = r.t / r.max;
        let rad = 8 + p * 42 * r.r;
        let a = Math.floor((1 - p) * 150);
        nvgBeginPath(nvg);
        nvgEllipse(nvg, r.x, r.y, rad, rad * 0.38);
        nvgStrokeColor(nvg, nvgRGBA(240, 250, 244, a));
        nvgStrokeWidth(nvg, 2);
        nvgStroke(nvg);
      }
    }
    // 浮标（红白相间）
    if (present(inWater)) {
      // 水下影子
      nvgBeginPath(nvg);
      nvgEllipse(nvg, bx, by + 3, 8, 3);
      nvgFillColor(nvg, nvgRGBA(60, 100, 110, 80));
      nvgFill(nvg);
      Draw.Rect(nvg, bx - 4, by - 10, 8, 11, C.INK, 4);
      Draw.Rect(nvg, bx - 2.5, by - 11, 5, 6, { 1: 248, 2: 248, 3: 240, 4: 255 }, 2);
      Draw.Rect(nvg, bx - 2.5, by - 6, 5, 5, { 1: 234, 2: 108, 3: 96, 4: 255 }, 2);
    } else {
      Draw.Rect(nvg, bx - 4, by - 8, 8, 12, C.INK, 4);
      Draw.Rect(nvg, bx - 2.5, by - 9, 5, 6, { 1: 248, 2: 248, 3: 240, 4: 255 }, 2);
      Draw.Rect(nvg, bx - 2.5, by - 4, 5, 5, { 1: 234, 2: 108, 3: 96, 4: 255 }, 2);
    }
    // 咬钩提示
    if (S.phase === 'bite') {
      let bounce = Math.abs(Math.sin(t * 9)) * 6;
      let [ix, iy] = [bx, by - 36 - bounce];
      Draw.Rect(nvg, ix - 13, iy - 15, 26, 30, C.INK, 6);
      Draw.Rect(nvg, ix - 10, iy - 12, 20, 24, C.YELLOW, 4);
      Art.Text(nvg, '!', ix, iy, 22, C.INK, 'center', 'middle');
      Draw.Rect(nvg, ix - 3, iy - 30, 6, 12, C.INK, 2);
      Draw.Rect(nvg, ix - 1, iy - 28, 2, 8, C.YELLOW, 1);
    }
    // 水花
    for (let ignored5 = 1, items14 = S.splash; items14[ignored5] !== undefined; ignored5++) {
      let p = items14[ignored5];
      let a = Math.floor(Math.max(0, p.life / p.max) * 255);
      let c = p.color;
      nvgBeginPath(nvg);
      nvgRect(nvg, p.x, p.y, p.size, p.size);
      nvgFillColor(nvg, nvgRGBA(c[1], c[2], c[3], a));
      nvgFill(nvg);
    }
  }
  function DrawHud(nvg, app, t) {
    // 顶部：金币
    let coinW = 104;
    Draw.Rect(nvg, 14, 16, coinW, 40, C.INK, 20);
    Draw.Rect(nvg, 16, 14, coinW, 40, C.PAPER, 20);
    Art.Draw(nvg, 'Images/items/coin.png', 38, 34, 26, 26);
    Art.Text(nvg, String(Game.state.coins), 56, 35, 16, C.INK, 'left', 'middle');
    let last = S.lastCatch;
    if (present(last) && last.gain > 0 && last.t < 1.6) {
      let rise = Math.min(1, last.t / 0.35) * 8;
      Draw.Pill(nvg, 124, 28 - rise, 44, 28, C.YELLOW);
      Art.Text(nvg, String('+') + last.gain, 146, 42 - rise, 15, C.INK, 'center', 'middle');
    }
    // 顶部右侧：猫咪收藏
    let cats = Game.CatCount();
    let cw = 110;
    Draw.Rect(nvg, W - 14 - cw, 16, cw, 40, C.INK, 20);
    Draw.Rect(nvg, W - 16 - cw, 14, cw, 40, C.PAPER, 20);
    Art.Draw(nvg, 'Images/items/album.png', W - 16 - cw + 20, 34, 24, 24);
    Art.Text(
      nvg,
      String('猫咪 ') + (String(cats) + (String('/') + sizeOf(D.CATS))),
      W - 16 - cw + 36,
      35,
      14,
      C.INK,
      'left',
      'middle'
    );
    // 每趟上限只约束本次出钓，累计瓶数决定下一封信的内容。
    if (Game.state.notes > 0) {
      let label =
        String('本趟 ') +
        (String(Game.state.tripNotes) +
          (String('/') + (String(D.TRIP_BOTTLE_LIMIT) + (String('  ·  累计 ') + Game.state.notes))));
      let [nx, nw] = [14, 44 + Art.TextWidth(nvg, label, 13)];
      Draw.Rect(nvg, nx, 62, nw, 32, C.INK, 16);
      Draw.Rect(nvg, nx + 2, 60, nw, 32, C.PAPER, 16);
      Art.Draw(nvg, 'Images/items/msg_bottle.png', nx + 18, 76, 20, 20);
      Art.Text(nvg, label, nx + 32, 77, 13, C.INK, 'left', 'middle');
    }
    // 自动钓鱼开关
    let [ax, ay, aw, ah] = [W - 118, 62, 104, 32];
    Draw.Rect(nvg, ax, ay, aw, ah, C.INK, 16);
    Draw.Rect(
      nvg,
      ax + 2,
      ay - 2,
      aw,
      ah,
      fallback(
        when(S.autoFish, () => C.YELLOW),
        () => C.PAPER
      ),
      16
    );
    Draw.Rect(nvg, ax + 10, ay + 8, 16, 16, C.INK, 8);
    Draw.Rect(
      nvg,
      ax + 12,
      ay + 10,
      12,
      12,
      present(S.autoFish) ? { 1: 250, 2: 198, 3: 72, 4: 255 } : C.MUTED,
      6
    );
    Art.Text(nvg, '自动钓鱼', ax + 30, ay + 13, 12, C.INK, 'left', 'middle');
    app.Hot(ax, ay - 2, aw, ah, function () {
      S.autoFish = !present(S.autoFish);
      if (present(S.autoFish)) {
        S.autoTimer = 0.2;
        app.Toast('已开启自动钓鱼，挂机模式启动～');
      } else {
        app.Toast('已关闭自动钓鱼');
      }
      Sound.Play('ui_click', 0.5);
    });
  }
  function DrawBottomBar(nvg, app, t) {
    let y = 768;
    Draw.Rect(nvg, 0, y, W, H - y, C.INK, 0);
    Draw.Rect(nvg, 0, y + 3, W, H - y, C.PAPER, 0);
    Draw.Rect(nvg, 0, y + 3, W, 4, C.YELLOW_L, 0);
    // 鱼篓信息
    Art.Draw(nvg, 'Images/items/bucket.png', 38, y + 44, 46, 46);
    let count = Game.state.bucket;
    Art.Text(
      nvg,
      String('鱼篓 ') + (String(count) + (String('/') + D.BUCKET_CAP)),
      70,
      y + 32,
      15,
      C.INK,
      'left',
      'middle'
    );
    let tip;
    if (S.phase === 'bite') {
      tip = '咬钩啦！快点一下收竿！';
    } else if (S.phase === 'wait') {
      tip = '浮标在轻轻晃动……';
    } else if (count >= D.BUCKET_CAP) {
      tip = '鱼篓满了，回家吧';
    } else if (present(S.autoFish)) {
      tip = '小芽在自动钓鱼';
    } else {
      tip = '点湖面抛竿钓鱼';
    }
    Art.Text(nvg, tip, 70, y + 54, 12, C.INK_SOFT, 'left', 'middle');
    // 回家按钮
    let [bx, by, bw, bh] = [W - 124, y + 22, 108, 48];
    let pressed = when(app.pressed, () => app.pressed.key === 'home');
    Draw.Button(nvg, bx, by, bw, bh, '回家', {
      bg: fallback(
        when(count > 0, () => C.YELLOW),
        () => C.TEAL_L
      ),
      pressed: pressed,
      fontSize: 18
    });
    app.Hot(
      bx,
      by,
      bw,
      bh,
      function () {
        if (present(app.modal)) {
          return;
        }
        app.pressed = { key: 'home', t: 0 };
        Sound.Play('ui_click', 0.5);
        // 先停竿，避免自动钓鱼在读信或回家转场中再结算一次。
        [S.autoFish, S.phase, S.lastCatch] = [false, 'idle', undefined];
        if (Game.state.tripNotes === 0) {
          Game.AddCatch('msg_bottle');
          ShowBottle(app, function () {
            ReturnHome(app);
          });
        } else {
          ReturnHome(app);
        }
      },
      { pressKey: 'home' }
    );
  }
  Lake.Draw = function (app, nvg) {
    let t = app.t;
    // 天空 / 湖面 / 岸边
    DrawSky(nvg, t);
    DrawWater(nvg, t);
    DrawShore(nvg, t);
    // 点击湖面的热区（放在背景之上、UI 之下）
    let modalOpen = app.modal !== undefined;
    if (!present(modalOpen)) {
      app.Hot(
        0,
        250,
        W,
        540,
        function () {
          Lake.OnTap(app, 0, 0);
        },
        { cursor: 'pointer' }
      );
    }
    DrawRodAndLine(nvg, app, t);
    DrawXiaoyaAndRod(nvg, app, t);
    // 雨丝
    Draw.Rain(nvg, 0, 0, W, 0, 700, t, 0.6, 95);
    // 最近钓到一个的展示
    if (present(S.lastCatch)) {
      let def = S.lastCatch.def;
      let lt = S.lastCatch.t;
      let a = Math.min(1, lt / 0.15) * Math.min(1, Math.max(0, (2.0 - lt) / 0.3));
      let cy = 320 - Math.min(1, lt / 0.25) * 24;
      nvgSave(nvg);
      nvgGlobalAlpha(nvg, a);
      Draw.Rect(nvg, W / 2 - 118, cy - 42, 236, 84, C.INK, 12);
      Draw.Rect(nvg, W / 2 - 116, cy - 44, 236, 84, C.PAPER, 12);
      Art.Draw(nvg, def.img, W / 2 - 78, cy, 52, 52);
      Art.Text(nvg, def.name, W / 2 - 44, cy - 12, 20, C.INK, 'left', 'middle');
      let sub = '已放进鱼篓';
      if (def.kind === 'trash') {
        sub = String('已卖出，金币 +') + S.lastCatch.gain;
      } else if (def.kind === 'note') {
        sub = '读完后放回湖里';
      } else if (!present(def.keep)) {
        sub = String('回家自动卖出 ') + (String(def.price) + ' 币');
      }
      Art.Text(nvg, sub, W / 2 - 44, cy + 14, 12, C.INK_SOFT, 'left', 'middle');
      nvgRestore(nvg);
    }
    // 底部栏与 HUD
    DrawHud(nvg, app, t);
    DrawBottomBar(nvg, app, t);
    // 视觉可交互提示：水面闪点
    if (S.phase === 'idle' && !present(modalOpen) && !present(S.autoFish)) {
      let pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      nvgBeginPath(nvg);
      nvgEllipse(nvg, 180, 560, 60 + pulse * 8, 22 + pulse * 4);
      nvgStrokeColor(nvg, nvgRGBA(255, 255, 255, Math.floor(40 + pulse * 50)));
      nvgStrokeWidth(nvg, 2);
      nvgStroke(nvg);
    }
  };
  // 标题画面 -------------------------------------------------------------
  Lake.DrawTitle = function (app, nvg) {
    let t = app.t;
    // 复用湖边背景
    DrawSky(nvg, t);
    DrawWater(nvg, t);
    DrawShore(nvg, t);
    DrawXiaoyaAndRod(nvg, app, t);
    Draw.Rain(nvg, 0, 0, W, 0, 720, t, 0.6, 95);
    // 标题牌
    let cx = W / 2;
    nvgSave(nvg);
    let bob = Math.sin(t * 1.3) * 4;
    // 阴影
    Draw.Rect(nvg, cx - 132, 74 + bob, 268, 176, C.INK, 10);
    Draw.Rect(nvg, cx - 136, 68 + bob, 268, 176, C.PAPER, 10);
    Draw.Rect(nvg, cx - 128, 76 + bob, 252, 160, C.WALL, 6);
    // 四角小装饰
    for (
      let ignored6 = 1,
        items15 = {
          1: { 1: -124, 2: 80 },
          2: { 1: 116, 2: 80 },
          3: { 1: -124, 2: 220 },
          4: { 1: 116, 2: 220 }
        };
      items15[ignored6] !== undefined;
      ignored6++
    ) {
      let p = items15[ignored6];
      Draw.Rect(nvg, cx + p[1], p[2] + bob, 8, 8, C.YELLOW_D, 0);
    }
    Art.Text(nvg, D.GAME_TITLE, cx, 124 + bob, 52, C.INK, 'center', 'middle');
    Art.Text(nvg, '湖边钓鱼 · 布置猫屋 · 拍照收集', cx, 168 + bob, 13, C.INK_SOFT, 'center', 'middle');
    let heads = { 1: 'daju', 2: 'momo', 3: 'huahua', 4: 'xuetuan' };
    for (let i = 1, items16 = heads; items16[i] !== undefined; i++) {
      let id = items16[i];
      Art.Draw(
        nvg,
        String('Images/cats/') + (String(id) + '_head.png'),
        cx + (i - 2.5) * 52,
        208 + bob,
        40,
        40
      );
    }
    nvgRestore(nvg);
    // 开始按钮
    let [bw, bh] = [200, 58];
    let [bx, by] = [cx - bw / 2, 420];
    let pressed = when(app.pressed, () => app.pressed.key === 'start');
    Draw.Button(nvg, bx, by, bw, bh, '开始游戏', { bg: C.YELLOW, fontSize: 22, pressed: pressed, radius: 6 });
    app.Hot(bx, by, bw, bh, app.StartGame, { pressKey: 'start', tag: 'title_start' });
    // 重新开始（小字）
    let [rx, ry] = [cx - 60, 500];
    Draw.Rect(nvg, rx, ry + 2, 120, 30, { 1: 60, 2: 48, 3: 66, 4: 170 }, 15);
    Art.Text(nvg, '重新开始', cx, ry + 17, 13, C.PAPER, 'center', 'middle');
    app.Hot(rx, ry, 120, 30, function () {
      app.OpenModal({ kind: 'confirmReset' });
    });
    Draw.Rect(nvg, cx - 108, 676, 216, 46, { 1: 60, 2: 48, 3: 66, 4: 140 }, 10);
    Art.Text(nvg, '小芽在雾湖边等猫来', cx, 690, 13, C.PAPER, 'center', 'middle');
    Art.Text(
      nvg,
      'v1.0 · 治愈系像素放置',
      cx,
      710,
      11,
      { 1: 255, 2: 246, 3: 224, 4: 200 },
      'center',
      'middle'
    );
    // 版本角标：已收集信息
    if (Game.CatCount() > 0 || Game.MomentCount() > 0) {
      let y = 572;
      Draw.Rect(nvg, cx - 112, y + 2, 224, 38, C.INK, 19);
      Draw.Rect(nvg, cx - 110, y, 224, 38, C.PAPER, 19);
      Art.Text(
        nvg,
        String('已收集 ') +
          (String(Game.CatCount()) +
            (String('/') +
              (String(sizeOf(D.CATS)) +
                (String(' 只猫 · ') +
                  (String(Game.MomentCount()) + (String('/') + (String(D.TotalMoments()) + ' 张回忆'))))))),
        cx,
        y + 19,
        12,
        C.INK,
        'center',
        'middle'
      );
    }
  };
  Lake.State = S;
  return Lake;
})();

modules['scenes.House'] = (function () {
  // 猫屋：布置的家具、流浪猫的日常与拍照
  let D = modules['game.Data'];
  let Game = modules['game.Game'];
  let Art = modules['game.Art'];
  let Draw = modules['ui.Draw'];
  let Sound = modules['game.Sound'];
  let C = D.C;
  let House = {};
  let [W, H] = [D.DESIGN_W, D.DESIGN_H];
  let NAV_Y = D.ROOM_NAV_Y;
  let ROOM_FLOOR_Y = D.ROOM_FLOOR_Y;
  let HINT_DURATION = 5;
  // 场景状态
  let S = {
    hintLeft: 0,
    cats: {},
    photo: { active: false, focusId: undefined, flash: 0, shutterT: 0 },
    smooth: { active: false, moment: undefined, cat: undefined, t: 0, saved: false },
    particles: {},
    drag: undefined
  };
  House.Init = function (app) {};
  function CatHomePos(id) {
    // 让猫分散在地板前后，给靠前的食盆留出点击空间。
    if (id === 'momo') {
      // 让猫分散在地板前后，给靠前的食盆留出点击空间。
      return multi(270, 600);
    }
    if (id === 'huahua') {
      return multi(52, 563);
    }
    if (id === 'xuetuan') {
      return multi(160, ROOM_FLOOR_Y + 60);
    }
    if (id === 'daimao') {
      return multi(192, 630);
    }
    if (id === 'nuomi') {
      return multi(315, ROOM_FLOOR_Y + 80);
    }
    return multi(111, 620);
  }
  function AddCat(cat) {
    let [x, y] = values(CatHomePos(cat.id));
    S.cats[cat.id] = {
      catId: cat.id,
      x: x,
      y: y,
      tx: x,
      ty: y,
      behavior: 'sit',
      arrived: true,
      timer: 0.8 + random() * 2.2,
      flip: false
    };
  }
  House.Enter = function (app) {
    S.drag = undefined;
    S.hintLeft = HINT_DURATION;
    S.cats = {};
    S.photo = { active: false, focusId: undefined, flash: 0, shutterT: 0 };
    S.smooth = { active: false, moment: undefined, cat: undefined, t: 0, saved: false };
    S.particles = {};
    Game.CheckArrivals();
    for (let ignored1 = 1, items1 = D.CATS; items1[ignored1] !== undefined; ignored1++) {
      let cat = items1[ignored1];
      if (present(Game.CatDiscovered(cat.id))) {
        AddCat(cat);
      }
    }
  };
  House.GetFurniturePosition = function (slot) {
    let drag = S.drag;
    if (present(drag) && slot === drag.slot) {
      return multi(drag.x, drag.y);
    }
    return Game.GetPlacedPosition(slot);
  };
  // 先按这只猫的每条回忆筛选，再在合适的摆件中优先选择空闲、较近的一件。
  function FindTargets(cat, st) {
    let occupied = {};
    for (let [ignored2, other] of pairs(S.cats)) {
      if (other !== st && present(other.targetSlot)) {
        occupied[other.targetSlot] = true;
      }
    }
    let [targets, scores] = [{}, {}];
    for (let ignored3 = 1, items2 = Game.PlacedList(); items2[ignored3] !== undefined; ignored3++) {
      let entry = items2[ignored3];
      let slot = entry.slot;
      let [x, y] = values(House.GetFurniturePosition(slot));
      let score = Math.pow(x - st.x, 2) + Math.pow(y - st.y, 2);
      if (present(occupied[slot])) {
        score = score + W * W + H * H;
      }
      for (let ignored4 = 1, items3 = cat.moments; items3[ignored4] !== undefined; ignored4++) {
        let m = items3[ignored4];
        let rule = m.rule;
        if (
          present(Game.MatchesFurniture(rule, entry.item)) &&
          (!present(rule.food) || present(Game.MomentFood(slot, rule.food))) &&
          (!present(scores[m.key]) || score < scores[m.key])
        ) {
          [targets[m.key], scores[m.key]] = [slot, score];
        }
      }
    }
    return targets;
  }
  function PickBehavior(cat, targets, previous) {
    // 优先尝试还没拍过的进食回忆，同时保证普通干饭和吃鱼都有机会出现。
    let meal = when(targets.eat, () => !present(Game.HasMoment(cat.id, 'eat')));
    let fish = when(targets.fish_eat, () => !present(Game.HasMoment(cat.id, 'fish_eat')));
    if (present(fish) && (!present(meal) || previous !== 'fish_eat')) {
      return 'fish_eat';
    }
    if (present(meal)) {
      return 'eat';
    }
    if (present(targets.fish_eat) && random() < 0.65) {
      return 'fish_eat';
    }
    let [candidates, fresh] = [{}, {}];
    for (let ignored5 = 1, items4 = cat.moments; items4[ignored5] !== undefined; ignored5++) {
      let m = items4[ignored5];
      if (!present(m.rule) || present(m.rule.spot) || present(targets[m.key])) {
        candidates[sizeOf(candidates) + 1] = m.key;
        if (!present(Game.HasMoment(cat.id, m.key))) {
          fresh[sizeOf(fresh) + 1] = m.key;
        }
      }
    }
    if (sizeOf(candidates) === 0) {
      return 'sit';
    }
    if (sizeOf(fresh) > 0 && random() < 0.55) {
      return fresh[random(sizeOf(fresh))];
    }
    return candidates[random(sizeOf(candidates))];
  }
  // 目标相对家具的实际锚点计算，脚底留在画面内，猫吃饭时朝向碗。
  function AimAtFurniture(st, item, x, y) {
    let [w, h] = values(D.FurnitureSize(item));
    let [tx, ty] = [x, y];
    if (item.slot === 'bed') {
      ty = y - h * 0.22;
    } else if (item.slot === 'tower') {
      // 跳台高度从底边起算，扑跳精灵脚下有 12 像素透明留白。
      ty = y - item.perchHeight + 12;
    } else if (item.id === 'decor_rug') {
      ty = y - h * 0.28;
    } else if (item.id === 'decor_wind') {
      // 风铃挂在窗上，猫留在窗下的地板上。
      ty = ROOM_FLOOR_Y + 46;
    } else {
      let side = fallback(
        when(st.x < x, () => -1),
        () => 1
      );
      let gap = item.slot === 'bowl' ? 23 : w * 0.5 + 16;
      if (x + side * gap < 42 || x + side * gap > W - 42) {
        side = -side;
      }
      [tx, ty] = [x + side * gap, y + 4];
    }
    [st.anchorX, st.anchorY] = [x, y];
    [st.tx, st.ty] = [Math.max(42, Math.min(W - 42, tx)), ty];
    [st.arrived, st.bubbleT] = [false, 0];
  }
  function PickTarget(cat, st) {
    let targets = FindTargets(cat, st);
    let behavior = PickBehavior(
      cat,
      targets,
      when(st.ate, () => st.behavior)
    );
    st.behavior = behavior;
    let moment = first(D.FindMoment(cat.id, behavior));
    let rule = when(moment, () => moment.rule);
    st.targetSlot = targets[behavior];
    st.targetId = when(st.targetSlot, () => Game.PlacedId(st.targetSlot));
    [st.arrived, st.ate, st.bubbleT] = [false, false, 0];
    [st.lastEatenFishId, st.starsT] = [undefined, undefined];
    [st.anchorX, st.anchorY] = [undefined, undefined];
    if (present(st.targetSlot)) {
      AimAtFurniture(st, Game.PlacedItem(st.targetSlot), ...House.GetFurniturePosition(st.targetSlot));
    } else if (present(rule) && present(rule.spot)) {
      [st.tx, st.ty] = [rule.spot.x, rule.spot.y];
    } else if (behavior === 'walk') {
      [st.tx, st.ty] = [random(60, W - 60), random(ROOM_FLOOR_Y + 36, NAV_Y - 50)];
    } else if (behavior === 'groom') {
      [st.tx, st.ty] = [random(95, W - 95), random(ROOM_FLOOR_Y + 60, NAV_Y - 80)];
    } else {
      [st.tx, st.ty] = [random(80, W - 80), random(ROOM_FLOOR_Y + 40, NAV_Y - 60)];
    }
  }
  function AddStar(x, y) {
    append(S.particles, {
      x: x + (random() - 0.5) * 22,
      y: y - 44,
      vy: -38 - random() * 22,
      life: 1.0,
      max: 1.0,
      kind: 'star'
    });
  }
  function UpdateBehavior(app, cat, st, dt) {
    let slot = st.targetSlot;
    let foodId;
    if (present(slot)) {
      let item = Game.PlacedItem(slot);
      let moment = first(D.FindMoment(cat.id, st.behavior));
      let rule = when(moment, () => moment.rule);
      if (!present(Game.MatchesFurniture(rule, item)) || st.targetId !== item.id) {
        PickTarget(cat, st);
        return;
      }
      if (present(rule.food) && !present(st.ate)) {
        foodId = Game.MomentFood(slot, rule.food);
        if (!present(foodId)) {
          PickTarget(cat, st);
          return;
        }
      }
      let [x, y] = values(House.GetFurniturePosition(slot));
      if (x !== st.anchorX || y !== st.anchorY) {
        if (present(st.ate)) {
          PickTarget(cat, st);
          return;
        }
        AimAtFurniture(st, item, x, y);
      }
    }
    if (!present(st.arrived)) {
      let [dx, dy] = [st.tx - st.x, st.ty - st.y];
      let dist = Math.sqrt(dx * dx + dy * dy);
      let step = 46 * dt;
      if (dist <= Math.max(1, step)) {
        [st.x, st.y] = [st.tx, st.ty];
        st.arrived = true;
        if (present(st.anchorX)) {
          st.flip = st.x < st.anchorX;
        }
        st.timer = 3.2 + random() * 3.0;
        [st.bubbleT, st.eatDelay] = [0.2, 0.35];
      } else {
        st.x = st.x + (dx / dist) * step;
        st.y = st.y + (dy / dist) * step;
        st.flip = dx > 0;
      }
      return;
    }
    st.timer = st.timer - dt;
    st.bubbleT = fallback(st.bubbleT, () => 0) - dt;
    if (present(foodId) && !(present(S.drag) && S.drag.slot === slot)) {
      st.eatDelay = st.eatDelay - dt;
      if (st.eatDelay <= 0) {
        let [ok, eatenId] = values(Game.ConsumeFishFromBowl(foodId, slot));
        if (present(ok) && present(eatenId)) {
          st.ate = true;
          st.lastEatenFishId = eatenId;
          AddStar(st.x, st.y);
          AddStar(st.x + 10, st.y - 4);
          Sound.Play('mc_meow', 0.35);
          st.starsT = 0.95;
          if (st.behavior === 'fish_eat' && !present(Game.HasMoment(cat.id, 'fish_eat'))) {
            app.Toast(String(cat.name) + '正开心地吃鱼！快按【拍照】记录这个瞬间。');
          } else {
            app.Toast(String(cat.name) + '吃得好开心！');
          }
        } else {
          st.timer = 0;
        }
      }
    }
    if (st.timer <= 0) {
      PickTarget(cat, st);
    }
  }
  // 每次进屋只计一次，回家结算、拍照等遮挡提示时暂停倒计时。
  function HintVisible(app) {
    return when(
      when(
        when(
          when(S.hintLeft > 0, () => !present(app.modal)),
          () => !present(S.photo.active)
        ),
        () => !present(S.smooth.active)
      ),
      () =>
        fallback(
          sizeOf(Game.state.firstArrival) < sizeOf(D.CATS),
          () => Game.MomentCount() < D.TotalMoments()
        )
    );
  }
  House.Update = function (app, dt) {
    if (present(HintVisible(app))) {
      S.hintLeft = Math.max(0, S.hintLeft - dt);
    }
    // 粒子
    for (let i = sizeOf(S.particles), limit5 = 1; i >= limit5; i += -1) {
      let p = S.particles[i];
      p.life = p.life - dt;
      p.y = p.y + p.vy * dt;
      if (p.life <= 0) {
        removeAt(S.particles, i);
      }
    }
    S.photo.flash = Math.max(0, S.photo.flash - dt * 3);
    S.photo.shutterT = Math.max(0, S.photo.shutterT - dt);
    S.smooth.t = S.smooth.t + dt;
    // 猫咪更新
    for (let ignored6 = 1, items6 = D.CATS; items6[ignored6] !== undefined; ignored6++) {
      let cat = items6[ignored6];
      let st = S.cats[cat.id];
      if (!present(st) && present(Game.CatDiscovered(cat.id))) {
        AddCat(cat);
        st = S.cats[cat.id];
      }
      if (present(st)) {
        UpdateBehavior(app, cat, st, dt);
        if (present(st.starsT) && st.starsT > 0) {
          st.starsT = Math.max(0, st.starsT - dt);
        }
      }
    }
  };
  // 绘制房间背景 ---------------------------------------------------------
  function DrawRoom(nvg, app, t) {
    // 房间背景层
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, 0, W, ROOM_FLOOR_Y);
    nvgFillPaint(
      nvg,
      nvgLinearGradient(nvg, 0, 0, 0, ROOM_FLOOR_Y, nvgRGBA(255, 242, 222, 255), nvgRGBA(250, 226, 190, 255))
    );
    nvgFill(nvg);
    // 墙纸条纹（竖纹）
    for (let i = 0, limit7 = 19; i <= limit7; i += 1) {
      let x = i * 22;
      Draw.Rect(nvg, x, 0, 8, ROOM_FLOOR_Y, { 1: 255, 2: 248, 3: 234, 4: 130 });
    }
    // 墙裙
    Draw.Rect(nvg, 0, ROOM_FLOOR_Y - 46, W, 46, { 1: 236, 2: 200, 3: 158, 4: 255 });
    Draw.Rect(nvg, 0, ROOM_FLOOR_Y - 48, W, 5, C.WOOD_D);
    for (let i = 0, limit8 = 12; i <= limit8; i += 1) {
      Draw.Rect(nvg, 8 + i * 32, ROOM_FLOOR_Y - 40, 3, 34, { 1: 214, 2: 174, 3: 130, 4: 255 });
    }
    // 地板
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, ROOM_FLOOR_Y, W, H - ROOM_FLOOR_Y);
    nvgFillPaint(
      nvg,
      nvgLinearGradient(nvg, 0, ROOM_FLOOR_Y, 0, H, nvgRGBA(234, 190, 138, 255), nvgRGBA(214, 164, 114, 255))
    );
    nvgFill(nvg);
    // 交错铺满墙脚到操作栏之间的木地板。
    for (let row = 0, limit9 = Math.floor((NAV_Y - ROOM_FLOOR_Y - 8) / 44); row <= limit9; row += 1) {
      let y = ROOM_FLOOR_Y + row * 44 + 8;
      Draw.Rect(nvg, 0, y, W, 2, { 1: 196, 2: 146, 3: 102, 4: 160 });
      for (let x = 20 + modulo(row, 2) * 48, limit10 = W; x <= limit10; x += 96) {
        Draw.Rect(nvg, x, y + 2, 2, 42, { 1: 196, 2: 146, 3: 102, 4: 110 });
      }
    }
    // 踢脚线阴影
    Draw.Rect(nvg, 0, ROOM_FLOOR_Y, W, 4, { 1: 160, 2: 116, 3: 84, 4: 150 });
    // 窗户（右上）
    let [wx, wy, ww, wh] = [D.WINDOW.x, D.WINDOW.y, D.WINDOW.w, D.WINDOW.h];
    Draw.Rect(nvg, wx - 6, wy - 6, ww + 12, wh + 12, C.INK, 4);
    Draw.Rect(nvg, wx - 4, wy - 4, ww + 8, wh + 8, C.WOOD_L, 2);
    // 窗外：雨天的天空
    nvgBeginPath(nvg);
    nvgRect(nvg, wx, wy, ww, wh);
    nvgFillPaint(
      nvg,
      nvgLinearGradient(nvg, 0, wy, 0, wy + wh, nvgRGBA(176, 214, 222, 255), nvgRGBA(224, 238, 228, 255))
    );
    nvgFill(nvg);
    // 窗外远山与湖
    nvgBeginPath(nvg);
    nvgMoveTo(nvg, wx, wy + wh);
    nvgLineTo(nvg, wx, wy + 78);
    nvgLineTo(nvg, wx + 34, wy + 52);
    nvgLineTo(nvg, wx + 70, wy + 82);
    nvgLineTo(nvg, wx + 100, wy + 60);
    nvgLineTo(nvg, wx + ww, wy + 84);
    nvgLineTo(nvg, wx + ww, wy + wh);
    nvgClosePath(nvg);
    nvgFillColor(nvg, nvgRGBA(116, 162, 156, 255));
    nvgFill(nvg);
    Draw.Rect(nvg, wx, wy + 96, ww, wh - 96, { 1: 150, 2: 196, 3: 194, 4: 255 });
    // 窗格
    Draw.Rect(nvg, wx + ww / 2 - 3, wy, 6, wh, C.WOOD_L);
    Draw.Rect(nvg, wx, wy + wh / 2 - 3, ww, 6, C.WOOD_L);
    Draw.Rect(nvg, wx + ww / 2 - 1, wy, 2, wh, C.WOOD_D);
    Draw.Rect(nvg, wx, wy + wh / 2 - 1, ww, 2, C.WOOD_D);
    // 窗台上的雨
    // 窗框
    nvgBeginPath(nvg);
    nvgRect(nvg, wx, wy, ww, wh);
    nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgStrokeWidth(nvg, 3);
    nvgStroke(nvg);
    // 窗帘
    Draw.Rect(nvg, wx - 18, wy - 12, 22, wh + 22, C.CORAL, 4);
    Draw.Rect(nvg, wx + ww - 4, wy - 12, 22, wh + 22, C.CORAL, 4);
    Draw.Rect(nvg, wx - 10, wy - 2, 4, wh, { 1: 248, 2: 156, 3: 138, 4: 255 });
    Draw.Rect(nvg, wx + ww + 4, wy - 2, 4, wh, { 1: 248, 2: 156, 3: 138, 4: 255 });
    Draw.Rect(nvg, wx - 22, wy - 16, ww + 44, 6, C.WOOD_D, 3);
    // 挂上墙饰时先收起默认小画，给玩家留出整面墙。
    if (Game.PlacedCount('decor_lamp') === 0) {
      let [px, py, pw, ph] = [42, 132, 88, 78];
      Draw.Rect(nvg, px - 4, py - 4, pw + 8, ph + 8, C.INK, 3);
      Draw.Rect(nvg, px - 2, py - 2, pw + 4, ph + 4, C.WOOD_L, 2);
      Draw.Rect(nvg, px, py, pw, ph, { 1: 214, 2: 232, 3: 226, 4: 255 });
      Art.Draw(nvg, 'Images/items/fish_li.png', px + 44, py + 36, 46, 46);
      nvgBeginPath(nvg);
      nvgRect(nvg, px, py, pw, ph);
      nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
      nvgStrokeWidth(nvg, 2);
      nvgStroke(nvg);
    }
    // 窗外雨丝
    Draw.Rain(nvg, 0, 0, W, 0, 100, t, 0.0, 0);
  }
  // 地毯在家具下方。命中测试和绘制共用同一个层次规则。
  function FurnitureDepth(item, y) {
    return fallback(
      when(item.id === 'decor_rug', () => y - H),
      () => y
    );
  }
  function FurnitureAnchorY(item) {
    return item.id === 'decor_wind' ? 0 : 1;
  }
  House.HitFurniture = function (x, y) {
    let [bestSlot, bestDepth] = [undefined, -Infinity];
    for (let ignored7 = 1, items11 = Game.PlacedList(); items11[ignored7] !== undefined; ignored7++) {
      let entry = items11[ignored7];
      let item = entry.item;
      let [px, py] = values(House.GetFurniturePosition(entry.slot));
      let [w, h] = values(D.FurnitureSize(item));
      let top = py - h * FurnitureAnchorY(item);
      if (Math.abs(x - px) <= w / 2 && y >= top && y <= top + h) {
        let depth = FurnitureDepth(item, py);
        // 同高时后绘制的家具在上层，优先响应点击。
        if (depth >= bestDepth) {
          // 同高时后绘制的家具在上层，优先响应点击。
          [bestSlot, bestDepth] = [entry.slot, depth];
        }
      }
    }
    return bestSlot;
  };
  House.BeginFurnitureDrag = function (slot, downX, downY) {
    let item = Game.PlacedItem(slot);
    if (!present(item)) {
      return false;
    }
    let [x, y] = values(Game.GetPlacedPosition(slot));
    S.drag = {
      slot: slot,
      item: item,
      x: x,
      y: y,
      startX: x,
      startY: y,
      downX: fallback(downX, () => x),
      downY: fallback(downY, () => y),
      moved: false
    };
    return multi(true, x, y);
  };
  House.UpdateFurnitureDrag = function (x, y) {
    let drag = S.drag;
    if (!present(drag)) {
      return;
    }
    let [dx, dy] = [x - drag.downX, y - drag.downY];
    if (!present(drag.moved) && dx * dx + dy * dy <= 36) {
      return;
    }
    drag.moved = true;
    // 底栏按手指的实际触点命中，风铃的挂点仍只沿窗户上沿移动。
    drag.overCabinet = when(
      when(
        when(x >= 0, () => x <= W),
        () => y >= NAV_Y
      ),
      () => y <= H
    );
    [drag.x, drag.y] = values(D.ClampFurniturePosition(drag.item, drag.startX + dx, drag.startY + dy));
  };
  House.EndFurnitureDrag = function (x, y) {
    let drag = S.drag;
    if (!present(drag)) {
      return false;
    }
    // 快速拖动时，松手位置可能与最后一次移动事件不同。
    if (present(x) && present(y)) {
      // 快速拖动时，松手位置可能与最后一次移动事件不同。
      House.UpdateFurnitureDrag(x, y);
    }
    S.drag = undefined;
    if (!present(drag.moved)) {
      return false;
    }
    if (present(drag.overCabinet)) {
      let [ok, msg] = values(Game.Unplace(drag.slot));
      if (present(ok)) {
        Sound.Play('ui_click', 0.4);
      }
      return multi(true, msg);
    }
    if (
      (drag.x !== drag.startX || drag.y !== drag.startY) &&
      present(Game.SetPlacedPosition(drag.slot, drag.x, drag.y))
    ) {
      return multi(true, '装饰位置已保存');
    }
    // 拖出又拖回原位仍算一次拖动，避免误开食盆或点到猫。
    return true;
  };
  House.CancelFurnitureDrag = function () {
    S.drag = undefined;
  };
  function DrawFurnitureEntry(nvg, entity, t) {
    let [item, x, y] = [entity.item, entity.x, entity.anchorY];
    let [w, h] = values(D.FurnitureSize(item));
    let rotation;
    if (item.id === 'decor_wind') {
      rotation = Math.sin(t * 1.8) * 0.06;
    } else if (!present(item.wall) && item.id !== 'decor_rug') {
      nvgBeginPath(nvg);
      nvgEllipse(nvg, x, y - 2, Math.max(12, w * 0.2), Math.max(3, h * 0.04));
      nvgFillColor(nvg, nvgRGBA(90, 66, 60, 60));
      nvgFill(nvg);
    }
    Draw.Furniture(nvg, item, x, y, w, h, { ax: 0.5, ay: FurnitureAnchorY(item), rotate: rotation, time: t });
    if (item.slot === 'bowl') {
      let count = Game.BowlFishCount(entity.slot);
      if (count > 0) {
        let [bx, by] = [x + w / 2 - 10, y - h + 6];
        Draw.Rect(nvg, bx - 10, by - 9, 20, 19, C.INK, 9);
        Draw.Rect(nvg, bx - 8, by - 7, 16, 15, C.YELLOW, 7);
        Art.Text(nvg, String(count), bx, by, 11, C.INK, 'center', 'middle');
      }
    }
  }
  function VisibleBehavior(st) {
    if (!present(st.arrived)) {
      return 'walk';
    }
    if ((st.behavior === 'fish_eat' || st.behavior === 'eat') && !present(st.ate)) {
      return 'sit';
    }
    return st.behavior;
  }
  // 头顶提示、点猫提示、取景框与实际快门共用同一判定。
  function CurrentMoment(cat, st) {
    if (present(S.drag) && S.drag.slot === st.targetSlot) {
      return undefined;
    }
    return Game.ActiveMoment(cat.id, st);
  }
  // 绘制猫咪 -------------------------------------------------------------
  function CatSpritePath(catId, behavior) {
    let sp = fallback(D.MOMENT_SPRITE[behavior], () => behavior);
    return String('Images/cats/') + (String(catId) + (String('_') + (String(sp) + '.png')));
  }
  function BehaviorLabel(behavior) {
    return fallback(D.BEHAVIOR_NAME[behavior], () => behavior);
  }
  function DrawCatBody(nvg, app, cat, st, t) {
    let bob = fallback(
      when(st.arrived, () => Math.sin(t * 2.4 + st.x * 0.05) * 1.5),
      () => Math.abs(Math.sin(t * 10)) * 2
    );
    // 影子贴着身体，避免盖住软垫滚边或跳台正面。
    let sleeping = when(st.arrived, () => st.behavior === 'sleep');
    let climbing = when(st.arrived, () => st.behavior === 'climb');
    let shadowY = fallback(
      fallback(
        when(climbing, () => -11),
        () => when(sleeping, () => -9)
      ),
      () => 1
    );
    nvgBeginPath(nvg);
    nvgEllipse(nvg, st.x, st.y + shadowY, 24, present(sleeping) || present(climbing) ? 3 : 6);
    nvgFillColor(nvg, nvgRGBA(90, 66, 60, 70));
    nvgFill(nvg);
    nvgSave(nvg);
    if (st.behavior === 'groom' && present(st.arrived)) {
      let wob = Math.sin(t * 6) * 0.04;
      nvgTranslate(nvg, st.x, st.y);
      nvgRotate(nvg, wob);
      nvgTranslate(nvg, -st.x, -st.y);
    }
    Art.DrawFeet(nvg, CatSpritePath(cat.id, VisibleBehavior(st)), st.x, st.y + bob, 80, 80, {
      flip: st.flip
    });
    nvgRestore(nvg);
  }
  // 香喷喷/爱心粒子
  function DrawParticles(nvg, app, t) {
    // 像素星星粒子（猫咪吃鱼时的即时反馈）
    for (let ignored8 = 1, items12 = S.particles; items12[ignored8] !== undefined; ignored8++) {
      let p = items12[ignored8];
      let a = Math.floor(Math.max(0, p.life / p.max) * 255);
      let [x, y] = [p.x, p.y];
      if (p.kind === 'star') {
        let pulse = 0.75 + 0.25 * Math.sin((1 - p.life / p.max) * 14);
        let s = 5 * pulse;
        let starColor = nvgRGBA(255, 212, 88, a);
        nvgBeginPath(nvg);
        nvgMoveTo(nvg, x, y - s);
        nvgLineTo(nvg, x + s * 0.28, y - s * 0.28);
        nvgLineTo(nvg, x + s, y);
        nvgLineTo(nvg, x + s * 0.28, y + s * 0.28);
        nvgLineTo(nvg, x, y + s);
        nvgLineTo(nvg, x - s * 0.28, y + s * 0.28);
        nvgLineTo(nvg, x - s, y);
        nvgLineTo(nvg, x - s * 0.28, y - s * 0.28);
        nvgClosePath(nvg);
        nvgFillColor(nvg, starColor);
        nvgFill(nvg);
        nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], a));
        nvgStrokeWidth(nvg, 1);
        nvgStroke(nvg);
      } else {
        // 像素爱心（拍照/互动反馈）
        nvgBeginPath(nvg);
        let s = 6;
        nvgRect(nvg, x - s, y - s / 2, s * 2, s);
        nvgRect(nvg, x - s * 1.4, y - s * 1.2, s * 1.4, s);
        nvgRect(nvg, x + s * 0.0, y - s * 1.2, s * 1.4, s);
        nvgFillColor(nvg, nvgRGBA(240, 130, 140, a));
        nvgFill(nvg);
        nvgBeginPath(nvg);
        nvgCircle(nvg, x - s * 0.7, y - s * 1.0, s * 0.8);
        nvgCircle(nvg, x + s * 0.7, y - s * 1.0, s * 0.8);
        nvgCircle(nvg, x, y, s * 1.3);
        nvgFillColor(nvg, nvgRGBA(240, 130, 140, a));
        nvgFill(nvg);
      }
    }
  }
  // 拍照 -----------------------------------------------------------------
  function FocusedCat() {
    if (present(S.photo.focusId)) {
      for (let ignored9 = 1, items13 = D.CATS; items13[ignored9] !== undefined; ignored9++) {
        let cat = items13[ignored9];
        if (cat.id === S.photo.focusId && present(S.cats[cat.id])) {
          return multi(cat, S.cats[cat.id]);
        }
      }
    }
    // 没有手动选猫时，优先对焦尚未收集的瞬间，同优先级取最靠近画面中心的猫。
    let best, bestD;
    for (let ignored10 = 1, items14 = D.CATS; items14[ignored10] !== undefined; ignored10++) {
      let cat = items14[ignored10];
      let st = S.cats[cat.id];
      if (present(st)) {
        let [dx, dy] = [st.x - 195, st.y - 60 - 500];
        let d = dx * dx + dy * dy;
        let moment = CurrentMoment(cat, st);
        if (present(moment) && !present(Game.HasMoment(cat.id, moment.key))) {
          d = d - W * W - H * H;
        }
        if (!present(bestD) || d < bestD) {
          [best, bestD] = [cat, d];
        }
      }
    }
    return multi(
      best,
      when(best, () => S.cats[best.id])
    );
  }
  function CatInShot(cat, st) {
    return when(
      when(
        when(st.x > 40, () => st.x < 350),
        () => st.y > 330
      ),
      () => st.y < 760
    );
  }
  function TakePhoto(app) {
    if (!present(S.photo.active) || present(S.smooth.active) || S.photo.shutterT > 0) {
      return;
    }
    S.photo.shutterT = 0.6;
    S.photo.flash = 1;
    Sound.Play('mc_shutter', 0.8);
    let [cat, st] = values(FocusedCat());
    if (!present(cat) || !present(st)) {
      app.Toast('画面里没有猫咪，换个角度吧');
      return;
    }
    if (!present(CatInShot(cat, st))) {
      app.Toast('猫咪躲到镜头外啦，再找找看');
      return;
    }
    let moment = CurrentMoment(cat, st);
    if (present(moment)) {
      let isNew = Game.UnlockMoment(cat.id, moment.key, st);
      S.smooth = { active: true, cat: cat, moment: moment, t: 0, isNewPhoto: isNew };
      S.photo.active = false;
      if (present(isNew)) {
        Sound.Play('mc_unlock', 0.7);
        AddStar(st.x, st.y);
        AddStar(st.x + 8, st.y - 3);
      }
    } else {
      app.Toast(String(cat.name) + '还没做出回忆动作，再等等吧');
    }
  }
  House.ExitPhoto = function (app) {
    S.photo.active = false;
    S.photo.focusId = undefined;
  };
  House.Shutter = function (app) {
    TakePhoto(app);
  };
  function DrawPhotoOverlay(nvg, app, t) {
    // 取景框
    let [frameX, frameY, frameW, frameH] = [28, 104, W - 56, 620];
    // 暗角
    nvgBeginPath(nvg);
    nvgRect(nvg, 0, 0, W, frameY);
    nvgRect(nvg, 0, frameY + frameH, W, H - frameY - frameH);
    nvgRect(nvg, 0, frameY, frameX, frameH);
    nvgRect(nvg, frameX + frameW, frameY, W - frameX - frameW, frameH);
    nvgFillColor(nvg, nvgRGBA(30, 24, 38, 120));
    nvgFill(nvg);
    // 取景边框
    nvgBeginPath(nvg);
    nvgRect(nvg, frameX, frameY, frameW, frameH);
    nvgStrokeColor(nvg, nvgRGBA(255, 246, 224, 230));
    nvgStrokeWidth(nvg, 3);
    nvgStroke(nvg);
    // 四角粗角标
    let L = 26;
    let corners = {
      1: { 1: frameX, 2: frameY, 3: 1, 4: 1 },
      2: { 1: frameX + frameW, 2: frameY, 3: -1, 4: 1 },
      3: { 1: frameX, 2: frameY + frameH, 3: 1, 4: -1 },
      4: { 1: frameX + frameW, 2: frameY + frameH, 3: -1, 4: -1 }
    };
    for (let ignored11 = 1, items15 = corners; items15[ignored11] !== undefined; ignored11++) {
      let c = items15[ignored11];
      Draw.Rect(nvg, Math.min(c[1], c[1] + c[3] * L), c[2] - 3, L, 6, C.INK);
      Draw.Rect(nvg, Math.min(c[1], c[1] + c[3] * L) + (c[3] > 0 ? 0 : 2), c[2] - 1, L - 2, 3, C.YELLOW);
      Draw.Rect(nvg, c[1] - 3, Math.min(c[2], c[2] + c[4] * L), 6, L, C.INK);
      Draw.Rect(nvg, c[1] - 1, Math.min(c[2], c[2] + c[4] * L) + (c[4] > 0 ? 0 : 2), 3, L - 2, C.YELLOW);
    }
    // 取景提示
    Draw.Rect(nvg, W / 2 - 96, 66, 192, 30, C.INK, 15);
    Draw.Rect(nvg, W / 2 - 94, 64, 192, 30, C.PAPER, 15);
    Art.Text(nvg, '点猫咪选中 · 按快门拍照', W / 2, 79, 12, C.INK, 'center', 'middle');
    // 猫咪选中框 + 行为名
    let [cat, st] = values(FocusedCat());
    if (present(cat) && present(st)) {
      let [sx, sy] = [st.x, st.y];
      let pulse = 0.5 + 0.5 * Math.sin(t * 6);
      let [bx, by, bw, bh] = [sx - 44 - pulse * 2, sy - 92, 88 + pulse * 4, 100];
      nvgBeginPath(nvg);
      nvgRect(nvg, bx, by, bw, bh);
      nvgStrokeColor(nvg, nvgRGBA(255, 202, 86, 255));
      nvgStrokeWidth(nvg, 3);
      nvgStroke(nvg);
      // 标出拍到的瞬间名
      let behavior = VisibleBehavior(st);
      let moment = CurrentMoment(cat, st);
      let label = fallback(
        when(moment, () => moment.title),
        () => String(cat.name) + (String(' · ') + BehaviorLabel(behavior))
      );
      let newFlag = when(moment, () => !present(Game.HasMoment(cat.id, moment.key)));
      let badgeW = present(newFlag) ? 22 : 0;
      let tw = Art.TextWidth(nvg, label, 12) + 22 + badgeW;
      let left = Math.max(6, Math.min(W - 6 - tw, sx - tw / 2));
      Draw.Rect(nvg, left, by - 26, tw, 24, C.INK, 8);
      Draw.Rect(
        nvg,
        left + 2,
        by - 28,
        tw - 4,
        24,
        fallback(
          when(newFlag, () => C.YELLOW),
          () => C.PAPER
        ),
        8
      );
      Art.Text(nvg, label, left + (tw - badgeW) / 2, by - 16, 12, C.INK, 'center', 'middle');
      if (present(newFlag)) {
        Art.Text(nvg, '新', left + tw - 15, by - 16, 11, C.CORAL_D, 'center', 'middle');
      }
    } else {
      Draw.Rect(nvg, W / 2 - 110, 320, 220, 44, C.INK, 10);
      Draw.Rect(nvg, W / 2 - 108, 318, 220, 44, C.PAPER, 10);
      Art.Text(nvg, '取景框里还没有猫咪', W / 2, 340, 14, C.INK, 'center', 'middle');
    }
    // 快门与取消
    let by = 744;
    let bx = W / 2;
    let sp = S.photo.shutterT > 0;
    nvgBeginPath(nvg);
    nvgCircle(nvg, bx, by + 3, 38);
    nvgFillColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgFill(nvg);
    nvgBeginPath(nvg);
    nvgCircle(nvg, bx, by, 38);
    nvgFillColor(nvg, nvgRGBA(255, 252, 244, 255));
    nvgFill(nvg);
    nvgBeginPath(nvg);
    nvgCircle(nvg, bx, by + (present(sp) ? 2 : 0), 28);
    nvgFillColor(
      nvg,
      fallback(
        when(sp, () => nvgRGBA(230, 180, 70, 255)),
        () => nvgRGBA(255, 202, 86, 255)
      )
    );
    nvgFill(nvg);
    nvgBeginPath(nvg);
    nvgCircle(nvg, bx, by + (present(sp) ? 2 : 0), 28);
    nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgStrokeWidth(nvg, 3);
    nvgStroke(nvg);
    nvgBeginPath(nvg);
    nvgCircle(nvg, bx, by, 38);
    nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgStrokeWidth(nvg, 4);
    nvgStroke(nvg);
    app.Hot(bx - 44, by - 44, 88, 88, function () {
      TakePhoto(app);
    });
    // 取消
    Draw.Button(nvg, 24, by - 24, 100, 46, '取消', { bg: C.PAPER, fontSize: 16 });
    app.Hot(24, by - 24, 100, 46, function () {
      app.ExitPhoto();
    });
    // 选中的猫名提示（底部右侧）
    let count = sizeOf(D.CATS);
    Draw.Rect(nvg, W - 110, by - 20, 86, 38, C.INK, 8);
    Draw.Rect(nvg, W - 108, by - 22, 86, 38, C.TEAL_L, 8);
    Art.Text(nvg, '拍照模式', W - 65, by - 3, 13, C.INK, 'center', 'middle');
  }
  function DrawSmoothResult(nvg, app) {
    let sm = S.smooth;
    if (!present(sm.active)) {
      return;
    }
    let t = sm.t;
    let a = Math.min(1, t / 0.25);
    nvgSave(nvg);
    nvgGlobalAlpha(nvg, a);
    // 遮罩
    Draw.Rect(nvg, 0, 0, W, H, { 1: 40, 2: 30, 3: 48, 4: 170 });
    let pop = 0.9 + 0.1 * Math.min(1, t / 0.3);
    let [cx, cy] = [W / 2, H / 2 - 40];
    nvgTranslate(nvg, cx, cy);
    nvgScale(nvg, pop, pop);
    nvgTranslate(nvg, -cx, -cy);
    // 拍立得卡片
    let [pw, ph] = [264, 360];
    let [px, py] = [cx - pw / 2, cy - ph / 2 - 20];
    nvgBeginPath(nvg);
    nvgRoundedRect(nvg, px + 6, py + 8, pw, ph, 6);
    nvgFillColor(nvg, nvgRGBA(30, 22, 36, 170));
    nvgFill(nvg);
    nvgBeginPath(nvg);
    nvgRoundedRect(nvg, px, py, pw, ph, 6);
    nvgFillColor(nvg, nvgRGBA(255, 252, 244, 255));
    nvgFill(nvg);
    nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgStrokeWidth(nvg, 3);
    nvgStroke(nvg);
    // 照片区域
    let [ix, iy, iw, ih] = [px + 18, py + 18, pw - 36, 214];
    nvgBeginPath(nvg);
    nvgRect(nvg, ix, iy, iw, ih);
    nvgFillPaint(
      nvg,
      nvgLinearGradient(
        nvg,
        ix,
        iy,
        ix + iw,
        iy + ih,
        nvgRGBA(186, 220, 218, 255),
        nvgRGBA(244, 226, 196, 255)
      )
    );
    nvgFill(nvg);
    // 背景装饰
    Draw.Rect(nvg, ix, iy + ih - 46, iw, 46, { 1: 222, 2: 180, 3: 130, 4: 255 });
    // 猫咪大图：角色脚底对齐照片框底部，确保完整落在框内
    let catSprite = CatSpritePath(sm.cat.id, sm.moment.key);
    let [catW, catH] = [116, 116];
    let catBottom = iy + ih - 10;
    Art.DrawFeet(nvg, catSprite, ix + iw / 2, catBottom, catW, catH);
    nvgBeginPath(nvg);
    nvgRect(nvg, ix, iy, iw, ih);
    nvgStrokeColor(nvg, nvgRGBA(C.INK[1], C.INK[2], C.INK[3], C.INK[4]));
    nvgStrokeWidth(nvg, 2);
    nvgStroke(nvg);
    // 标贴
    if (present(sm.isNewPhoto)) {
      nvgSave(nvg);
      nvgTranslate(nvg, px + pw - 34, py + 26);
      nvgRotate(nvg, 0.2);
      Draw.Rect(nvg, -34, -14, 68, 30, C.INK, 6);
      Draw.Rect(nvg, -32, -16, 68, 30, C.CORAL, 6);
      Art.Text(nvg, '新回忆', 2, 0, 13, C.WHITE, 'center', 'middle');
      nvgRestore(nvg);
    }
    // 标题与说明
    Art.Text(
      nvg,
      String(sm.cat.name) + (String(' · ') + sm.moment.title),
      cx,
      py + 258,
      18,
      C.INK,
      'center',
      'middle'
    );
    // 说明文字自动换行（按宽 220 手裁）
    let cap = sm.moment.caption;
    let lineLen = 13;
    let lines = {};
    let i = 1;
    while (i <= sizeOf(cap)) {
      let take = 3;
      while (i + take - 1 <= sizeOf(cap) && Art.TextWidth(nvg, cap.slice(i - 1, i + take - 1), 12) < 224) {
        take = take + 1;
      }
      take = Math.max(1, take - 1);
      lines[sizeOf(lines) + 1] = cap.slice(i - 1, i + take - 1);
      i = i + take;
    }
    for (let li = 1, items16 = lines; items16[li] !== undefined; li++) {
      let line = items16[li];
      Art.Text(nvg, line, cx, py + 286 + (li - 1) * 20, 12, C.INK_SOFT, 'center', 'middle');
    }
    // 收集进度
    Art.Text(
      nvg,
      String('回忆收集 ') + (String(Game.MomentCount()) + (String(' / ') + D.TotalMoments())),
      cx,
      py + 336,
      11,
      C.MUTED,
      'center',
      'middle'
    );
    nvgRestore(nvg);
    // 点击任意处继续
    app.Hot(0, 0, W, H, function () {
      let sm2 = S.smooth;
      if (!present(sm2.active)) {
        return;
      }
      S.smooth.active = false;
      app.Toast(
        fallback(
          when(sm2.isNewPhoto, () => String('解锁新回忆：') + sm2.moment.title),
          () => '这张已经收集过啦，换只猫拍拍～'
        )
      );
    });
  }
  // 底部导航 -------------------------------------------------------------
  function DrawCabinetIcon(nvg, cx, cy) {
    Draw.Rect(nvg, cx - 10, cy - 10, 20, 18, C.INK);
    Draw.Rect(nvg, cx - 10, cy + 8, 4, 2, C.INK);
    Draw.Rect(nvg, cx + 6, cy + 8, 4, 2, C.INK);
    for (let y = cy - 8, limit17 = cy; y <= limit17; y += 8) {
      Draw.Rect(nvg, cx - 8, y, 16, 6, C.WOOD);
      Draw.Rect(nvg, cx - 8, y, 16, 2, C.WOOD_L);
      Draw.Rect(nvg, cx - 3, y + 2, 6, 2, C.INK);
    }
  }
  function DrawNav(nvg, app, t) {
    Draw.Rect(nvg, 0, NAV_Y, W, H - NAV_Y, C.INK);
    Draw.Rect(nvg, 0, NAV_Y + 3, W, H - NAV_Y, C.PAPER);
    Draw.Rect(nvg, 0, NAV_Y + 3, W, 4, C.YELLOW_L);
    let cy = (NAV_Y + H) / 2;
    if (present(S.drag) && present(S.drag.moved)) {
      let over = S.drag.overCabinet;
      let label = present(over) ? '松手放回储物柜' : '放回储物柜';
      let left = Math.floor((W - Art.TextWidth(nvg, label, 17) - 32) / 2);
      Draw.Frame(
        nvg,
        10,
        cy - 26,
        W - 20,
        52,
        fallback(
          when(over, () => C.TEAL_L),
          () => C.YELLOW
        ),
        C.INK,
        2,
        8,
        2
      );
      DrawCabinetIcon(nvg, left + 10, cy);
      Art.Text(nvg, label, left + 32, cy + 1, 17, C.INK, 'left', 'middle');
      return;
    }
    let buttons = {
      1: { key: 'fish', label: '去钓鱼', icon: 'Images/items/fish_li.png', bg: C.TEAL_L },
      2: { key: 'photo', label: '拍照', icon: 'Images/items/camera.png', bg: C.YELLOW },
      3: { key: 'album', label: '相册', icon: 'Images/items/album.png', bg: C.PINK },
      4: { key: 'shop', label: '储物柜', bg: C.SAGE }
    };
    let [bw, bh] = [88, 52];
    let gap = 6;
    let totalW = sizeOf(buttons) * bw + (sizeOf(buttons) - 1) * gap;
    let startX = (W - totalW) / 2;
    for (let i = 1, items18 = buttons; items18[i] !== undefined; i++) {
      let b = items18[i];
      let x = startX + (i - 1) * (bw + gap);
      let y = cy - bh / 2;
      let pressed = when(app.pressed, () => app.pressed.key === b.key);
      Draw.Button(nvg, x, y, bw, bh, undefined, { bg: b.bg, pressed: pressed, radius: 8 });
      if (b.key === 'shop') {
        DrawCabinetIcon(nvg, x + 18, cy + 1);
      } else {
        Art.Draw(nvg, b.icon, x + 18, cy + 1, 24, 24);
      }
      Art.Text(nvg, b.label, x + 34, y + bh / 2 + 2, 11, C.INK, 'left', 'middle');
      app.Hot(
        x,
        y,
        bw,
        bh,
        function () {
          app.pressed = { key: b.key, t: 0 };
          Sound.Play('ui_click', 0.5);
          if (b.key === 'fish') {
            if (present(S.photo.active)) {
              app.ExitPhoto();
            }
            app.GoScene('lake');
          } else if (b.key === 'photo') {
            S.photo.active = true;
            S.photo.focusId = undefined;
            S.photo.shutterT = 0;
          } else if (b.key === 'album') {
            app.OpenModal({ kind: 'album', catId: undefined });
          } else if (b.key === 'shop') {
            app.OpenModal({ kind: 'shop', tab: 'bed', page: 1 });
          }
        },
        { pressKey: b.key }
      );
    }
  }
  function DrawTopBar(nvg, app, t) {
    // 金币
    Draw.Rect(nvg, 14, 16, 88, 40, C.INK, 20);
    Draw.Rect(nvg, 16, 14, 88, 40, C.PAPER, 20);
    Art.Draw(nvg, 'Images/items/coin.png', 36, 34, 24, 24);
    Art.Text(nvg, String(Game.state.coins), 52, 35, 15, C.INK, 'left', 'middle');
    // 猫咪数
    let [x2, w2] = [108, 74];
    Draw.Rect(nvg, x2, 16, w2, 40, C.INK, 20);
    Draw.Rect(nvg, x2 + 2, 14, w2 - 4, 40, C.PAPER, 20);
    Art.Text(
      nvg,
      String('猫 ') + (String(Game.CatCount()) + (String('/') + sizeOf(D.CATS))),
      x2 + w2 / 2,
      35,
      13,
      C.INK,
      'center',
      'middle'
    );
    // 布置按钮
    let [bx, bw] = [188, 62];
    let pressed = when(app.pressed, () => app.pressed.key === 'place');
    Draw.Rect(nvg, bx, 16 + (present(pressed) ? 2 : 0), bw, 40, C.INK, 20);
    Draw.Rect(nvg, bx + 2, 14 + (present(pressed) ? 2 : 0), bw - 4, 40, C.TEAL_L, 20);
    Art.Text(nvg, '布置', bx + bw / 2, 35 + (present(pressed) ? 2 : 0), 14, C.INK, 'center', 'middle');
    app.Hot(
      bx,
      14,
      bw,
      40,
      function () {
        app.pressed = { key: 'place', t: 0 };
        Sound.Play('ui_click', 0.45);
        app.OpenModal({ kind: 'place', page: 1 });
      },
      { pressKey: 'place' }
    );
    // 回忆进度
    let w = 116;
    Draw.Rect(nvg, W - 14 - w, 16, w, 40, C.INK, 20);
    Draw.Rect(nvg, W - 16 - w, 14, w, 40, C.PAPER, 20);
    Art.Draw(nvg, 'Images/items/album.png', W - 16 - w + 20, 34, 22, 22);
    Art.Text(
      nvg,
      String('回忆 ') + (String(Game.MomentCount()) + (String('/') + D.TotalMoments())),
      W - 16 - w + 34,
      35,
      12,
      C.INK,
      'left',
      'middle'
    );
  }
  // 提示条：下一个目标
  function DrawHintBar(nvg, app) {
    if (!present(HintVisible(app))) {
      return;
    }
    let hint = first(Game.NextHint());
    let tw = Art.TextWidth(nvg, hint, 12) + 30;
    let w = Math.min(W - 28, tw);
    let x = (W - w) / 2;
    let y = D.WINDOW.y + D.WINDOW.h + 34;
    nvgSave(nvg);
    nvgGlobalAlpha(nvg, Math.min(1, S.hintLeft / 0.4));
    Draw.Rect(nvg, x, y, w, 30, C.INK, 15);
    Draw.Rect(nvg, x + 2, y - 2, w - 4, 30, C.WHITE, 15);
    Art.Text(nvg, hint, W / 2, y + 14, 12, C.INK_SOFT, 'center', 'middle');
    nvgRestore(nvg);
  }
  function DrawOverlayForCats(nvg, app, t) {
    for (let ignored12 = 1, items19 = D.CATS; items19[ignored12] !== undefined; ignored12++) {
      let cat = items19[ignored12];
      let st = S.cats[cat.id];
      if (present(st)) {
        if (present(st.arrived) && present(st.starsT) && st.starsT > 0) {
          let pulse = 0.65 + 0.35 * Math.sin(t * 11 + st.x);
          let starY = st.y - 98;
          for (let k = 1, limit20 = 3; k <= limit20; k += 1) {
            let phase = t * 6 + k * 2.1 + st.x * 0.03;
            let sx = st.x + Math.cos(phase) * (14 + k * 3);
            let sy = starY + Math.sin(phase * 0.8) * 6 - (1 - st.starsT) * 8;
            let r = (3 + modulo(k, 2)) * pulse;
            nvgBeginPath(nvg);
            nvgMoveTo(nvg, sx, sy - r);
            nvgLineTo(nvg, sx + r * 0.3, sy - r * 0.3);
            nvgLineTo(nvg, sx + r, sy);
            nvgLineTo(nvg, sx + r * 0.3, sy + r * 0.3);
            nvgLineTo(nvg, sx, sy + r);
            nvgLineTo(nvg, sx - r * 0.3, sy + r * 0.3);
            nvgLineTo(nvg, sx - r, sy);
            nvgLineTo(nvg, sx - r * 0.3, sy - r * 0.3);
            nvgClosePath(nvg);
            nvgFillColor(nvg, nvgRGBA(255, 214, 92, Math.floor(220 * Math.min(1, st.starsT / 0.25))));
            nvgFill(nvg);
          }
          Draw.Rect(nvg, st.x - 35, st.y - 130, 70, 22, C.INK, 11);
          Draw.Rect(nvg, st.x - 33, st.y - 132, 66, 22, C.YELLOW, 11);
          let snack = st.lastEatenFishId === 'fish_snack';
          Art.Text(
            nvg,
            present(snack) ? '吃零食啦' : '吃到鱼啦',
            st.x,
            st.y - 121,
            11,
            C.INK,
            'center',
            'middle'
          );
          let fishDef = fallback(
            when(snack, () => D.ITEMS.snack_can),
            () => D.CATCH[st.lastEatenFishId]
          );
          if (present(fishDef) && present(fishDef.img)) {
            Art.Draw(nvg, fishDef.img, st.x, st.y - 82, 22, 18);
          }
        }
        let moment = CurrentMoment(cat, st);
        if (present(st.arrived) && fallback(st.bubbleT, () => 0) > 0 && !present(S.photo.active)) {
          let label = fallback(
            when(moment, () => D.MomentAction(moment)),
            () => BehaviorLabel(VisibleBehavior(st))
          );
          let tw = Art.TextWidth(nvg, label, 11) + 14;
          let [bx, by] = [st.x - tw / 2, st.y - 100];
          nvgSave(nvg);
          nvgGlobalAlpha(nvg, Math.min(1, st.bubbleT / 0.2));
          Draw.Rect(nvg, bx, by, tw, 20, C.INK, 10);
          Draw.Rect(nvg, bx + 2, by - 2, tw - 4, 20, C.WHITE, 10);
          Art.Text(nvg, label, st.x, by + 8, 11, C.INK, 'center', 'middle');
          nvgRestore(nvg);
        }
        if (
          present(moment) &&
          !present(S.photo.active) &&
          !present(S.smooth.active) &&
          !present(Game.HasMoment(cat.id, moment.key))
        ) {
          let pulse = 0.5 + 0.5 * Math.sin(t * 4 + st.x);
          let [cx, cy] = [st.x + 26, st.y - 86];
          nvgBeginPath(nvg);
          nvgCircle(nvg, cx, cy - 2 - pulse * 2, 9);
          nvgFillColor(nvg, nvgRGBA(255, 202, 86, 255));
          nvgFill(nvg);
          nvgStrokeColor(nvg, nvgRGBA(74, 58, 74, 255));
          nvgStrokeWidth(nvg, 2);
          nvgStroke(nvg);
          Art.Draw(nvg, 'Images/items/camera.png', cx, cy - 2 - pulse * 2, 12, 12);
        }
      }
    }
  }
  House.Draw = function (app, nvg) {
    let t = app.t;
    DrawRoom(nvg, app, t);
    // 从后往前绘制。同高时按加入顺序，先家具后猫，避免同层闪烁。
    let entities = {};
    let furniture = Game.PlacedList();
    for (let ignored13 = 1, items21 = furniture; items21[ignored13] !== undefined; ignored13++) {
      let entry = items21[ignored13];
      let [x, y] = values(House.GetFurniturePosition(entry.slot));
      let order = sizeOf(entities) + 1;
      entities[order] = {
        kind: 'furniture',
        y: FurnitureDepth(entry.item, y),
        order: order,
        item: entry.item,
        slot: entry.slot,
        x: x,
        anchorY: y
      };
    }
    for (let ignored14 = 1, items22 = D.CATS; items22[ignored14] !== undefined; ignored14++) {
      let cat = items22[ignored14];
      let st = S.cats[cat.id];
      if (present(st)) {
        let order = sizeOf(entities) + 1;
        // 站上爬架、趴进猫窝时，脚底虽高于家具底边，仍要画在家具上方。
        let depth = fallback(
          when(
            when(st.arrived, () => st.anchorY),
            () => Math.max(st.y, st.anchorY)
          ),
          () => st.y
        );
        entities[order] = { kind: 'cat', y: depth, order: order, cat: cat, st: st };
      }
    }
    sortBy(entities, function (a, b) {
      if (a.y === b.y) {
        return a.order < b.order;
      }
      return a.y < b.y;
    });
    for (let ignored15 = 1, items23 = entities; items23[ignored15] !== undefined; ignored15++) {
      let entity = items23[ignored15];
      if (entity.kind === 'furniture') {
        DrawFurnitureEntry(nvg, entity, t);
      } else {
        DrawCatBody(nvg, app, entity.cat, entity.st, t);
      }
    }
    DrawOverlayForCats(nvg, app, t);
    DrawParticles(nvg, app, t);
    // 按实际绘制顺序注册热区，重叠时选中前面的猫。
    if (present(S.photo.active)) {
      for (let ignored16 = 1, items24 = entities; items24[ignored16] !== undefined; ignored16++) {
        let entity = items24[ignored16];
        if (entity.kind === 'cat') {
          let [cat, st] = [entity.cat, entity.st];
          app.Hot(st.x - 44, st.y - 88, 88, 92, function () {
            S.photo.focusId = cat.id;
            Sound.Play('ui_hover', 0.4);
          });
        }
      }
    } else {
      // 非拍照模式点猫：轻微互动/提示
      for (let ignored17 = 1, items25 = entities; items25[ignored17] !== undefined; ignored17++) {
        let entity = items25[ignored17];
        if (entity.kind === 'cat') {
          let [cat, st] = [entity.cat, entity.st];
          app.Hot(st.x - 40, st.y - 80, 80, 84, function () {
            if (present(app.modal) || present(S.smooth.active)) {
              return;
            }
            let moment = CurrentMoment(cat, st);
            if (present(moment) && !present(Game.HasMoment(cat.id, moment.key))) {
              app.Toast(
                String('快打开【拍照】，拍下') +
                  (String(cat.name) + (String('的“') + (String(moment.title) + '”！')))
              );
            } else {
              app.Toast(String(cat.name) + '蹭了蹭你的手～');
              AddStar(st.x, st.y);
              Sound.Play('mc_meow', 0.35);
            }
          });
        }
      }
    }
    DrawTopBar(nvg, app, t);
    if (present(S.photo.active)) {
      DrawPhotoOverlay(nvg, app, t);
    } else {
      DrawHintBar(nvg, app);
      DrawNav(nvg, app, t);
    }
    // 快门闪光
    if (S.photo.flash > 0) {
      nvgBeginPath(nvg);
      nvgRect(nvg, 0, 0, W, H);
      nvgFillColor(nvg, nvgRGBA(255, 255, 255, Math.floor(255 * S.photo.flash)));
      nvgFill(nvg);
    }
    // 结果卡片
    DrawSmoothResult(nvg, app);
  };
  House.State = S;
  return House;
})();

modules['ui.Modals'] = (function () {
  // 弹窗：漂流瓶、卖鱼/喂猫、储物柜、相册、猫屋布置、确认框
  let D = modules['game.Data'];
  let Game = modules['game.Game'];
  let Art = modules['game.Art'];
  let Draw = modules['ui.Draw'];
  let Sound = modules['game.Sound'];
  let C = D.C;
  let Modals = {};
  let [W, H] = [D.DESIGN_W, D.DESIGN_H];
  Modals.Close = function (app) {
    app.CloseModal();
  };
  // 通用：全屏暗幕 + 居中面板 + 关闭热区
  function BeginPanel(app, nvg, modal, px, py, pw, ph, title) {
    // 暗幕
    Draw.Rect(nvg, 0, 0, W, H, { 1: 40, 2: 30, 3: 50, 4: 150 });
    // 点暗幕关闭（逆序检查：先注册暗幕，后注册面板阻挡与内容热区）
    app.Hot(0, 0, W, H, function () {
      app.CloseModal();
      Sound.Play('ui_click', 0.35);
    });
    // 面板本体阻挡点击穿透，之后的按钮热区仍可优先命中
    app.Hot(px, py, pw, ph, function () {});
    // 面板阴影 + 底 + 边框
    Draw.Frame(nvg, px, py, pw, ph, C.PAPER, C.INK, 3, 8, 6);
    if (present(title)) {
      Draw.Rect(nvg, px + 3, py + 3, pw - 6, 44, C.WALL_D, 6);
      Draw.Rect(nvg, px + 10, py + 12, pw - 20, 2, C.INK_SOFT);
      Art.Text(nvg, title, px + pw / 2, py + 26, 18, C.INK, 'center', 'middle');
      // 关闭按钮
      let [cbx, cby, cbs] = [px + pw - 44, py + 10, 32];
      Draw.Rect(nvg, cbx, cby + 2, cbs, cbs, C.INK, 6);
      Draw.Rect(nvg, cbx + 2, cby, cbs - 4, cbs - 4, C.CORAL, 6);
      Art.Text(nvg, '×', cbx + cbs / 2, cby + cbs / 2 - 1, 20, C.WHITE, 'center', 'middle');
      app.Hot(cbx, cby, cbs, cbs, function () {
        app.CloseModal();
        Sound.Play('ui_click', 0.4);
      });
    }
    // 面板在屏幕上的实际纵向范围（超出屏幕时按屏幕裁剪），供列表布局计算可用高度
    modal.viewTop_ = Math.max(0, py);
    modal.viewBottom_ = Math.min(H, py + ph);
  }
  // 滚动/分页列表的上下滚动条 + 翻页按钮
  function DrawPager(nvg, app, px, py, pw, ph, y, pages, page, onChange) {
    if (pages <= 1) {
      return;
    }
    let bw = 80;
    let cy = y;
    let prevX = px + 10;
    let nextX = px + pw - 10 - bw;
    function Btn(x, label, enabled, delta) {
      Draw.Button(nvg, x, cy, bw, 36, label, {
        bg: fallback(
          when(enabled, () => C.YELLOW),
          () => C.LOCKED
        ),
        fontSize: 13,
        disabled: !present(enabled)
      });
      if (present(enabled)) {
        app.Hot(x, cy, bw, 36, function () {
          onChange(page + delta);
          Sound.Play('ui_click', 0.4);
        });
      }
    }
    Btn(prevX, '上一页', page > 1, -1);
    Btn(nextX, '下一页', page < pages, 1);
    Art.Text(
      nvg,
      String(page) + (String(' / ') + pages),
      px + pw / 2,
      cy + 18,
      14,
      C.INK,
      'center',
      'middle'
    );
  }
  // 漂流瓶
  function DrawNote(app, nvg, modal) {
    let [px, py, pw, ph] = [30, 220, W - 60, 400];
    let returning = modal.onClose !== undefined;
    BeginPanel(app, nvg, modal, px, py, pw, ph, present(returning) ? '岸边的漂流瓶' : '漂流瓶');
    // 纸条上的文字
    Draw.Rect(nvg, px + 22, py + 62, pw - 44, 190, { 1: 255, 2: 250, 3: 234, 4: 255 }, 4);
    nvgBeginPath(nvg);
    nvgRect(nvg, px + 22, py + 62, pw - 44, 190);
    nvgStrokeColor(nvg, nvgRGBA(214, 190, 152, 255));
    nvgStrokeWidth(nvg, 2);
    nvgStroke(nvg);
    // 逐行绘制（支持 \n）
    let lines = {};
    for (const line of modal.text.split('\n')) {
      append(lines, line);
    }
    let ty = py + 84;
    for (let i = 1, items1 = lines; items1[i] !== undefined; i++) {
      let line = items1[i];
      Art.Text(nvg, line, px + pw / 2, ty + (i - 1) * 26, 15, C.INK, 'center', 'middle');
    }
    Art.Draw(nvg, 'Images/items/msg_bottle.png', px + 28, py + 62, 30, 30);
    let tip = present(returning) ? '临走前，一个漂流瓶漂到了岸边。' : '读完啦，把瓶子放回湖里吧～';
    Art.Text(nvg, tip, px + pw / 2, py + 274, 13, C.INK_SOFT, 'center', 'middle');
    let [bw, bh] = [170, 50];
    let [bx, by] = [px + (pw - bw) / 2, py + 306];
    Draw.Button(nvg, bx, by, bw, bh, present(returning) ? '放回湖里并回家' : '放回湖里', {
      bg: C.TEAL_L,
      fontSize: 18
    });
    app.Hot(bx, by, bw, bh, function () {
      Sound.Play('mc_bottle', 0.5);
      app.CloseModal();
      if (!present(returning)) {
        app.Toast('漂流瓶放回湖里了，下一个有缘人也会看到吧');
      }
    });
  }
  // 回家结算：卖掉 / 留着喂猫
  function DrawSell(app, nvg, modal) {
    let result = fallback(modal.result, () => ({ fishList: {}, fishTotal: 0, coins: 0 }));
    let [px, py, pw, ph] = [24, 150, W - 48, 520];
    BeginPanel(app, nvg, modal, px, py, pw, ph, '满载而归');
    Art.Draw(nvg, 'Images/items/bucket.png', px + 36, py + 66, 44, 44);
    let msg;
    if (result.fishTotal > 0) {
      msg = String('带回 ') + (String(result.fishTotal) + ' 条鱼');
    } else if (result.coins > 0) {
      msg = '这趟带回了河豚';
    } else {
      msg = '鱼篓空空的，不过湖边风景不错';
    }
    Art.Text(nvg, msg, px + 66, py + 66, 15, C.INK, 'left', 'middle');
    // 这里只显示回家时入账的河豚收入。
    let y = py + 102;
    if (result.coins > 0) {
      Draw.Rect(nvg, px + 18, y, pw - 36, 34, { 1: 246, 2: 232, 3: 200, 4: 255 }, 6);
      Art.Draw(nvg, 'Images/items/coin.png', px + 36, y + 17, 22, 22);
      let detail = String('河豚已自动卖出，金币 +') + result.coins;
      Art.Text(nvg, detail, px + 52, y + 17, 13, C.INK, 'left', 'middle');
      y = y + 44;
    }
    if (sizeOf(result.fishList) > 0) {
      Art.Text(nvg, '可留下的鱼（留下可以喂猫，也可以卖钱）', px + 20, y, 12, C.INK_SOFT, 'left', 'middle');
      y = y + 20;
      for (let i = 1, items2 = result.fishList; items2[i] !== undefined; i++) {
        let f = items2[i];
        if (i <= 5) {
          let ry = y + (i - 1) * 46;
          Draw.Rect(nvg, px + 18, ry, pw - 36, 42, { 1: 255, 2: 250, 3: 236, 4: 255 }, 6);
          Art.Draw(nvg, f.def.img, px + 42, ry + 21, 34, 34);
          Art.Text(
            nvg,
            String(f.def.name) + (String(' ×') + f.count),
            px + 66,
            ry + 13,
            14,
            C.INK,
            'left',
            'middle'
          );
          Art.Text(
            nvg,
            String('每条 ') + (String(f.def.price) + ' 金币'),
            px + 66,
            ry + 30,
            11,
            C.INK_SOFT,
            'left',
            'middle'
          );
          // 每行一个“卖掉”按钮
          let [bx, bw, bh] = [px + pw - 106, 80, 30];
          Draw.Button(nvg, bx, ry + 6, bw, bh, '卖掉', { bg: C.YELLOW, fontSize: 13 });
          app.Hot(bx, ry + 6, bw, bh, function () {
            let gain = Game.SellFish(f.id, f.count);
            if (gain > 0) {
              Sound.Play('mc_coin', 0.6);
              f.count = 0;
              modal.result.fishList = result.fishList;
              app.Toast(
                String('卖掉 ') + (String(f.def.name) + (String('，获得 ') + (String(gain) + ' 金币')))
              );
            }
          });
        }
      }
      y = y + Math.min(5, sizeOf(result.fishList)) * 46 + 6;
      if (sizeOf(result.fishList) > 5) {
        Art.Text(
          nvg,
          String('…… 还有 ') + (String(sizeOf(result.fishList) - 5) + ' 种鱼'),
          px + 24,
          y,
          12,
          C.INK_SOFT,
          'left',
          'middle'
        );
        y = y + 24;
      }
    } else {
      y = py + 264;
    }
    // 操作按钮
    let by = py + ph - 128;
    let bw = (pw - 48) / 2;
    // 全部留着喂猫 / 全部卖掉
    let haveFish = Game.TotalFishCount() > 0;
    let hasSellable = false;
    for (let ignored1 = 1, items3 = result.fishList; items3[ignored1] !== undefined; ignored1++) {
      let f = items3[ignored1];
      if (fallback(f.count, () => 0) > 0) {
        hasSellable = true;
      }
    }
    Draw.Button(nvg, px + 18, by, bw, 48, '全部卖掉', {
      bg: C.YELLOW,
      fontSize: 16,
      disabled: !present(hasSellable)
    });
    if (present(hasSellable)) {
      app.Hot(px + 18, by, bw, 48, function () {
        let total = 0;
        for (let ignored2 = 1, items4 = result.fishList; items4[ignored2] !== undefined; ignored2++) {
          let f = items4[ignored2];
          if (fallback(f.count, () => 0) > 0) {
            total = total + Game.SellFish(f.id, f.count);
            f.count = 0;
          }
        }
        if (total > 0) {
          Sound.Play('mc_coin', 0.7);
          app.Toast(String('全部卖掉，共获得 ') + (String(total) + ' 金币'));
        }
      });
    }
    Draw.Button(nvg, px + 30 + bw, by, bw, 48, '放进食盆', { bg: C.TEAL_L, fontSize: 16 });
    app.Hot(px + 30 + bw, by, bw, 48, function () {
      Sound.Play('ui_click', 0.4);
      Modals.OpenBowl(app);
    });
    // 提示
    Draw.Rect(nvg, px + 18, by + 56, pw - 36, 0, C.INK, 0);
    Art.Text(nvg, '杂物钓到即卖，河豚回家时卖出', px + pw / 2, by - 12, 11, C.INK_SOFT, 'center', 'middle');
  }
  // 同款家具按件计数。左边是已摆放的件数，右边包括已收起的件数。
  function DrawQuantity(nvg, x, y, placed, owned) {
    let text = String(placed) + (String(' / ') + owned);
    let w = Math.max(48, Art.TextWidth(nvg, text, 12) + 14);
    Draw.Rect(
      nvg,
      x,
      y - 10,
      w,
      20,
      fallback(
        when(placed < owned, () => C.TEAL_L),
        () => C.PAPER
      ),
      5
    );
    Art.Text(nvg, text, x + w / 2, y, 12, C.INK, 'center', 'middle');
    Art.Text(nvg, '已摆放 / 已拥有', x + w + 7, y, 11, C.INK_SOFT, 'left', 'middle');
  }
  function PageRange(modal, count, perPage) {
    let pages = Math.max(1, Math.ceil(count / perPage));
    modal.page = Math.max(
      1,
      Math.min(
        pages,
        fallback(modal.page, () => 1)
      )
    );
    let offset = (modal.page - 1) * perPage;
    return multi(offset, Math.min(perPage, count - offset), pages);
  }
  function ActionButton(app, nvg, x, y, w, h, label, bg, fn) {
    Draw.Button(nvg, x, y, w, h, label, { bg: bg, fontSize: 13, disabled: !present(fn) });
    if (present(fn)) {
      app.Hot(x, y, w, h, fn);
    }
  }
  function FurnitureIcon(nvg, item, x, y, size) {
    let [w, h] = values(D.FurnitureSize(item));
    let scale = size / Math.max(w, h);
    Draw.Furniture(nvg, item, x, y, w * scale, h * scale);
  }
  function PlaceItem(app, item, cabinet) {
    let [ok, msg, slot] = values(Game.Place(item.id));
    if (!present(ok)) {
      app.Toast(fallback(msg, () => '暂时无法摆放'));
      return;
    }
    Sound.Play('mc_buy', 0.45);
    if (present(cabinet)) {
      cabinet.receipt = String('已摆好') + (String(item.name) + ' 1 件，未扣金币');
    } else {
      app.Toast(String('摆好了') + item.name);
    }
    return slot;
  }
  // 储物柜
  function DrawShop(app, nvg, modal) {
    let tabs = D.SHOP_TABS;
    modal.tab = fallback(modal.tab, () => tabs[1].id);
    let ids = fallback(D.TAB_ITEMS[modal.tab], () => ({}));
    let [offset, rows, pages] = values(PageRange(modal, sizeOf(ids), 4));
    // 分类栏固定，多页时保持翻页按钮位置，只有一页时露出下方的猫屋。
    let [px, py, pw] = [14, 100, W - 28];
    let ph = pages > 1 ? 640 : 170 + rows * 100;
    BeginPanel(app, nvg, modal, px, py, pw, ph, '储物柜');
    let tabW = (pw - 24 + 6) / sizeOf(tabs);
    for (let i = 1, items5 = tabs; items5[i] !== undefined; i++) {
      let tab = items5[i];
      let [x, y] = [px + 12 + (i - 1) * tabW, py + 54];
      ActionButton(
        app,
        nvg,
        x,
        y,
        tabW - 6,
        34,
        tab.label,
        fallback(
          when(modal.tab === tab.id, () => C.YELLOW),
          () => C.WALL
        ),
        function () {
          [modal.tab, modal.page, modal.receipt] = [tab.id, 1, undefined];
          Sound.Play('ui_click', 0.35);
        }
      );
    }
    let [capacity, food] = [Game.FoodCap(), Game.BowlFishCount()];
    for (let i = 1, limit6 = rows; i <= limit6; i += 1) {
      let id = ids[offset + i];
      let item = D.ITEMS[id];
      let ry = py + 100 + (i - 1) * 100;
      let snack = item.tab === 'snack';
      let price = item.price;
      let title = item.name;
      if (present(item.cap)) {
        title = String(title) + (String(' · 每盆 ') + (String(item.cap) + ' 份'));
      }
      Draw.Rect(nvg, px + 12, ry + 3, pw - 24, 92, C.INK, 8);
      Draw.Rect(nvg, px + 12, ry, pw - 24, 92, C.WHITE, 8);
      Draw.Rect(nvg, px + 20, ry + 15, 62, 62, C.CREAM, 6);
      FurnitureIcon(nvg, item, px + 51, ry + 46, 54);
      Art.Text(nvg, title, px + 90, ry + 23, 15, C.INK, 'left', 'middle');
      Art.Text(
        nvg,
        fallback(item.desc, () => ''),
        px + 90,
        ry + 47,
        10,
        C.INK_SOFT,
        'left',
        'middle'
      );
      let inStorage = false;
      if (present(snack)) {
        let detail =
          capacity === 0
            ? '请先摆放食盆'
            : food >= capacity
              ? '食盆已满'
              : String('可添加 ') + (String(Math.min(item.gain, capacity - food)) + ' 份');
        Art.Text(nvg, detail, px + 90, ry + 70, 11, C.INK_SOFT, 'left', 'middle');
      } else {
        let [placed, owned] = [Game.PlacedCount(id), Game.OwnedCount(id)];
        DrawQuantity(nvg, px + 90, ry + 71, placed, owned);
        inStorage = placed < owned;
      }
      let buyX = px + pw - 114;
      if (present(inStorage)) {
        ActionButton(app, nvg, buyX, ry + 26, 90, 40, '摆放', C.TEAL_L, function () {
          PlaceItem(app, item, modal);
        });
      } else if (Game.state.coins < price) {
        Art.Text(nvg, String(price) + ' 币', buyX + 45, ry + 36, 14, C.INK, 'center', 'middle');
        Art.Text(nvg, '金币不足', buyX + 45, ry + 56, 11, C.INK_SOFT, 'center', 'middle');
      } else {
        ActionButton(
          app,
          nvg,
          buyX,
          ry + 26,
          90,
          40,
          String('购买 ') + (String(price) + ' 币'),
          C.YELLOW,
          when(
            Game.CanBuy(id),
            () =>
              function () {
                let [ok, msg] = values(Game.Buy(id));
                if (present(ok)) {
                  Sound.Play('mc_buy', 0.6);
                  if (present(snack)) {
                    app.Toast(msg);
                  } else {
                    // 连续购买时只更新余额旁的提示，避免多条通知盖住分类。
                    modal.receipt =
                      String('已摆好') +
                      (String(item.name) + (String(' 1 件，花费 ') + (String(price) + ' 币')));
                  }
                } else {
                  app.Toast(fallback(msg, () => '暂时无法购买'));
                }
              }
          )
        );
      }
    }
    // 余额与翻页分行，避免盖住“上一页”。
    let infoY = py + ph - (pages > 1 ? 102 : 37);
    Art.Draw(nvg, 'Images/items/coin.png', px + 28, infoY, 24, 24);
    Art.Text(nvg, String(Game.state.coins), px + 44, infoY + 1, 15, C.INK, 'left', 'middle');
    let tip = fallback(
      fallback(
        when(
          modal.tab === 'snack',
          () => String('食盆总量  ') + (String(food) + (String(' / ') + (String(capacity) + ' 份')))
        ),
        () => modal.receipt
      ),
      () => '已有的可直接摆放，摆完后再购买'
    );
    Art.Text(nvg, tip, px + pw - 16, infoY, 12, C.INK_SOFT, 'right', 'middle');
    DrawPager(nvg, app, px, py, pw, ph, py + ph - 58, pages, modal.page, function (p) {
      [modal.page, modal.receipt] = [p, undefined];
    });
  }
  // 相册
  // 同一姿势的 80×80 精灵共用透明留边，用可见轮廓的中心对齐相框。
  let photoAnchors = {
    eat: { ax: 38 / 80, ay: 46 / 80 },
    sleep: { ax: 37 / 80, ay: 47 / 80 },
    play: { ax: 43 / 80, ay: 37 / 80 },
    groom: { ax: 43 / 80, ay: 37 / 80 },
    sit: { ax: 44 / 80, ay: 37 / 80 },
    walk: { ax: 40 / 80, ay: 38 / 80 }
  };
  function DrawAlbum(app, nvg, modal) {
    let [px, py, pw, ph] = [12, 92, W - 24, 656];
    BeginPanel(app, nvg, modal, px, py, pw, ph, '猫咪相册');
    let selCat = undefined;
    if (present(modal.catId)) {
      selCat = D.CAT_BY_ID[modal.catId];
    }
    if (!present(selCat)) {
      modal.scroll = undefined;
      // 猫咪列表（2 列）
      let colW = (pw - 36) / 2;
      let rowH = 176;
      let startY = py + 60;
      for (let i = 1, items7 = D.CATS; items7[i] !== undefined; i++) {
        let cat = items7[i];
        let col = modulo(i - 1, 2);
        let row = Math.floor((i - 1) / 2);
        let x = px + 12 + col * (colW + 12);
        let y = startY + row * (rowH + 10);
        let known = Game.CatDiscovered(cat.id);
        let [have, total] = values(Game.CollectionFor(cat.id));
        Draw.Rect(nvg, x + 3, y + 3, colW, rowH, C.INK, 8);
        Draw.Rect(
          nvg,
          x,
          y,
          colW,
          rowH,
          fallback(
            when(known, () => C.WHITE),
            () => ({ 1: 208, 2: 196, 3: 184, 4: 255 })
          ),
          8
        );
        if (present(known)) {
          Draw.Rect(nvg, x + 8, y + 8, colW - 16, 104, { 1: 244, 2: 232, 3: 206, 4: 255 }, 6);
          Art.Draw(nvg, cat.portrait, x + colW / 2, y + 60, 88, 88);
          Art.Text(nvg, cat.name, x + colW / 2, y + 126, 16, C.INK, 'center', 'middle');
          Art.Text(nvg, cat.title, x + colW / 2, y + 144, 10, C.INK_SOFT, 'center', 'middle');
          // 进度条
          Draw.Bar(nvg, x + 16, y + 157, colW - 60, 8, have / total, C.YELLOW);
          Art.Text(
            nvg,
            String(have) + (String('/') + total),
            x + colW - 12,
            y + 161,
            11,
            C.INK,
            'right',
            'middle'
          );
        } else {
          // 未遇见
          nvgBeginPath(nvg);
          nvgCircle(nvg, x + colW / 2, y + 60, 36);
          nvgFillColor(nvg, nvgRGBA(152, 138, 134, 255));
          nvgFill(nvg);
          Art.Text(
            nvg,
            '?',
            x + colW / 2,
            y + 62,
            38,
            { 1: 208, 2: 196, 3: 184, 4: 255 },
            'center',
            'middle'
          );
          Art.Text(nvg, '未遇见的猫', x + colW / 2, y + 126, 14, C.INK_SOFT, 'center', 'middle');
          Art.Text(nvg, cat.needText, x + colW / 2, y + 148, 10, C.INK_SOFT, 'center', 'middle');
        }
        app.Hot(x, y, colW, rowH, function () {
          if (present(known)) {
            modal.catId = cat.id;
            Sound.Play('ui_click', 0.4);
          } else {
            app.Toast('先按提示布置猫屋，把它吸引来吧～');
          }
        });
      }
    } else {
      // 单只猫的回忆列表
      let cat = selCat;
      // 返回
      let [bx, by] = [px + 12, py + 54];
      Draw.Button(nvg, bx, by, 88, 36, '← 返回', { bg: C.WALL, fontSize: 13 });
      app.Hot(bx, by, 88, 36, function () {
        modal.catId = undefined;
        Sound.Play('ui_click', 0.4);
      });
      let [have, total] = values(Game.CollectionFor(cat.id));
      Art.Text(
        nvg,
        String(cat.title) + (String(' · ') + (String(have) + (String('/') + total))),
        px + pw - 20,
        by + 18,
        13,
        C.INK_SOFT,
        'right',
        'middle'
      );
      // 只滚动照片，给返回按钮和底部进度留出固定区域。
      let [listX, listY] = [px + 12, py + 104];
      let [listW, listH] = [pw - 24, py + ph - 52 - listY];
      let [rowH, gap, shadow] = [118, 8, 3];
      let contentH = sizeOf(cat.moments) * (rowH + gap) - gap + shadow;
      if (!present(modal.scroll) || modal.scroll.catId !== cat.id) {
        modal.scroll = { catId: cat.id, offset: 0 };
      }
      let scroll = modal.scroll;
      scroll.limit = Math.max(0, contentH - listH);
      scroll.offset = Math.min(scroll.offset, scroll.limit);
      let cardW = listW;
      if (scroll.limit > 0) {
        cardW = listW - 9;
        app.Hot(listX, listY, listW, listH, undefined, { scroll: scroll });
      }
      nvgSave(nvg);
      nvgIntersectScissor(nvg, listX, listY, listW, listH);
      for (let i = 1, items8 = cat.moments; items8[i] !== undefined; i++) {
        let m = items8[i];
        let ry = listY + (i - 1) * (rowH + gap) - Math.floor(scroll.offset + 0.5);
        let unlocked = Game.HasMoment(cat.id, m.key);
        Draw.Rect(nvg, listX, ry + shadow, cardW, rowH, C.INK, 8);
        Draw.Rect(nvg, listX, ry, cardW, rowH, C.WHITE, 8);
        // 照片缩略框
        let [fx, fy, fw, fh] = [px + 20, ry + 9, 100, 100];
        Draw.Rect(
          nvg,
          fx,
          fy,
          fw,
          fh,
          present(unlocked) ? { 1: 236, 2: 244, 3: 238, 4: 255 } : { 1: 222, 2: 214, 3: 204, 4: 255 },
          4
        );
        if (present(unlocked)) {
          let spriteKey = fallback(D.MOMENT_SPRITE[m.key], () => m.key);
          Art.Draw(
            nvg,
            String('Images/cats/') + (String(cat.id) + (String('_') + (String(spriteKey) + '.png'))),
            fx + fw / 2,
            fy + fh / 2,
            80,
            80,
            photoAnchors[spriteKey]
          );
        } else {
          Art.Text(
            nvg,
            '?',
            fx + fw / 2,
            fy + fh / 2,
            42,
            { 1: 176, 2: 164, 3: 154, 4: 255 },
            'center',
            'middle'
          );
        }
        nvgBeginPath(nvg);
        nvgRect(nvg, fx, fy, fw, fh);
        nvgStrokeColor(nvg, nvgRGBA(74, 58, 74, 255));
        nvgStrokeWidth(nvg, 2);
        nvgStroke(nvg);
        let tx = fx + fw + 14;
        if (present(unlocked)) {
          Art.Text(nvg, m.title, tx, ry + 28, 16, C.INK, 'left', 'middle');
          Art.Text(nvg, m.caption, tx, ry + 54, 11, C.INK_SOFT, 'left', 'middle');
          let momentKey = String(cat.id) + (String(':') + m.key);
          let rec = Game.state.moments[momentKey];
          Art.Text(
            nvg,
            fallback(
              when(rec, () => rec.time),
              () => ''
            ),
            tx,
            ry + 78,
            10,
            C.MUTED,
            'left',
            'middle'
          );
        } else {
          let hint = fallback(
            when(m.rule, () => m.rule.hint),
            () => '日常动作，无需布置'
          );
          Art.Text(nvg, '待解锁', tx, ry + 32, 15, C.INK_SOFT, 'left', 'middle');
          Art.Text(nvg, hint, tx, ry + 58, 12, C.INK_SOFT, 'left', 'middle');
          Art.Text(
            nvg,
            String('等') + (String(cat.name) + (String(D.MomentAction(m)) + '时拍照')),
            tx,
            ry + 82,
            11,
            C.INK_SOFT,
            'left',
            'middle'
          );
        }
      }
      nvgRestore(nvg);
      if (scroll.limit > 0) {
        let thumbH = Math.max(24, (listH * listH) / contentH);
        let thumbY = listY + ((listH - thumbH) * scroll.offset) / scroll.limit;
        Draw.Rect(nvg, listX + listW - 4, listY, 4, listH, C.WALL_D, 2);
        Draw.Rect(nvg, listX + listW - 4, thumbY, 4, thumbH, C.INK_SOFT, 2);
        Art.Text(nvg, '上下滑动', listX + listW - 2, py + ph - 34, 11, C.INK_SOFT, 'right', 'middle');
      }
      Art.Text(
        nvg,
        String('拍照收集进度 ') + (String(Game.MomentCount()) + (String(' / ') + D.TotalMoments())),
        px + pw / 2,
        py + ph - 34,
        13,
        C.INK_SOFT,
        'center',
        'middle'
      );
    }
  }
  // 布置：从已拥有的家具中摆放，按实例收起。
  function PlaceList() {
    let list = {};
    for (let ignored3 = 1, items9 = D.SHOP_TABS; items9[ignored3] !== undefined; ignored3++) {
      let tab = items9[ignored3];
      if (tab.id !== 'snack') {
        for (let ignored4 = 1, items10 = D.TAB_ITEMS[tab.id]; items10[ignored4] !== undefined; ignored4++) {
          let id = items10[ignored4];
          if (present(Game.HasItem(id))) {
            list[sizeOf(list) + 1] = D.ITEMS[id];
          }
        }
      }
    }
    return list;
  }
  function PositionLabel(slot) {
    let [x, y] = values(Game.GetPlacedPosition(slot));
    if (!present(x) || !present(y)) {
      return '初始位置';
    }
    let side = x < W / 3 ? '左边' : x > (2 * W) / 3 ? '右边' : '中间';
    if (present(Game.PlacedItem(slot).wall)) {
      return String(side) + ' · 墙上';
    }
    if (y < D.ROOM_FLOOR_Y) {
      return String(side) + ' · 上方';
    }
    if (y < (D.ROOM_FLOOR_Y + D.ROOM_NAV_Y) / 2) {
      return String(side) + ' · 靠后';
    }
    return String(side) + ' · 靠前';
  }
  function DrawPlace(app, nvg, modal) {
    let [px, py, pw, ph] = [14, 110, W - 28, 610];
    BeginPanel(app, nvg, modal, px, py, pw, ph, '布置猫屋');
    let [styles, placed] = [PlaceList(), Game.PlacedList()];
    let total = 0;
    for (let ignored5 = 1, items11 = styles; items11[ignored5] !== undefined; ignored5++) {
      let item = items11[ignored5];
      total = total + Game.OwnedCount(item.id);
    }
    let showingPlaced = modal.showPlaced === true;
    function Tab(x, label, showPlaced) {
      ActionButton(
        app,
        nvg,
        x,
        py + 56,
        (pw - 34) / 2,
        38,
        label,
        fallback(
          when(showingPlaced === showPlaced, () => C.YELLOW),
          () => C.WALL
        ),
        function () {
          [modal.showPlaced, modal.page] = [showPlaced, 1];
          Sound.Play('ui_click', 0.35);
        }
      );
    }
    Tab(px + 12, String('已拥有  ') + (String(total) + ' 件'), false);
    Tab(W / 2 + 5, String('已摆放  ') + (String(sizeOf(placed)) + ' 件'), true);
    let list = fallback(
      when(showingPlaced, () => placed),
      () => styles
    );
    let [offset, rows, pages] = values(PageRange(modal, sizeOf(list), 4));
    if (rows === 0) {
      Art.Text(nvg, '猫屋里还没有家具', W / 2, py + 228, 16, C.INK, 'center', 'middle');
      Art.Text(nvg, '在「已拥有」里挑一件摆上吧', W / 2, py + 260, 13, C.INK_SOFT, 'center', 'middle');
    }
    // 序号沿用清单顺序，食盆的编号与喂食页一致。
    let ordinals = {};
    if (present(showingPlaced)) {
      let seen = {};
      for (let i = 1, items12 = placed; items12[i] !== undefined; i++) {
        let entry = items12[i];
        let key = entry.item.tab === 'bowl' ? 'bowl' : entry.id;
        seen[key] = fallback(seen[key], () => 0) + 1;
        ordinals[i] = seen[key];
      }
    }
    for (let i = 1, limit13 = rows; i <= limit13; i += 1) {
      let entry = list[offset + i];
      let item = fallback(
        when(showingPlaced, () => entry.item),
        () => entry
      );
      let [count, owned] = [Game.PlacedCount(item.id), Game.OwnedCount(item.id)];
      let y = py + 108 + (i - 1) * 84;
      let title = item.name;
      let detail;
      if (present(showingPlaced)) {
        if (item.tab === 'bowl' || count > 1) {
          title = String(item.name) + (String(' ') + (String(ordinals[offset + i]) + ' 号'));
        }
        if (item.tab === 'bowl') {
          detail =
            String('食物  ') +
            (String(Game.BowlFishCount(entry.slot)) +
              (String(' / ') + (String(Game.FoodCap(entry.slot)) + ' 份')));
        } else {
          detail = PositionLabel(entry.slot);
        }
      } else if (present(item.cap)) {
        title = String(title) + (String(' · 每盆 ') + (String(item.cap) + ' 份'));
      }
      Draw.Rect(nvg, px + 12, y + 3, pw - 24, 76, C.INK, 8);
      Draw.Rect(nvg, px + 12, y, pw - 24, 76, C.WHITE, 8);
      Draw.Rect(nvg, px + 20, y + 9, 58, 58, C.CREAM, 6);
      FurnitureIcon(nvg, item, px + 49, y + 38, 50);
      Art.Text(nvg, title, px + 86, y + 26, 14, C.INK, 'left', 'middle');
      if (present(showingPlaced)) {
        Art.Text(nvg, detail, px + 86, y + 51, 12, C.INK_SOFT, 'left', 'middle');
        if (item.tab === 'bowl') {
          ActionButton(app, nvg, px + pw - 160, y + 19, 58, 38, '添鱼', C.TEAL_L, function () {
            Modals.OpenBowl(app, entry.slot);
          });
        }
        ActionButton(app, nvg, px + pw - 94, y + 19, 70, 38, '收起', C.WALL, function () {
          let [ok, msg] = values(Game.Unplace(entry.slot));
          if (present(ok)) {
            Sound.Play('ui_click', 0.4);
            app.Toast(fallback(msg, () => String('已收起') + item.name));
          } else {
            app.Toast(fallback(msg, () => '暂时不能收起'));
          }
        });
      } else {
        DrawQuantity(nvg, px + 86, y + 51, count, owned);
        if (count < owned) {
          ActionButton(app, nvg, px + pw - 104, y + 19, 80, 38, '摆放', C.TEAL_L, function () {
            PlaceItem(app, item);
          });
        } else {
          Art.Text(nvg, '已摆完', px + pw - 64, y + 38, 13, C.INK_SOFT, 'center', 'middle');
        }
      }
    }
    let tip = present(showingPlaced)
      ? '收起食盆后，里面的鱼会放回冰箱'
      : '把家具拖到屏幕底部，就能放回储物柜';
    Art.Text(nvg, tip, W / 2, py + ph - 148, 12, C.INK_SOFT, 'center', 'middle');
    ActionButton(app, nvg, W / 2 - 75, py + ph - 122, 150, 40, '打开储物柜', C.YELLOW, function () {
      app.OpenModal({ kind: 'shop', tab: 'bed', page: 1 });
      Sound.Play('ui_click', 0.4);
    });
    DrawPager(nvg, app, px, py, pw, ph, py + ph - 58, pages, modal.page, function (p) {
      modal.page = p;
    });
  }
  // 食盆按实例切换，冰箱由所有食盆共享。
  function DrawBowl(app, nvg, modal) {
    let [px, py, pw, ph] = [24, 122, W - 48, 594];
    BeginPanel(app, nvg, modal, px, py, pw, ph, '给猫猫准备一碗鱼');
    let bowls = Game.Bowls();
    let invCount = Game.TotalFishCount();
    if (sizeOf(bowls) === 0) {
      let clay = D.ITEMS.bowl_clay;
      modal.slot = undefined;
      FurnitureIcon(nvg, clay, W / 2, py + 165, 92);
      Art.Text(nvg, '猫屋里还没有食盆', W / 2, py + 231, 17, C.INK, 'center', 'middle');
      Art.Text(
        nvg,
        String('冰箱里有 ') + (String(invCount) + ' 条鱼，摆好食盆就能添鱼了'),
        W / 2,
        py + 265,
        13,
        C.INK_SOFT,
        'center',
        'middle'
      );
      ActionButton(app, nvg, W / 2 - 86, py + 309, 172, 44, '摆回陶土食盆', C.TEAL_L, function () {
        modal.slot = PlaceItem(app, clay);
        modal.page = 1;
      });
      return;
    }
    let index = 1;
    for (let i = 1, items14 = bowls; items14[i] !== undefined; i++) {
      let bowl = items14[i];
      if (bowl.slot === modal.slot) {
        index = i;
        break;
      }
    }
    let current = bowls[index];
    let slot = current.slot;
    modal.slot = slot;
    let navY = py + 56;
    function SwitchBowl(step) {
      modal.slot = bowls[modulo(index - 1 + step, sizeOf(bowls)) + 1].slot;
      modal.page = 1;
      Sound.Play('ui_click', 0.35);
    }
    if (sizeOf(bowls) > 1) {
      ActionButton(app, nvg, px + 16, navY, 64, 38, '上一个', C.WALL, function () {
        SwitchBowl(-1);
      });
      ActionButton(app, nvg, px + pw - 80, navY, 64, 38, '下一个', C.WALL, function () {
        SwitchBowl(1);
      });
    }
    Art.Text(
      nvg,
      String(current.item.name) + (String('   ') + (String(index) + (String(' / ') + sizeOf(bowls)))),
      W / 2,
      navY + 19,
      15,
      C.INK,
      'center',
      'middle'
    );
    let [cap, total] = [Game.FoodCap(slot), Game.BowlFishCount(slot)];
    let contents = Game.BowlContents(slot);
    let bowlY = py + 108;
    Draw.Rect(nvg, px + 14, bowlY, pw - 28, 118, C.CREAM, 8);
    Art.Text(nvg, '这盆里的食物', px + 26, bowlY + 20, 13, C.INK, 'left', 'middle');
    Art.Text(
      nvg,
      String(total) + (String(' / ') + (String(cap) + ' 份')),
      px + pw - 26,
      bowlY + 20,
      13,
      C.INK,
      'right',
      'middle'
    );
    if (sizeOf(contents) === 0) {
      let hint = invCount > 0 ? '挑一条鱼放进来吧' : '食盆空空的';
      Art.Text(nvg, hint, W / 2, bowlY + 70, 13, C.INK_SOFT, 'center', 'middle');
    } else {
      let step = Math.min(74, (pw - 32) / sizeOf(contents));
      for (let i = 1, items15 = contents; items15[i] !== undefined; i++) {
        let entry = items15[i];
        let x = W / 2 + (i - (sizeOf(contents) + 1) / 2) * step;
        Art.Draw(nvg, entry.def.img, x, bowlY + 59, 40, 36);
        Art.Text(
          nvg,
          String(entry.def.name) + (String(' ×') + entry.count),
          x,
          bowlY + 94,
          10,
          C.INK_SOFT,
          'center',
          'middle'
        );
      }
    }
    let list = {};
    for (let ignored6 = 1, items16 = D.CATCH_ORDER; items16[ignored6] !== undefined; ignored6++) {
      let id = items16[ignored6];
      let def = D.CATCH[id];
      let count = fallback(Game.state.fish[id], () => 0);
      if (present(def) && def.kind === 'fish' && present(def.keep) && count > 0) {
        list[sizeOf(list) + 1] = { id: id, def: def, count: count };
      }
    }
    Art.Text(nvg, '共享冰箱', px + 18, py + 246, 13, C.INK, 'left', 'middle');
    Art.Text(
      nvg,
      String('共 ') + (String(invCount) + ' 条鱼'),
      px + pw - 18,
      py + 246,
      13,
      C.INK_SOFT,
      'right',
      'middle'
    );
    let [offset, rows, pages] = values(PageRange(modal, sizeOf(list), 4));
    if (rows === 0) {
      Art.Text(nvg, '冰箱空啦，去湖边钓几条鱼吧', W / 2, py + 364, 13, C.INK_SOFT, 'center', 'middle');
    }
    for (let i = 1, limit17 = rows; i <= limit17; i += 1) {
      let entry = list[offset + i];
      let y = py + 266 + (i - 1) * 59;
      Draw.Rect(nvg, px + 14, y, pw - 28, 52, C.WHITE, 7);
      Art.Draw(nvg, entry.def.img, px + 44, y + 26, 42, 36);
      Art.Text(
        nvg,
        String(entry.def.name) + (String(' ×') + entry.count),
        px + 76,
        y + 26,
        15,
        C.INK,
        'left',
        'middle'
      );
      let full = total >= cap;
      ActionButton(
        app,
        nvg,
        px + pw - 104,
        y + 7,
        78,
        36,
        present(full) ? '食盆已满' : '放一条',
        C.TEAL_L,
        when(
          !present(full),
          () =>
            function () {
              let [added, reason] = values(Game.PutFishInBowl(entry.id, 1, slot));
              if (added > 0) {
                Sound.Play('mc_plop', 0.55);
                app.Toast(
                  String('已把') + (String(entry.def.name) + (String('放入') + (String(index) + ' 号食盆'))),
                  entry.def.img
                );
              } else {
                app.Toast(fallback(reason, () => '暂时无法添鱼'));
              }
            }
        )
      );
    }
    if (pages > 1) {
      DrawPager(nvg, app, px, py, pw, ph, py + ph - 60, pages, modal.page, function (p) {
        modal.page = p;
      });
    } else {
      let hint =
        total >= cap && sizeOf(bowls) > 1 ? '这盆满啦，可以换个食盆添鱼' : '猫咪会自己来吃鱼，记得抓拍哦';
      Art.Text(nvg, hint, W / 2, py + ph - 47, 12, C.INK_SOFT, 'center', 'middle');
    }
  }
  // 确认重新开始
  function DrawConfirmReset(app, nvg, modal) {
    let [px, py, pw, ph] = [48, 280, W - 96, 250];
    BeginPanel(app, nvg, modal, px, py, pw, ph, '重新开始');
    Art.Text(nvg, '要重新开始吗？', px + pw / 2, py + 86, 18, C.INK, 'center', 'middle');
    Art.Text(
      nvg,
      '金币、家具、猫咪和回忆都会清空哦。',
      px + pw / 2,
      py + 120,
      12,
      C.INK_SOFT,
      'center',
      'middle'
    );
    let [bw, bh] = [110, 44];
    Draw.Button(nvg, px + 22, py + 160, bw, bh, '取消', { bg: C.WALL, fontSize: 15 });
    app.Hot(px + 22, py + 160, bw, bh, function () {
      app.CloseModal();
    });
    Draw.Button(nvg, px + pw - 22 - bw, py + 160, bw, bh, '确定', { bg: C.CORAL, fg: C.WHITE, fontSize: 15 });
    app.Hot(px + pw - 22 - bw, py + 160, bw, bh, function () {
      Game.Reset();
      Game.Save();
      app.CloseModal();
      app.Toast('已重新开始，去湖边钓鱼吧！');
    });
  }
  Modals.OpenBowl = function (app, slot) {
    let modal = { kind: 'bowl', slot: slot, page: 1 };
    app.OpenModal(modal);
    return modal;
  };
  Modals.Draw = function (app, nvg, modal) {
    if (modal.kind === 'bowl') {
      DrawBowl(app, nvg, modal);
    } else if (modal.kind === 'note') {
      DrawNote(app, nvg, modal);
    } else if (modal.kind === 'sell') {
      DrawSell(app, nvg, modal);
    } else if (modal.kind === 'shop') {
      DrawShop(app, nvg, modal);
    } else if (modal.kind === 'album') {
      DrawAlbum(app, nvg, modal);
    } else if (modal.kind === 'place') {
      DrawPlace(app, nvg, modal);
    } else if (modal.kind === 'confirmReset') {
      DrawConfirmReset(app, nvg, modal);
    }
  };
  return Modals;
})();

modules['game.App'] = (function () {
  // 应用状态机：场景、弹窗、点击热区、吐司提示与转场
  let D = modules['game.Data'];
  let Game = modules['game.Game'];
  let Sound = modules['game.Sound'];
  let Lake = modules['scenes.Lake'];
  let House = modules['scenes.House'];
  let Modals = modules['ui.Modals'];
  let App = {};
  App.scene = 'title';
  App.modal = undefined;
  App.t = 0;
  App.hotspots = {};
  App.next_ = {};
  App.toasts = {};
  App.pressed = undefined;
  App.fade = { alpha: 0, dir: 0, pending: undefined };
  App.offsetX = 0;
  App.offsetY = 0;
  App.showcase = false;
  App.Init = function () {
    Game.Load();
    App.scene = 'title';
    App.modal = undefined;
    App.t = 0;
    App.toasts = {};
    App.pressed = undefined;
    App.fade = { alpha: 0, dir: 0, pending: undefined };
    [App.hotspots, App.next_] = [{}, {}];
    [App.pressHotspot, App.pressFurniture] = [undefined, undefined];
    // 监听游戏事件：新猫到访提示
    Game.On('OnCatArrived', function (cat) {
      App.Toast(
        String('新客人 ') + (String(cat.name) + ' 来到猫屋啦！'),
        String('Images/cats/') + (String(cat.id) + '_head.png')
      );
      Sound.Play('mc_meow', 0.5);
    });
    Lake.Init(App);
    House.Init(App);
    Game.On('OnFoodEmpty', function () {
      App.Toast('食盆空啦，记得添点鱼或零食～');
    });
  };
  App.ExitPhoto = function () {
    if (App.scene === 'house') {
      House.ExitPhoto(App);
    }
  };
  App.Hot = function (x, y, w, h, fn, opts) {
    App.next_[sizeOf(App.next_) + 1] = { x: x, y: y, w: w, h: h, fn: fn, opts: fallback(opts, () => ({})) };
  };
  App.Toast = function (text, img) {
    append(App.toasts, { text: text, img: img, t: 0, dur: 2.8 });
    if (sizeOf(App.toasts) > 3) {
      removeAt(App.toasts, 1);
    }
  };
  // 切换场景（带淡入淡出）
  App.GoScene = function (name) {
    App.OnPointerCancel();
    if (App.fade.dir !== 0) {
      App.fade.pending = name;
      return;
    }
    App.fade.pending = name;
    App.fade.dir = 1;
    App.modal = undefined;
    App.ExitPhoto();
  };
  function SwitchScene(name) {
    App.scene = name;
    if (name === 'lake') {
      Lake.Enter(App);
    } else if (name === 'house') {
      House.Enter(App);
    }
  }
  App.Update = function (dt) {
    if (dt > 0.1) {
      dt = 0.1;
    }
    App.t = App.t + dt;
    let f = App.fade;
    if (f.dir === 1) {
      f.alpha = f.alpha + dt * 3.2;
      if (f.alpha >= 1) {
        f.alpha = 1;
        let pending = f.pending;
        f.pending = undefined;
        f.dir = -1;
        if (present(pending)) {
          SwitchScene(pending);
          if (pending === 'house' && present(App.pendingHomeResult)) {
            let result = App.pendingHomeResult;
            App.pendingHomeResult = undefined;
            App.modal = { kind: 'sell', result: result };
          }
        }
      }
    } else if (f.dir === -1) {
      f.alpha = f.alpha - dt * 3.0;
      if (f.alpha <= 0) {
        f.alpha = 0;
        f.dir = 0;
      }
    }
    for (let i = sizeOf(App.toasts), limit1 = 1; i >= limit1; i += -1) {
      let t = App.toasts[i];
      t.t = t.t + dt;
      if (t.t >= t.dur) {
        removeAt(App.toasts, i);
      }
    }
    if (App.scene === 'lake') {
      Lake.Update(App, dt);
    } else if (App.scene === 'house') {
      House.Update(App, dt);
    }
  };
  // 收集本帧热区并结束收集
  App.EndFrame = function () {
    App.hotspots = App.next_;
    App.next_ = {};
  };
  function DrawToasts(nvg) {
    let x = D.DESIGN_W / 2;
    let baseY = 74;
    for (let i = 1, items2 = App.toasts; items2[i] !== undefined; i++) {
      let t = items2[i];
      let slideIn = Math.min(1, t.t / 0.18);
      let slideOut = Math.min(1, Math.max(0, (t.dur - t.t) / 0.25));
      let a = Math.min(slideIn, slideOut);
      let y = baseY + (i - 1) * 50 - (1 - a) * 12;
      let textW = modules['game.Art'].TextWidth(nvg, t.text, 14);
      let hasImg = t.img !== undefined;
      let w = textW + 28 + (present(hasImg) ? 34 : 0);
      let x0 = x - w / 2;
      nvgSave(nvg);
      nvgGlobalAlpha(nvg, a);
      nvgBeginPath(nvg);
      nvgRoundedRect(nvg, x0, y + 3, w, 38, 6);
      nvgFillColor(nvg, nvgRGBA(60, 44, 62, 200));
      nvgFill(nvg);
      nvgBeginPath(nvg);
      nvgRoundedRect(nvg, x0, y, w, 38, 6);
      nvgFillColor(nvg, nvgRGBA(255, 246, 224, 255));
      nvgFill(nvg);
      nvgStrokeColor(nvg, nvgRGBA(74, 58, 74, 255));
      nvgStrokeWidth(nvg, 2.5);
      nvgStroke(nvg);
      if (present(hasImg)) {
        modules['game.Art'].Draw(nvg, t.img, x0 + 22, y + 19, 28, 28);
        modules['game.Art'].Text(nvg, t.text, x0 + 42, y + 20, 14, D.C.INK, 'left', 'middle');
      } else {
        modules['game.Art'].Text(nvg, t.text, x0 + 14, y + 20, 14, D.C.INK, 'left', 'middle');
      }
      nvgRestore(nvg);
    }
  }
  App.Draw = function (nvg) {
    App.next_ = {};
    if (App.scene === 'title') {
      Lake.DrawTitle(App, nvg);
    } else if (App.scene === 'lake') {
      Lake.Draw(App, nvg);
    } else if (App.scene === 'house') {
      House.Draw(App, nvg);
    }
    if (present(App.modal)) {
      Modals.Draw(App, nvg, App.modal);
    }
    DrawToasts(nvg);
    App.EndFrame();
    // 转场时保留场景可见，避免切换瞬间整屏变黑。
    if (App.fade.alpha > 0.001) {
      nvgBeginPath(nvg);
      nvgRect(nvg, 0, 0, D.DESIGN_W, D.DESIGN_H);
      nvgFillColor(nvg, nvgRGBA(44, 36, 54, Math.floor(64 * App.fade.alpha)));
      nvgFill(nvg);
    }
  };
  function HitHotspot(x, y) {
    for (let i = sizeOf(App.hotspots), limit3 = 1; i >= limit3; i += -1) {
      let h = App.hotspots[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
        return h;
      }
    }
  }
  function ScrollBy(scroll, delta) {
    scroll.offset = Math.max(0, Math.min(scroll.limit, scroll.offset + delta));
  }
  App.OnWheel = function (x, y, delta) {
    let h = HitHotspot(x, y);
    let scroll = when(h, () => h.opts.scroll);
    if (present(scroll) && present(App.modal) && App.modal.scroll === scroll && !present(App.pressHotspot)) {
      ScrollBy(scroll, delta);
    }
  };
  function DragList(down, y, pointerId) {
    if (down.pointerId !== pointerId) {
      return;
    }
    let scroll = down.opts.scroll;
    if (present(App.modal) && App.modal.scroll === scroll) {
      ScrollBy(scroll, down.lastY - y);
      down.lastY = y;
    }
  }
  App.OnPointerCancel = function (pointerId) {
    let down = App.pressHotspot;
    let press = App.pressFurniture;
    if (present(press) && (pointerId === undefined || press.pointerId === pointerId)) {
      House.CancelFurnitureDrag();
      [App.pressFurniture, App.pressHotspot] = [undefined, undefined];
    }
    if (
      present(down) &&
      present(down.opts.scroll) &&
      (pointerId === undefined || down.pointerId === pointerId)
    ) {
      App.pressHotspot = undefined;
    }
  };
  App.OnPointerUp = function (dx, dy, pointerId) {
    if (App.fade.dir !== 0) {
      return;
    }
    if (present(App.pressFurniture) && App.pressFurniture.pointerId !== pointerId) {
      return;
    }
    let down = App.pressHotspot;
    if (present(down) && present(down.opts.scroll)) {
      DragList(down, dy, pointerId);
      if (down.pointerId === pointerId) {
        App.pressHotspot = undefined;
      }
      return;
    }
    App.pressHotspot = undefined;
    if (present(App.pressFurniture) && App.scene === 'house') {
      let press = App.pressFurniture;
      App.pressFurniture = undefined;
      let [dragged, message] = values(House.EndFurnitureDrag(dx, dy));
      if (present(dragged)) {
        if (present(message)) {
          App.Toast(message);
        }
        return;
      }
      if (press.slot === House.HitFurniture(dx, dy)) {
        let item = Game.PlacedItem(press.slot);
        if (present(item) && item.tab === 'bowl') {
          App.OpenModal({ kind: 'bowl', slot: press.slot, page: 1 });
          return;
        }
      }
    }
    // 仅触发按下时命中的热区，抬手时不再重新命中新场景。
    if (
      present(down) &&
      present(down.fn) &&
      dx >= down.x - 12 &&
      dx <= down.x + down.w + 12 &&
      dy >= down.y - 12 &&
      dy <= down.y + down.h + 12
    ) {
      down.fn(down);
    }
  };
  App.StartGame = function () {
    if (App.scene !== 'title' || present(App.modal)) {
      return false;
    }
    App.hotspots = {};
    App.pressed = undefined;
    Sound.Play('ui_click', 0.6);
    SwitchScene('lake');
    if (!present(Game.state.tutorialDone)) {
      App.Toast('先钓几条鱼吧！点湖面抛竿');
      Game.state.tutorialDone = true;
      Game.Save();
    }
    return true;
  };
  App.OnPointerDown = function (dx, dy, pointerId) {
    if (App.fade.dir !== 0) {
      return;
    }
    if (present(App.pressFurniture)) {
      return;
    }
    if (present(App.pressHotspot) && present(App.pressHotspot.opts.scroll)) {
      return;
    }
    App.pressHotspot = undefined;
    if (
      App.scene === 'house' &&
      !present(App.modal) &&
      !present(House.State.photo.active) &&
      !present(House.State.smooth.active)
    ) {
      let slot = House.HitFurniture(dx, dy);
      if (present(slot) && present(first(House.BeginFurnitureDrag(slot, dx, dy)))) {
        App.pressFurniture = { slot: slot, pointerId: pointerId };
      }
    }
    // 轻点仍可与家具上的猫互动，拖动则在抬手时优先结算。
    let h = HitHotspot(dx, dy);
    App.pressHotspot = h;
    if (present(h)) {
      if (present(h.opts.scroll)) {
        [h.pointerId, h.lastY] = [pointerId, dy];
      }
      if (present(h.opts.pressKey)) {
        App.pressed = { key: h.opts.pressKey, t: 0 };
      }
    }
  };
  App.OnPointerMove = function (dx, dy, pointerId) {
    let down = App.pressHotspot;
    if (present(down) && present(down.opts.scroll)) {
      DragList(down, dy, pointerId);
      return;
    }
    App.mouseX = dx;
    App.mouseY = dy;
    if (present(App.pressFurniture) && App.pressFurniture.pointerId === pointerId && App.scene === 'house') {
      House.UpdateFurnitureDrag(dx, dy);
    }
  };
  App.OnKey = function (key) {
    if (App.fade.dir !== 0) {
      return;
    }
    if (key === KEY_ESCAPE) {
      if (present(App.pressFurniture)) {
        App.OnPointerCancel();
      } else if (present(App.modal)) {
        Modals.Close(App);
      } else if (App.scene === 'house' && present(House.State.photo.active)) {
        House.ExitPhoto(App);
      }
      return;
    }
    if (App.scene === 'house' && present(House.State.photo.active) && !present(App.modal)) {
      if (key === KEY_SPACE || key === KEY_RETURN) {
        House.Shutter(App);
      }
    }
  };
  // 弹窗切换（统一入口）
  App.OpenModal = function (modal) {
    App.OnPointerCancel();
    App.modal = modal;
  };
  App.CloseModal = function () {
    App.OnPointerCancel();
    let modal = App.modal;
    App.modal = undefined;
    if (present(modal) && present(modal.onClose)) {
      modal.onClose();
    }
  };
  return App;
})();

return {D:modules["game.Data"], Game:modules["game.Game"], App:modules["game.App"], House:modules["scenes.House"], Lake:modules["scenes.Lake"], Draw:modules["ui.Draw"], Modals:modules["ui.Modals"]};
}
export { createGame, Graphics, Sound, images };
