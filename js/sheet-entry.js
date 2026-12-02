// 「記一筆 / 編輯」的底部面板，含自製數字鍵盤（避免 iPhone 鍵盤遮住畫面）與照片

import * as store from './store.js';
import * as photos from './photos.js';
import { todayISO, isValidISODate, round2, money, escapeHTML, uid } from './util.js';
import { toast } from './toast.js';
import { openViewer } from './photo-viewer.js';

const dialog = document.getElementById('entry-sheet');
const form = document.getElementById('entry-form');
const titleEl = document.getElementById('entry-title');
const amountEl = document.getElementById('entry-amount');
const catsEl = document.getElementById('entry-cats');
const dateInput = document.getElementById('entry-date');
const noteInput = document.getElementById('entry-note');
const errorEl = document.getElementById('entry-error');
const photoListEl = document.getElementById('entry-photo-list');
const photoCountEl = document.getElementById('entry-photo-count');
const photoAddEls = form.querySelectorAll('.photo-add');
const saveBtn = form.querySelector('.key-save');
const deleteBtn = form.querySelector('[data-sheet="delete"]');
const typeButtons = form.querySelectorAll('[data-entry-type]');

const MAX_INT_DIGITS = 9;
const MAX_PHOTOS = photos.MAX_PHOTOS_PER_ENTRY;

/**
 * photos: [{ id, status: 'loading' | 'ready' | 'missing', url, isNew, blob, width, height }]
 * removed: 這次編輯移除的舊照片 id（按儲存後才真的刪）
 */
const blankState = () => ({ mode: 'add', id: null, type: 'expense', amount: '', categoryId: null, photos: [], removed: [] });

let state = blankState();
let initialKey = '';
let session = 0; // 每次打開面板 +1，避免舊的非同步工作寫進新的面板
let saving = false;
let hooks = { onSaved: () => {}, onClosed: () => {} };

/* ---------- 金額輸入 ---------- */

function appendDigit(s, ch) {
  const dot = s.indexOf('.');
  if (dot >= 0) return s.length - dot - 1 >= 2 ? s : s + ch;
  if (s === '0') return ch;
  if (s.length >= MAX_INT_DIGITS) return s;
  return s + ch;
}

function pressKey(key) {
  let s = state.amount;
  if (key === 'back') s = s.slice(0, -1);
  else if (key === 'clear') s = '';
  else if (key === '.') {
    if (!s.includes('.')) s = `${s || '0'}.`;
  } else if (/^\d+$/.test(key)) {
    for (const ch of key) s = appendDigit(s, ch);
  }
  state.amount = s;
  clearError();
  renderAmount();
}

function amountText(s) {
  if (!s) return '0';
  const [int, dec] = s.split('.');
  const intText = Number(int || '0').toLocaleString('zh-TW');
  return dec === undefined ? intText : `${intText}.${dec}`;
}

/* ---------- 繪製 ---------- */

function renderAmount() {
  amountEl.textContent = amountText(state.amount);
  amountEl.classList.toggle('is-empty', !state.amount);
}

function renderType() {
  typeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.entryType === state.type)));
  form.dataset.type = state.type;
}

function renderCategories() {
  const list = store.visibleCategories(state.type);
  // 編輯舊紀錄時，原本的分類若已刪除，仍顯示出來讓它保持選取
  const current = state.categoryId && store.getCategory(state.categoryId);
  if (current && current.type === state.type && !list.some((c) => c.id === current.id)) list.push(current);
  catsEl.innerHTML = list
    .map(
      (c) => `<button type="button" class="cat-tile" data-cat="${escapeHTML(c.id)}" aria-pressed="${c.id === state.categoryId}">
        <span class="cat-tile-icon" aria-hidden="true">${escapeHTML(c.icon)}</span>
        <span class="cat-tile-name">${escapeHTML(c.name)}</span>
      </button>`,
    )
    .join('');
}

