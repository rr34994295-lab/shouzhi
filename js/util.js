// 共用的小工具：日期、金額格式、跳脫字元

export const pad2 = (n) => String(n).padStart(2, '0');

/** 以「本地時間」轉成 YYYY-MM-DD（不能用 toISOString，那是 UTC，清晨會差一天） */
export function toISODate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export const todayISO = () => toISODate(new Date());
export const currentYM = () => todayISO().slice(0, 7);

export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** 'YYYY-MM' 加減月份 */
export function shiftYM(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function ymLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y} 年 ${m} 月`;
}

export const monthShort = (ym) => `${Number(ym.slice(5))} 月`;

const WEEKDAYS = '日一二三四五六';

export function dayLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const base = `${m}/${d} 週${weekday}`;
  const now = new Date();
  if (iso === toISODate(now)) return `${base} · 今天`;
  now.setDate(now.getDate() - 1);
  if (iso === toISODate(now)) return `${base} · 昨天`;
  return base;
}

export const round2 = (n) => Math.round(n * 100) / 100;

const numberFmt = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });

/** $1,234（不帶正負號） */
export const money = (n) => `$${numberFmt.format(Math.abs(round2(n)))}`;

/** +$1,234 / −$1,234 */
export function signedMoney(n) {
  const r = round2(n);
  if (r > 0) return `+${money(r)}`;
  if (r < 0) return `−${money(r)}`;
  return money(0);
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 取第一個「字」（emoji 可能由多個字元組成） */
export function firstGrapheme(s) {
  const text = String(s).trim();
  if (!text) return '';
  if (typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter('zh-TW', { granularity: 'grapheme' });
    for (const { segment } of seg.segment(text)) return segment;
  }
  return Array.from(text)[0];
}

export const TYPE_LABEL = { expense: '支出', income: '收入' };
