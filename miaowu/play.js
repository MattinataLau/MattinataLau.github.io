const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const audio = document.getElementById('audio');
const expand = document.getElementById('expand');
const progress = document.getElementById('progress');
const status = document.getElementById('status');
const key = 'mattina.miaowu.save';
let writable = true;

if (document.referrer.startsWith(location.origin + '/history-blog/')) {
  document.getElementById('back').href = '/history-blog/';
}

// Browser saves never leave this origin. Preserve an unreadable save instead of replacing it.
function temporary() {
  writable = false;
  status.classList.add('warn');
  progress.textContent = '暂时无法存档，本次进度仅保留到关页前';
}
const save = {
  read() {
    try {
      const value = localStorage.getItem(key);
      if (value === null) return;
      const data = JSON.parse(value);
      if (data?.version === 4 && data.owned && data.placed && data.moments) return data;
      temporary();
    } catch { temporary(); }
  },
  save(data) {
    if (!writable) return;
    try { localStorage.setItem(key, JSON.stringify(data)); }
    catch { temporary(); }
  }
};

function failed(error) {
  console.error(error);
  document.getElementById('loading').hidden = false;
  document.getElementById('message').textContent = '没能打开游戏，请刷新后重试。';
  document.getElementById('retry').hidden = false;
}
document.getElementById('retry').onclick = () => location.reload();
expand.hidden = !document.fullscreenEnabled;
expand.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { expand.hidden = true; }
};
document.addEventListener('fullscreenchange', () => {
  expand.setAttribute('aria-pressed', String(!!document.fullscreenElement));
  expand.title = document.fullscreenElement ? '退出全屏' : '全屏';
});

async function start() {
  const { Graphics, Sound, createGame, images } = await import('./game.js');
  await Promise.all([
    document.fonts.load('16px MiaoPixel', '喵屋钓客').catch(() => []),
    Graphics.load(Object.keys(images))
  ]);
  const { App, D } = createGame(Graphics, Sound, save);
  App.Init();
  const width = D.DESIGN_W, height = D.DESIGN_H;
  let muted = false;
  try { muted = localStorage.getItem('mattina.miaowu.mute') === '1'; } catch {}
  function setAudioButton() {
    audio.setAttribute('aria-pressed', String(!muted));
    audio.title = muted ? '开启音效' : '关闭音效';
  }
  setAudioButton();
  audio.onclick = () => {
    muted = !muted;
    setAudioButton();
    if (muted) Sound.pause();
    else { Sound.Init(); Sound.Play('ui_click'); }
    try { localStorage.setItem('mattina.miaowu.mute', muted ? '1' : '0'); } catch {}
  };

  let pointer;
  function point(e) {
    const box = canvas.getBoundingClientRect();
    return [(e.clientX - box.left) * width / box.width, (e.clientY - box.top) * height / box.height];
  }
  function cancel() {
    App.OnPointerCancel(pointer);
    App.pressHotspot = undefined;
    App.pressed = undefined;
    pointer = undefined;
  }
  canvas.onpointerdown = e => {
    if (pointer !== undefined || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    if (!muted) Sound.Init();
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    App.OnPointerDown(...point(e), pointer);
  };
  canvas.onpointermove = e => {
    if (pointer !== undefined && pointer !== e.pointerId) return;
    const [x, y] = point(e);
    App.OnPointerMove(x, y, e.pointerId);
    if (e.pointerType === 'mouse') {
      const hot = Object.values(App.hotspots).some(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
      canvas.style.cursor = hot ? 'pointer' : 'default';
    }
  };
  canvas.onpointerup = e => {
    if (pointer !== e.pointerId) return;
    pointer = undefined;
    App.OnPointerUp(...point(e), e.pointerId);
  };
  canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (pointer === e.pointerId) cancel();
  };
  window.addEventListener('blur', cancel);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? height : height / canvas.clientHeight;
    App.OnWheel(...point(e), e.deltaY * unit);
  }, { passive: false });
  canvas.oncontextmenu = e => e.preventDefault();
  document.addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !['Escape', 'Enter', ' '].includes(e.key)) return;
    if (e.key !== 'Escape' && e.target !== document.body && e.target !== canvas) return;
    e.preventDefault();
    if (!muted) Sound.Init();
    if (App.scene === 'title' && !App.modal && e.key !== 'Escape') App.StartGame();
    else App.OnKey(e.key);
  });

  function resize() {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.max(width, Math.round(box.width * dpr));
    canvas.height = Math.max(height, Math.round(box.height * dpr));
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  let last = performance.now(), frame;
  function draw(now) {
    try {
      const dt = Math.max(0, Math.min((now - last) / 1000, .1));
      last = now;
      App.Update(dt);
      if (App.pressed) {
        App.pressed.t = (App.pressed.t || 0) + dt;
        if (App.pressed.t > .13) App.pressed = undefined;
      }
      App.Draw(ctx);
      frame = requestAnimationFrame(draw);
    } catch (error) { failed(error); }
  }
  document.getElementById('loading').hidden = true;
  draw(last);
  import("./shore.js").then(({paintShore}) => paintShore(Graphics.Art.Get(ctx, "Images/cats/huahua_sleep.png").handle)).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame);
    if (document.hidden) { cancel(); Sound.pause(); }
    else {
      if (!muted) Sound.resume();
      last = performance.now();
      draw(last);
    }
  });
}

start().catch(failed);