function renderPhotos() {
  photoListEl.innerHTML = state.photos
    .map((p, i) => {
      if (p.status === 'loading') {
        return `<span class="photo-thumb is-loading" role="img" aria-label="照片處理中"></span>`;
      }
      if (p.status === 'missing') {
        return `<span class="photo-thumb is-missing" role="img" aria-label="第 ${i + 1} 張照片找不到檔案">?</span>`;
      }
      return `<button type="button" class="photo-thumb" data-photo-id="${escapeHTML(p.id)}" aria-label="查看第 ${i + 1} 張照片">
        <img src="${escapeHTML(p.url)}" alt="">
      </button>`;
    })
    .join('');
  const full = state.photos.length >= MAX_PHOTOS;
  photoAddEls.forEach((el) => {
    el.hidden = full;
  });
  photoCountEl.textContent = state.photos.length ? `${state.photos.length} / ${MAX_PHOTOS}` : `最多 ${MAX_PHOTOS} 張`;
}

function render() {
  renderType();
  renderAmount();
  renderCategories();
  renderPhotos();
}

function showError(msg) {
  errorEl.textContent = msg;
}
function clearError() {
  errorEl.textContent = '';
}

/* ---------- 照片 ---------- */

const readyPhotos = () => state.photos.filter((p) => p.status === 'ready');

function releasePhotoURLs() {
  for (const p of state.photos) if (p.url) URL.revokeObjectURL(p.url);
}

async function loadSavedPhotos(token) {
  for (const p of state.photos) {
    if (p.isNew || p.status !== 'loading') continue;
    let blob = null;
    try {
      blob = await photos.getPhotoBlob(p.id);
    } catch (err) {
      console.warn('讀取照片失敗', err);
    }
    if (token !== session || !state.photos.includes(p)) return;
    if (blob) {
      p.url = URL.createObjectURL(blob);
      p.status = 'ready';
    } else {
      p.status = 'missing';
    }
    renderPhotos();
  }
}

async function addFiles(files) {
  const token = session;
  const room = MAX_PHOTOS - state.photos.length;
  if (files.length > room) showError(`每筆最多 ${MAX_PHOTOS} 張照片，多的沒有加入`);
  for (const file of files.slice(0, Math.max(0, room))) {
    const item = { id: uid(), status: 'loading', url: null, isNew: true };
    state.photos.push(item);
    renderPhotos();
    try {
      const { blob, width, height } = await photos.compressImage(file);
      if (token !== session || !state.photos.includes(item)) return;
      Object.assign(item, { blob, width, height, url: URL.createObjectURL(blob), status: 'ready' });
    } catch (err) {
      console.warn('照片處理失敗', err);
      if (token !== session) return;
      state.photos = state.photos.filter((p) => p !== item);
      showError(err.message || '無法讀取這張照片');
    }
    renderPhotos();
  }
}

function removePhoto(id) {
  const item = state.photos.find((p) => p.id === id);
  if (!item) return;
  state.photos = state.photos.filter((p) => p !== item);
  if (!item.isNew) state.removed.push(id);
  if (item.url) URL.revokeObjectURL(item.url);
  renderPhotos();
}

/** 面板裡還沒存檔的照片 id（清理孤兒照片時要避開） */
export const pendingPhotoIds = () => state.photos.map((p) => p.id);

/* ---------- 開關 ---------- */

const changeKey = () =>
  JSON.stringify([state.type, state.amount, state.categoryId, dateInput.value, noteInput.value.trim(), pendingPhotoIds()]);

export function openEntrySheet({ entry = null, defaultDate } = {}) {
  session += 1;
  releasePhotoURLs();
  if (entry) {
    state = {
      ...blankState(),
      mode: 'edit',
      id: entry.id,
      type: entry.type,
      amount: String(entry.amount),
      categoryId: entry.categoryId,
      photos: (entry.photos ?? []).map((id) => ({ id, status: 'loading', url: null, isNew: false })),
    };
    dateInput.value = entry.date;
    noteInput.value = entry.note;
  } else {
    state = { ...blankState(), categoryId: store.lastUsedCategory('expense') };
    dateInput.value = defaultDate || todayISO();
    noteInput.value = '';
  }
  titleEl.textContent = entry ? '編輯紀錄' : '記一筆';
  deleteBtn.hidden = !entry;
  saving = false;
  saveBtn.disabled = false;
  clearError();
  render();
  initialKey = changeKey();
  document.documentElement.classList.add('modal-open');
  dialog.showModal();
  if (state.photos.length) loadSavedPhotos(session);
}

