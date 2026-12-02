// 進入點：頁籤切換、月份切換、各頁面重新繪製、Service Worker 註冊

import * as store from './store.js';
import { currentYM, shiftYM, ymLabel, todayISO } from './util.js';
import * as photos from './photos.js';
import { initEntrySheet, openEntrySheet, isSheetOpen, pendingPhotoIds } from './sheet-entry.js';
import { renderLedger } from './view-ledger.js';
import { renderStats } from './view-stats.js';
import { renderSettings, bindSettings } from './view-settings.js';

const state = {
  tab: 'ledger',
  ym: currentYM(),
  statsType: 'expense',
  catType: 'expense',
};

const $ = (id) => document.getElementById(id);
const views = {
  ledger: $('view-ledger'),
  stats: $('view-stats'),
  settings: $('view-settings'),
};
const titleEl = $('page-title');
const prevBtn = $('prev-month');
const nextBtn = $('next-month');
const thisMonthBtn = $('this-month');
const addBtn = $('add-btn');
const tabButtons = document.querySelectorAll('[data-tab]');

/* ---------- 繪製 ---------- */

function render() {
  const isSettings = state.tab === 'settings';
  titleEl.textContent = isSettings ? '設定' : ymLabel(state.ym);
  prevBtn.hidden = isSettings;
  nextBtn.hidden = isSettings;
  thisMonthBtn.hidden = isSettings || state.ym === currentYM();
  addBtn.hidden = isSettings;

  tabButtons.forEach((b) => {
    if (b.dataset.tab === state.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  for (const [name, el] of Object.entries(views)) el.hidden = name !== state.tab;

  if (state.tab === 'ledger') renderLedger(views.ledger, state.ym);
  else if (state.tab === 'stats') renderStats(views.stats, state.ym, state.statsType);
  else renderSettings(views.settings, state.catType);
}

function setMonth(ym) {
  if (ym === state.ym) return;
  state.ym = ym;
  render();
}

function setTab(tab) {
  if (tab === state.tab) return;
  state.tab = tab;
  render();
  window.scrollTo(0, 0);
}

function openAdd() {
  const defaultDate = state.ym === currentYM() ? todayISO() : `${state.ym}-01`;
  openEntrySheet({ defaultDate });
}

/* ---------- 事件 ---------- */

prevBtn.addEventListener('click', () => setMonth(shiftYM(state.ym, -1)));
nextBtn.addEventListener('click', () => setMonth(shiftYM(state.ym, 1)));
thisMonthBtn.addEventListener('click', () => setMonth(currentYM()));
addBtn.addEventListener('click', openAdd);
tabButtons.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

views.ledger.addEventListener('click', (e) => {
  const entryBtn = e.target.closest('[data-entry-id]');
  if (entryBtn) {
    const entry = store.entriesInMonth(state.ym).find((x) => x.id === entryBtn.dataset.entryId);
    if (entry) openEntrySheet({ entry });
    return;
  }
  if (e.target.closest('[data-action="add"]')) openAdd();
  const goto = e.target.closest('[data-goto]');
  if (goto) setTab(goto.dataset.goto);
});

views.stats.addEventListener('click', (e) => {
  const typeBtn = e.target.closest('[data-stats-type]');
  if (typeBtn) {
    state.statsType = typeBtn.dataset.statsType;
    render();
    return;
  }
  const monthBtn = e.target.closest('[data-ym]');
  if (monthBtn) {
    setMonth(monthBtn.dataset.ym);
    views.stats.querySelector(`[data-ym="${state.ym}"]`)?.focus({ preventScroll: true });
  }
});

bindSettings(views.settings, {
  getCatType: () => state.catType,
  setCatType: (t) => {
    state.catType = t;
    render();
  },
});

// 在明細 / 統計頁左右滑動切換月份
let touchStart = null;
document.querySelector('main').addEventListener(
  'touchstart',
  (e) => {
    touchStart = state.tab !== 'settings' && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  },
  { passive: true },
);
document.querySelector('main').addEventListener(
  'touchend',
  (e) => {
    if (!touchStart) return;
    const dx = e.changedTouches[0].clientX - touchStart.x;
    const dy = e.changedTouches[0].clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) setMonth(shiftYM(state.ym, dx < 0 ? 1 : -1));
  },
  { passive: true },
);

// App 從背景回來時：如果原本停在「本月」，跨月後自動跟上
let lastSeenYM = currentYM();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = currentYM();
  if (now !== lastSeenYM && state.ym === lastSeenYM) state.ym = now;
  lastSeenYM = now;
  render();
});

/* ---------- 啟動 ---------- */

store.init();
store.subscribe(render);

let reloadPending = false;
initEntrySheet({
  onSaved: (date) => setMonth(date.slice(0, 7)),
  onClosed: () => {
    if (reloadPending) location.reload();
  },
});

render();

/**
 * 清掉沒有任何紀錄用到的照片（例如刪除紀錄後沒按復原）。
 * 讀取資料有問題時絕對不清，以免誤刪。
 */
async function cleanupOrphanPhotos() {
  if (store.getLoadProblem() || !store.isPersistent()) return;
  try {
    const all = await photos.allPhotoIds();
    const keep = new Set([...store.referencedPhotoIds(), ...pendingPhotoIds()]);
    const orphans = all.filter((id) => !keep.has(id));
    if (orphans.length) await photos.deletePhotos(orphans);
  } catch (err) {
    console.warn('清理照片失敗', err);
  }
}
cleanupOrphanPhotos();

// 請瀏覽器不要自動清掉資料（iOS 加到主畫面後也會比較穩）
navigator.storage?.persisted?.().then((p) => p || navigator.storage.persist?.()).catch(() => {});

// 離線用的 Service Worker（本機開發時預設關閉，網址加 ?sw 可測試）
const isLocalDev = ['localhost', '127.0.0.1'].includes(location.hostname) && !new URLSearchParams(location.search).has('sw');
if ('serviceWorker' in navigator && !isLocalDev) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // 第一次安裝，不用重新整理
    if (isSheetOpen()) reloadPending = true; // 正在記帳就等關閉面板後再更新
    else location.reload();
  });
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service Worker 註冊失敗', err));
}
