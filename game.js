/* 大湾鸡2048 —— 一套核心逻辑，两套 UI（电脑版/手机版） */
'use strict';

/* ---------- 小鸡数据 ---------- */
const CHICKENS = [
  { id: 'jiewu',    name: '街舞', teacher: true }, // 固定 2048，胜利目标
  { id: 'kungfu',   name: '功夫' },
  { id: 'panni',    name: '叛逆' },
  { id: 'dapan',    name: '大盘' },
  { id: 'niangao',  name: '年糕' },
  { id: 'nuannuan', name: '暖暖' },
  { id: 'pipi',     name: '皮皮' },
  { id: 'fenzong',  name: '粉总' },
  { id: 'meimei',   name: '美美' },
  { id: 'xiguan',   name: '西关' },
  { id: 'guifei',   name: '贵妃' },
  { id: 'tiaowu',   name: '跳舞' },
  { id: 'tiaotiao', name: '跳跳' },
];
const BY_ID = Object.fromEntries(CHICKENS.map(c => [c.id, c]));
const TEACHER = 'jiewu';
const SIZE = 4;
const MAXK = 11;              // 2^11 = 2048
const ANIM_MS = 110;          // 滑动动画时长，与 style.css 的 transition 对应

// 等级 k(1..10) 的格子底色，由浅到深；k=11（街舞）走 .t-teacher 金色
const TIER_COLORS = {
  1: '#fdeef3', 2: '#fcdfe9', 3: '#fbcede', 4: '#f9b7cf', 5: '#f69dbd',
  6: '#ef80a8', 7: '#e46294', 8: '#d34781', 9: '#b9386e', 10: '#9d2b5c',
};

const VEC = {
  up:    { r: -1, c: 0 },
  down:  { r: 1,  c: 0 },
  left:  { r: 0,  c: -1 },
  right: { r: 0,  c: 1 },
};

/* ---------- 状态 ---------- */
let lineup = {};        // k(1..10) -> 小鸡 id；k=11 恒为街舞
let benched = [];       // 本局未登场的 2 只
let tiles = [];         // {id, k, row, col, mergedInto?, pendingK?, dead?}
let nextId = 1;
let achieved = new Set(); // 本局出现过的等级（点亮进化链）
let highestK = 0;         // 本局最高等级 = 得分
let won = false, over = false, locked = false, started = false;
let sessionGallery = [];  // 本次打开网页期间完成的局：{id, k, won}，新的在前

const qs = s => document.querySelector(s);
const avatarSrc = id => 'assets/' + id + '.jpg';
const chickenAt = k => (k === MAXK ? BY_ID[TEACHER] : BY_ID[lineup[k]]);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- 图鉴（localStorage，~1KB） ---------- */
const TZ_KEY = 'dawq2048_tuzhen_v1';
const MODE_KEY = 'dawq2048_uimode';

function loadTz() {
  try {
    const d = JSON.parse(localStorage.getItem(TZ_KEY));
    if (d && typeof d.plays === 'number') return { plays: d.plays, wins: d.wins || 0, tops: d.tops || {} };
  } catch (e) { /* 忽略坏数据 */ }
  return { plays: 0, wins: 0, tops: {} };
}
let tz = loadTz();
function saveTz() {
  try { localStorage.setItem(TZ_KEY, JSON.stringify(tz)); } catch (e) { /* 存不进就算了 */ }
}

/* ---------- 开新局：完全随机抽鸡 + 随机分配等级 ---------- */
function newGame(auto) {
  if (!auto && started && !won && !over && !confirm('当前对局还没结束，确定放弃并开新局？')) return;
  const others = CHICKENS.filter(c => c.id !== TEACHER).map(c => c.id);
  shuffle(others);
  const picked = shuffle(others.slice(0, 10));
  lineup = {};
  picked.forEach((id, i) => { lineup[i + 1] = id; });
  benched = others.slice(10);

  tiles = []; nextId = 1;
  achieved = new Set(); highestK = 0;
  won = false; over = false; locked = false; started = false;
  spawn(); spawn();
  renderAll();
}

