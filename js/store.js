// 資料層：所有紀錄與分類都存在這支手機的 localStorage

import { uid, round2, isValidISODate, firstGrapheme, TYPE_LABEL } from './util.js';

const KEY = 'shouzhi.data.v1';
const TYPES = ['expense', 'income'];

export const DEFAULT_CATEGORIES = [
  { id: 'e-food', type: 'expense', name: '餐飲', icon: '🍱' },
  { id: 'e-drink', type: 'expense', name: '飲料', icon: '🧋' },
  { id: 'e-transport', type: 'expense', name: '交通', icon: '🚌' },
  { id: 'e-shopping', type: 'expense', name: '購物', icon: '🛍️' },
  { id: 'e-daily', type: 'expense', name: '日用品', icon: '🧻' },
  { id: 'e-housing', type: 'expense', name: '居住', icon: '🏠' },
  { id: 'e-bills', type: 'expense', name: '帳單', icon: '💡' },
  { id: 'e-fun', type: 'expense', name: '娛樂', icon: '🎬' },
  { id: 'e-health', type: 'expense', name: '醫療', icon: '💊' },
  { id: 'e-study', type: 'expense', name: '學習', icon: '📚' },
  { id: 'e-social', type: 'expense', name: '社交', icon: '🎁' },
  { id: 'e-other', type: 'expense', name: '其他', icon: '📦' },
  { id: 'i-salary', type: 'income', name: '薪資', icon: '💼' },
  { id: 'i-bonus', type: 'income', name: '獎金', icon: '🎉' },
  { id: 'i-invest', type: 'income', name: '投資', icon: '📈' },
  { id: 'i-side', type: 'income', name: '兼職', icon: '🧑‍💻' },
  { id: 'i-refund', type: 'income', name: '退款', icon: '↩️' },
  { id: 'i-other', type: 'income', name: '其他', icon: '💰' },
];

const freshData = () => ({
  version: 1,
  entries: [],
  categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
  meta: { lastBackupAt: null },
});

let data = freshData();
let persistent = true;
let loadProblem = null;
const listeners = new Set();

/* ---------- 讀取 / 寫入 ---------- */

export function init() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch (err) {
    console.error('localStorage 無法使用', err);
    persistent = false;
    loadProblem = 'unavailable';
    return;
  }
  if (!raw) return;
  try {
    data = normalize(JSON.parse(raw));
  } catch (err) {
    // 資料壞掉時不要直接覆蓋，先另存一份
    console.error('資料讀取失敗，已另存原始內容', err);
    try {
      localStorage.setItem(`${KEY}.broken-${Date.now()}`, raw);
    } catch {
      /* 空間不足就算了 */
    }
    loadProblem = 'corrupt';
  }
}

function commit() {
  let saved = false;
  if (persistent) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      saved = true;
    } catch (err) {
      console.error('儲存失敗', err);
    }
  }
  listeners.forEach((fn) => fn());
  return saved;
}

export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const isPersistent = () => persistent;
export const getLoadProblem = () => loadProblem;

/* ---------- 驗證 ---------- */

function isValidEntry(e) {
  const amount = Number(e?.amount);
  return (
    e &&
    TYPES.includes(e.type) &&
    Number.isFinite(amount) &&
    amount > 0 &&
    isValidISODate(e.date) &&
    e.categoryId != null
  );
}

function isValidCategory(c) {
  return c && c.id != null && TYPES.includes(c.type) && typeof c.name === 'string' && c.name.trim();
}

/** 照片本身存在 IndexedDB（photos.js），紀錄裡只放照片的 id */
function cleanPhotoIds(list) {
  return Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === 'string' && x))].slice(0, 10) : [];
}

function normalize(obj) {
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.entries)) {
    throw new Error('檔案格式不正確（找不到紀錄資料）');
  }
  const entries = obj.entries.filter(isValidEntry).map((e) => {
    const photos = cleanPhotoIds(e.photos);
    return {
      id: String(e.id ?? uid()),
      type: e.type,
      amount: round2(Number(e.amount)),
      categoryId: String(e.categoryId),
      date: e.date,
      note: typeof e.note === 'string' ? e.note.slice(0, 200) : '',
      createdAt: Number(e.createdAt) || Date.now(),
      ...(photos.length ? { photos } : {}),
    };
  });

  let categories = Array.isArray(obj.categories)
    ? obj.categories.filter(isValidCategory).map((c) => ({
        id: String(c.id),
        type: c.type,
        name: c.name.trim().slice(0, 12),
        icon: firstGrapheme(c.icon || '') || '🏷️',
        ...(c.hidden ? { hidden: true } : {}),
      }))
    : [];
  // 每種類型至少要有一個可用分類
  for (const type of TYPES) {
    if (categories.some((c) => c.type === type && !c.hidden)) continue;
    for (const d of DEFAULT_CATEGORIES.filter((c) => c.type === type)) {
      const existing = categories.find((c) => c.id === d.id);
      if (existing) delete existing.hidden;
      else categories.push({ ...d });
    }
  }
  return {
    version: 1,
    entries,
    categories,
    meta: { lastBackupAt: Number(obj.meta?.lastBackupAt) || null },
  };
}