export const isSheetOpen = () => dialog.open;

function closeSheet() {
  if (dialog.open) dialog.close();
}

/** 取消 / 點外面 / Esc：有改過東西就先問一下 */
function requestClose() {
  if (changeKey() !== initialKey && !confirm('還沒儲存，確定要放棄這次的修改嗎？')) return;
  closeSheet();
}

dialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  requestClose();
});

dialog.addEventListener('close', () => {
  document.documentElement.classList.remove('modal-open');
  releasePhotoURLs();
  hooks.onClosed();
});

/* ---------- 儲存 / 刪除 ---------- */

async function save() {
  if (saving) return;
  const amount = round2(Number(state.amount));
  if (!(amount > 0)) return showError('請輸入金額');
  if (!state.categoryId) return showError('請選擇分類');
  const date = dateInput.value;
  if (!isValidISODate(date)) return showError('請選擇日期');
  if (state.photos.some((p) => p.status === 'loading')) return showError('照片還在處理中，請稍等一下');

  saving = true;
  saveBtn.disabled = true;
  const newPhotos = state.photos.filter((p) => p.isNew && p.status === 'ready');
  try {
    await photos.putPhotos(newPhotos);
  } catch (err) {
    console.error('照片儲存失敗', err);
    saving = false;
    saveBtn.disabled = false;
    return showError('照片存不進去，可能是手機空間不足。可以先移除照片再儲存。');
  }

  const payload = {
    type: state.type,
    amount,
    categoryId: state.categoryId,
    date,
    note: noteInput.value,
    photos: state.photos.filter((p) => p.status !== 'loading').map((p) => p.id),
  };
  const editing = state.mode === 'edit';
  const { saved } = editing ? store.updateEntry(state.id, payload) : store.addEntry(payload);
  if (saved && state.removed.length) photos.deletePhotos(state.removed).catch((err) => console.warn(err));

  closeSheet();
  hooks.onSaved(date);
  if (!saved) toast('⚠️ 無法存到手機，關掉 App 後這筆可能會消失');
  else toast(editing ? '已更新' : `已記錄 ${state.type === 'income' ? '收入' : '支出'} ${money(amount)}`);
}

function remove() {
  const { removed } = store.deleteEntry(state.id);
  closeSheet();
  // 照片先留著，按「復原」才能一起回來；下次打開 App 時會清掉沒用到的照片
  if (removed) {
    toast('已刪除這筆紀錄', { actionLabel: '復原', onAction: () => store.restoreEntry(removed) });
  }
}

/* ---------- 事件 ---------- */

export function initEntrySheet(options) {
  hooks = { ...hooks, ...options };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    save();
  });

  form.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.key) pressKey(t.dataset.key);
    else if (t.dataset.entryType && t.dataset.entryType !== state.type) {
      state.type = t.dataset.entryType;
      state.categoryId = store.lastUsedCategory(state.type);
      clearError();
      renderType();
      renderAmount();
      renderCategories();
    } else if (t.dataset.cat) {
      state.categoryId = t.dataset.cat;
      clearError();
      renderCategories();
    } else if (t.dataset.photoId) {
      const start = readyPhotos().findIndex((p) => p.id === t.dataset.photoId);
      openViewer(readyPhotos, Math.max(0, start), removePhoto);
    } else if (t.dataset.sheet === 'cancel') requestClose();
    else if (t.dataset.sheet === 'delete') remove();
  });

  form.addEventListener('change', (e) => {
    const input = e.target;
    if (input.type !== 'file') return;
    const files = [...(input.files ?? [])];
    input.value = '';
    clearError();
    if (files.length) addFiles(files);
  });

  // 點面板外的暗色區域就關閉
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) requestClose();
  });

  // 電腦上也能直接用鍵盤輸入金額
  dialog.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^\d$/.test(e.key) || e.key === '.') pressKey(e.key);
    else if (e.key === 'Backspace') pressKey('back');
    else if (e.key === 'Enter' && e.target === dialog) save();
    else return;
    e.preventDefault();
  });
}