function occupiedCells() {
  const s = new Set();
  for (const t of tiles) s.add(t.row * SIZE + t.col);
  return s;
}

function spawn() {
  const occ = occupiedCells();
  const empty = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (!occ.has(r * SIZE + c)) empty.push([r, c]);
  }
  if (!empty.length) return;
  const [r, c] = empty[(Math.random() * empty.length) | 0];
  const k = Math.random() < 0.9 ? 1 : 2; // 经典概率：90% 最低级、10% 次低级
  tiles.push({ id: nextId++, k, row: r, col: c });
  achieved.add(k);
  if (k > highestK) highestK = k;
}

function buildGrid() {
  const g = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  for (const t of tiles) g[t.row][t.col] = t;
  return g;
}

function isStuck() {
  if (tiles.length < SIZE * SIZE) return false;
  const g = buildGrid();
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    if (c + 1 < SIZE && g[r][c + 1].k === g[r][c].k) return false;
    if (r + 1 < SIZE && g[r + 1][c].k === g[r][c].k) return false;
  }
  return true;
}

/* ---------- 移动 + 合成 ---------- */
function move(dir) {
  if (locked || won || over) return;
  const v = VEC[dir];
  const g = buildGrid();
  const rOrder = [0, 1, 2, 3], cOrder = [0, 1, 2, 3];
  if (v.r === 1) rOrder.reverse();
  if (v.c === 1) cOrder.reverse();

  let moved = false;
  const mergedFlag = new Set(); // 本步已合成过的格子，一步一格只合一次

  for (const r of rOrder) for (const c of cOrder) {
    const t = g[r][c];
    if (!t) continue;
    let nr = r, nc = c, mergeTarget = null;
    for (;;) {
      const tr = nr + v.r, tc = nc + v.c;
      if (tr < 0 || tr >= SIZE || tc < 0 || tc >= SIZE) break;
      const o = g[tr][tc];
      if (!o) { nr = tr; nc = tc; continue; }
      if (o.k === t.k && !mergedFlag.has(o.id)) { mergeTarget = o; nr = tr; nc = tc; }
      break;
    }
    if (mergeTarget) {
      mergedFlag.add(mergeTarget.id);
      t.mergedInto = mergeTarget.id;          // 滑过去之后消失
      mergeTarget.pendingK = mergeTarget.k + 1; // 动画结束后升级
      if (nr !== r || nc !== c) g[r][c] = null;
      t.row = nr; t.col = nc;
      achieved.add(mergeTarget.pendingK);
      moved = true; started = true;
    } else if (nr !== r || nc !== c) {
      g[r][c] = null;
      t.row = nr; t.col = nc;
      g[nr][nc] = t;
      moved = true; started = true;
    }
  }

  if (!moved) return;
  locked = true;
  renderTiles(); // 第一阶段：滑动动画

  setTimeout(() => {
    let createdTeacher = false;
    for (const t of tiles) {
      if (t.mergedInto) t.dead = true;
      if (t.pendingK) {
        t.k = t.pendingK;
        t.pendingK = null;
        if (t.k === MAXK) createdTeacher = true;
      }
    }
    tiles = tiles.filter(t => !t.dead);
    spawn();
    highestK = achieved.size ? Math.max(...achieved) : 0;
    renderTiles(); renderMeta();
    if (createdTeacher) { won = true; showResult(true); }
    else if (isStuck()) { over = true; showResult(false); }
    locked = false;
  }, ANIM_MS);
}

/* ---------- UI 构建 ---------- */
const UI_LIST = [];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function buildBoard() {
  const board = el('div', 'board');
  const bg = el('div', 'board-bg');
  for (let i = 0; i < SIZE * SIZE; i++) bg.appendChild(el('div', 'cell'));
  const layer = el('div', 'board-tiles');
  board.append(bg, layer);
  const wrap = el('div', 'board-wrap');
  wrap.appendChild(board);
  bindTouch(wrap);
  return { wrap, layer };
}