/* ---------- 查詢 ---------- */

export const entryCount = () => data.entries.length;
export const entriesInMonth = (ym) => data.entries.filter((e) => e.date.startsWith(ym));

export function sortEntries(list) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

export function totals(list) {
  let income = 0;
  let expense = 0;
  for (const e of list) {
    if (e.type === 'income') income += e.amount;
    else expense += e.amount;
  }
  return { income: round2(income), expense: round2(expense), balance: round2(income - expense) };
}

export function getCategory(id) {
  return data.categories.find((c) => c.id === id) ?? { id, type: 'expense', name: '未分類', icon: '❔', hidden: true };
}

export const visibleCategories = (type) => data.categories.filter((c) => c.type === type && !c.hidden);

/** 最近一次用過的分類，沒有就用第一個 */
export function lastUsedCategory(type) {
  let latest = null;
  for (const e of data.entries) {
    if (e.type !== type) continue;
    if (!latest || e.createdAt > latest.createdAt) latest = e;
  }
  const visible = visibleCategories(type);
  if (latest && visible.some((c) => c.id === latest.categoryId)) return latest.categoryId;
  return visible[0]?.id ?? null;
}

export const lastBackupAt = () => data.meta.lastBackupAt;

/** 所有紀錄用到的照片 id */
export const referencedPhotoIds = () => new Set(data.entries.flatMap((e) => e.photos ?? []));

/* ---------- 紀錄 ---------- */

function cleanPayload({ type, amount, categoryId, date, note, photos }) {
  const ids = cleanPhotoIds(photos);
  return {
    type,
    amount: round2(amount),
    categoryId,
    date,
    note: (note ?? '').trim().slice(0, 200),
    ...(ids.length ? { photos: ids } : {}),
  };
}

export function addEntry(payload) {
  const entry = { id: uid(), ...cleanPayload(payload), createdAt: Date.now() };
  data.entries.push(entry);
  return { entry, saved: commit() };
}

export function updateEntry(id, payload) {
  const entry = data.entries.find((e) => e.id === id);
  if (!entry) throw new Error('找不到這筆紀錄');
  delete entry.photos;
  Object.assign(entry, cleanPayload(payload));
  return { entry, saved: commit() };
}

export function deleteEntry(id) {
  const i = data.entries.findIndex((e) => e.id === id);
  if (i < 0) return { removed: null, saved: true };
  const [removed] = data.entries.splice(i, 1);
  return { removed, saved: commit() };
}

export function restoreEntry(entry) {
  if (!data.entries.some((e) => e.id === entry.id)) data.entries.push(entry);
  return commit();
}

/* ---------- 分類 ---------- */

export function addCategory(type, name, icon) {
  const cleanName = name.trim().slice(0, 12);
  if (!cleanName) throw new Error('請輸入分類名稱');
  const cleanIcon = firstGrapheme(icon) || '🏷️';
  const sameName = data.categories.find((c) => c.type === type && c.name === cleanName);
  if (sameName && !sameName.hidden) throw new Error(`${TYPE_LABEL[type]}已經有「${cleanName}」這個分類`);
  if (sameName) {
    // 之前刪掉的同名分類，直接復原，舊紀錄也會接回來
    delete sameName.hidden;
    sameName.icon = cleanIcon;
  } else {
    data.categories.push({ id: uid(), type, name: cleanName, icon: cleanIcon });
  }
  return commit();
}

/** 分類只做「隱藏」，舊紀錄還是能顯示原本的名稱 */
export function hideCategory(id) {
  const cat = data.categories.find((c) => c.id === id);
  if (!cat) return true;
  if (visibleCategories(cat.type).length <= 1) throw new Error('每種類型至少要保留一個分類');
  cat.hidden = true;
  return commit();
}

/* ---------- 備份 ---------- */

/** 目前資料的複本（備份用；照片由 backup.js 另外加進去） */
export const snapshot = () => JSON.parse(JSON.stringify(data));

export function markBackedUp() {
  data.meta.lastBackupAt = Date.now();
  return commit();
}

/** 檢查備份檔內容（還不會套用），回傳要給 applyImport 的資料 */
export function prepareImport(parsed) {
  const next = normalize(parsed);
  return { next, count: next.entries.length, skipped: parsed.entries.length - next.entries.length };
}

export function applyImport(next) {
  data = next;
  return commit();
}

function csvCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // 避免 Excel 把內容當公式
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV() {
  const rows = [['日期', '類型', '分類', '金額', '備註', '照片張數']];
  for (const e of sortEntries(data.entries).reverse()) {
    rows.push([e.date, TYPE_LABEL[e.type], getCategory(e.categoryId).name, e.amount, e.note, e.photos?.length ?? 0]);
  }
  // 開頭加 BOM，Excel 開中文才不會亂碼
  return `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}`;
}

export function clearAll() {
  data = freshData();
  return commit();
}