function buildHeader(mode) {
  const h = el('header', 'topbar' + (mode === 'mobile' ? ' topbar-m' : ''));
  const logo = el('h1', 'logo');
  const logoImg = el('img', 'logo-img');
  logoImg.src = 'assets/logo.png';
  logoImg.alt = '大湾鸡2048';
  logoImg.draggable = false;
  logo.appendChild(logoImg);
  const btns = el('div', 'topbar-btns');
  const mk = (label, action, cls, title) => {
    const b = el('button', cls, label);
    b.dataset.action = action;
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    return b;
  };
  // 重置按钮：Lucide rotate-ccw-clock 图标 + 文字
  const resetBtn = (cls) => {
    const b = mk('重置', 'reset', cls, '还没输的时候重开一局，本局不计入任何记录');
    b.classList.add('btn-icon');
    b.insertAdjacentHTML('afterbegin',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>');
    return b;
  };
  if (mode === 'desktop') {
    btns.append(
      mk('玩法', 'help', 'btn btn-ghost'),
      mk('图鉴', 'tuzhen', 'btn btn-ghost'),
      resetBtn('btn btn-ghost'),
      mk('新开一局', 'new', 'btn btn-primary'),
      mk('📱 手机版', 'mode', 'btn btn-ghost', '切换到手机版 UI'),
    );
  } else {
    btns.append(
      mk('玩法', 'help', 'btn btn-ghost btn-s'),
      mk('图鉴', 'tuzhen', 'btn btn-ghost btn-s'),
      resetBtn('btn btn-ghost btn-s'),
      mk('新开一局', 'new', 'btn btn-primary btn-s'),
      mk('💻 电脑版', 'mode', 'btn btn-ghost btn-s', '切换到电脑版 UI'),
    );
  }
  h.append(logo, btns);
  return h;
}

function sidePanel(title, bodyCls) {
  const p = el('section', 'panel');
  p.appendChild(el('h3', 'panel-title', title));
  const body = el('div', bodyCls);
  p.appendChild(body);
  return [p, body];
}

const siteFooter = () => el('footer', 'site-footer', '大湾鸡2048 · by:阿Bon');

function buildDesktop(root) {
  root.appendChild(buildHeader('desktop'));
  const main = el('main', 'desktop-main');

  const side = el('aside', 'side');
  const [bestP, bestB] = sidePanel('本局最高', 'best-body');
  const [benchP, benchB] = sidePanel('本局未登场', 'bench-body');
  const [galP, galB] = sidePanel('往局回顾', 'gallery-body gallery-col');
  side.append(bestP, benchP, galP, el('p', 'hint', '方向键 / WASD 移动，相同小鸡会合成升级'));

  const col = el('section', 'board-col');
  const chain = el('div', 'chain');
  const b = buildBoard();
  col.append(chain, b.wrap);
  main.append(side, col);
  root.appendChild(main);
  root.appendChild(siteFooter());
  return { chain, best: bestB, bench: benchB, gallery: galB, layer: b.layer, tileEls: new Map() };
}

function buildMobile(root) {
  root.appendChild(buildHeader('mobile'));
  const main = el('main', 'mobile-main');

  const topRow = el('div', 'm-toprow');
  const best = el('div', 'best-body');
  const bench = el('div', 'bench-body m-bench');
  topRow.append(best, bench);

  const chain = el('div', 'chain');
  const b = buildBoard();
  const hint = el('p', 'hint', '在棋盘上滑动，相同小鸡会合成升级');

  const galP = el('section', 'panel m-gallery');
  galP.appendChild(el('h3', 'panel-title', '往局回顾'));
  const gal = el('div', 'gallery-body gallery-row');
  galP.appendChild(gal);

  main.append(topRow, chain, b.wrap, hint, galP);
  root.appendChild(main);
  root.appendChild(siteFooter());
  return { chain, best, bench, gallery: gal, layer: b.layer, tileEls: new Map() };
}

/* ---------- 渲染 ---------- */
function makeTileEl(t) {
  const e = el('div', 'tile tile-new');
  const inner = el('div', 'tile-inner');
  paintTile(inner, t.k);
  e.appendChild(inner);
  return e;
}

function paintTile(inner, k) {
  inner.dataset.k = k;
  inner.innerHTML = '';
  inner.style.background = TIER_COLORS[k] || '';
  inner.classList.toggle('t-teacher', k === MAXK);
  const img = el('img');
  img.src = avatarSrc(chickenAt(k).id);
  img.alt = '';
  img.draggable = false;
  inner.appendChild(img);
  inner.appendChild(el('span', 'tile-badge', String(2 ** k))); // 本局对应数字角标
}

function renderTiles() {
  const live = new Set(tiles.map(t => t.id));
  for (const ui of UI_LIST) {
    for (const [id, e] of [...ui.tileEls]) {
      if (!live.has(id)) { e.remove(); ui.tileEls.delete(id); }
    }
    for (const t of tiles) {
      let e = ui.tileEls.get(t.id);
      const fresh = !e;
      if (fresh) {
        e = makeTileEl(t);
        e.style.setProperty('--r', t.row);
        e.style.setProperty('--c', t.col);
        ui.layer.appendChild(e);
        ui.tileEls.set(t.id, e);
      } else {
        e.style.setProperty('--r', t.row);
        e.style.setProperty('--c', t.col);
      }
      const inner = e.firstChild;
      if (+inner.dataset.k !== t.k) { // 合成升级：换脸 + 弹一下
        paintTile(inner, t.k);
        inner.classList.remove('pop');
        void inner.offsetWidth;
        inner.classList.add('pop');
      }
    }
  }
}

function renderChain() {
  for (const ui of UI_LIST) {
    ui.chain.innerHTML = '';
    for (let k = 1; k <= MAXK; k++) {
      if (k > 1) ui.chain.appendChild(el('span', 'chain-sep', '→'));
      const c = chickenAt(k);
      const slot = el('div', 'chain-slot' + (achieved.has(k) ? ' lit' : '') + (k === MAXK ? ' chain-teacher' : ''));
      const img = el('img', 'avatar');
      img.src = avatarSrc(c.id);
      img.alt = c.name;
      img.title = k === MAXK ? c.name + '（最高级·胜利目标）' : c.name;
      slot.appendChild(img);
      slot.appendChild(el('span', 'chain-name', c.name));
      ui.chain.appendChild(slot);
    }
  }
}

function renderBest() {
  const k = highestK || 1;
  const c = chickenAt(k);
  for (const ui of UI_LIST) {
    ui.best.innerHTML = '';
    const chip = el('div', 'best-chip');
    const img = el('img', 'avatar' + (k === MAXK ? ' avatar-teacher' : ''));
    img.src = avatarSrc(c.id);
    img.alt = c.name;
    chip.appendChild(img);
    chip.appendChild(el('div', 'best-name', c.name + (k === MAXK ? ' 老师' : '')));
    if (won) chip.appendChild(el('div', 'best-win', '🏆 街舞老师诞生！'));
    ui.best.appendChild(chip);
  }
}

function renderBench() {
  for (const ui of UI_LIST) {
    ui.bench.innerHTML = '';
    for (const id of benched) {
      const c = BY_ID[id];
      const chip = el('div', 'bench-chip');
      const img = el('img', 'avatar');
      img.src = avatarSrc(id);
      img.alt = c.name;
      img.title = c.name + '（本局未登场）';
      chip.appendChild(img);
      chip.appendChild(el('span', 'bench-name', c.name));
      ui.bench.appendChild(chip);
    }
  }
}

function renderGallery() {
  for (const ui of UI_LIST) {
    ui.gallery.innerHTML = '';
    if (!sessionGallery.length) {
      ui.gallery.appendChild(el('p', 'gallery-empty', '完成一局后，本局最高的小鸡会出现在这里'));
      continue;
    }
    sessionGallery.forEach((g, i) => {
      const item = el('div', 'gallery-item');
      const box = el('div', 'gallery-avatar-box');
      const img = el('img', 'avatar' + (g.won ? ' avatar-teacher' : ''));
      img.src = avatarSrc(g.id);
      img.alt = BY_ID[g.id].name;
      img.title = BY_ID[g.id].name + (g.won ? ' · 街舞老师诞生！' : '');
      box.appendChild(img);
      if (g.won) box.appendChild(el('span', 'gallery-crown', '👑'));
      item.appendChild(box);
      item.appendChild(el('span', 'gallery-name', BY_ID[g.id].name));
      ui.gallery.appendChild(item);
    });
  }
}

function renderMeta() { renderChain(); renderBest(); }
function renderAll() { renderTiles(); renderBench(); renderGallery(); renderMeta(); }

/* ---------- 弹层 ---------- */
function openModal(sel) { qs(sel).hidden = false; }
function closeModal(sel) { qs(sel).hidden = true; }
function closeAllModals() { document.querySelectorAll('.modal:not([hidden])').forEach(m => m.hidden = true); }
function anyModalOpen() { return [...document.querySelectorAll('.modal')].some(m => !m.hidden); }

function showResult(winFlag) {
  const c = winFlag ? BY_ID[TEACHER] : chickenAt(highestK);
  qs('#result-avatar').src = avatarSrc(c.id);
  qs('#result-avatar').classList.toggle('avatar-teacher', winFlag);
  qs('#result-crown').style.display = winFlag ? '' : 'none';
  qs('#result-title').textContent = winFlag ? '🎉 胜利！' : '棋盘满啦';
  qs('#result-name').textContent = winFlag ? c.name + ' 老师' : c.name;
  qs('#result-sub').textContent = winFlag
    ? '你把两只 1024 级小鸡合成了传说中的街舞老师！'
    : '本局最高只合到「' + c.name + '」，下局换个随机阵容再试试';

  // 记录：往局画廊（内存）+ 图鉴（localStorage）
  sessionGallery.unshift({ id: c.id, k: highestK, won: winFlag });
  if (sessionGallery.length > 30) sessionGallery.pop();
  tz.plays++;
  if (winFlag) tz.wins++;
  tz.tops[c.id] = (tz.tops[c.id] || 0) + 1;
  saveTz();
  renderGallery();
  setTimeout(() => openModal('#modal-result'), 260);
}

function renderTuzhen() {
  qs('#tuzhen-stats').textContent = '共完成 ' + tz.plays + ' 局 · 街舞老师诞生 ' + tz.wins + ' 次';
  const grid = qs('#tuzhen-grid');
  grid.innerHTML = '';
  const ordered = [BY_ID[TEACHER], ...CHICKENS.filter(c => c.id !== TEACHER)];
  for (const c of ordered) {
    const n = tz.tops[c.id] || 0;
    const item = el('div', 'tuzhen-item' + (n > 0 ? ' owned' : ''));
    const img = el('img', 'avatar');
    img.src = avatarSrc(c.id);
    img.alt = c.name;
    item.appendChild(img);
    item.appendChild(el('div', 'tuzhen-name', c.name));
    item.appendChild(el('div', 'tuzhen-count', (c.id === TEACHER ? '诞生 ×' : '当过最高 ×') + n));
    grid.appendChild(item);
  }
}

/* ---------- 启动页 ---------- */
const splashEl = qs('#splash');
function hideSplash() {
  if (!splashEl || splashEl.classList.contains('hide')) return;
  splashEl.classList.add('hide');
  setTimeout(() => splashEl.remove(), 450);
}
qs('#splash-start').addEventListener('click', hideSplash);

/* ---------- 输入 ---------- */
function bindTouch(wrap) {
  let ts = null;
  wrap.addEventListener('touchstart', e => {
    if (anyModalOpen()) return;
    const t = e.changedTouches[0];
    ts = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  wrap.addEventListener('touchend', e => {
    if (!ts) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - ts.x, dy = t.clientY - ts.y;
    ts = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }, { passive: true });
}

document.addEventListener('keydown', e => {
  if (splashEl && !splashEl.classList.contains('hide')) { // 启动页：回车/空格也可进入
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hideSplash(); }
    return;
  }
  if (anyModalOpen()) {
    if (e.key === 'Escape') closeAllModals();
    return;
  }
  const map = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right',
    W: 'up', S: 'down', A: 'left', D: 'right',
  };
  const dir = map[e.key];
  if (dir) { e.preventDefault(); move(dir); }
});

/* ---------- 版式切换：自动按设备识别，可手动覆盖 ---------- */
// 电脑浏览器 → 电脑版；手机/平板 → 手机版，与窗口大小无关
function detectDevice() {
  if (/Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent)) return 'mobile';
  if (window.matchMedia('(pointer: fine)').matches) return 'desktop'; // 鼠标/触控板为主（含触屏笔记本）
  if (window.matchMedia('(pointer: coarse)').matches) return 'mobile'; // 手指直接点按（手机/平板）
  return 'desktop'; // 兜底按电脑处理
}

let modePref = localStorage.getItem(MODE_KEY) || 'auto'; // auto=跟随设备；desktop/mobile=手动指定

function effectiveMode() { return modePref === 'auto' ? detectDevice() : modePref; }
function applyMode() {
  const m = effectiveMode();
  document.body.classList.toggle('mode-desktop', m === 'desktop');
  document.body.classList.toggle('mode-mobile', m === 'mobile');
}
function toggleMode() {
  modePref = effectiveMode() === 'mobile' ? 'desktop' : 'mobile';
  try { localStorage.setItem(MODE_KEY, modePref); } catch (e) { /* 忽略 */ }
  applyMode();
}

/* ---------- 事件绑定 ---------- */
document.addEventListener('click', e => {
  const closer = e.target.closest('[data-close]');
  if (closer) { closer.closest('.modal').hidden = true; return; }

  const b = e.target.closest('[data-action]');
  if (!b) return;
  switch (b.dataset.action) {
    case 'new': newGame(); break;
    case 'reset': newGame(true); break; // 重置：不确认、不做任何记录
    case 'help': openModal('#modal-help'); break;
    case 'tuzhen': renderTuzhen(); openModal('#modal-tuzhen'); break;
    case 'mode': toggleMode(); break;
  }
});
// 点弹层背景关闭
document.querySelectorAll('.modal').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m) m.hidden = true; });
});
qs('#result-again').addEventListener('click', () => {
  closeModal('#modal-result');
  newGame(true);
});
qs('#tuzhen-clear').addEventListener('click', () => {
  if (confirm('确定清空图鉴记录？此操作不可恢复。')) {
    tz = { plays: 0, wins: 0, tops: {} };
    saveTz();
    renderTuzhen();
  }
});
qs('#help-auto').addEventListener('click', () => {
  modePref = 'auto';
  try { localStorage.removeItem(MODE_KEY); } catch (e) { /* 忽略 */ }
  applyMode();
  closeModal('#modal-help');
});

/* ---------- 启动 ---------- */
UI_LIST.push(buildDesktop(qs('#ui-desktop')));
UI_LIST.push(buildMobile(qs('#ui-mobile')));
applyMode();
newGame(true);

/* 仅供测试的调试接口（不影响正常玩法） */
window.__debug = {
  move,
  place(list) { // list: [k, row, col][]
    tiles = list.map(([k, r, c]) => ({ id: nextId++, k, row: r, col: c }));
    achieved = new Set(tiles.map(t => t.k));
    highestK = achieved.size ? Math.max(...achieved) : 0;
    renderAll();
  },
  state: () => ({
    tiles: tiles.map(t => [t.k, t.row, t.col]),
    lineup, achieved: [...achieved], highestK, won, over,
  }),
};
