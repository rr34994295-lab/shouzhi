// 「明細」頁：本月總覽 + 依日期分組的紀錄列表

import * as store from './store.js';
import { money, signedMoney, dayLabel, escapeHTML } from './util.js';

const BACKUP_REMIND_DAYS = 30;
const BACKUP_REMIND_MIN_ENTRIES = 20;

function noticeHTML() {
  if (!store.isPersistent()) {
    return `<div class="notice notice-warn" role="alert">⚠️ 目前無法把資料存在手機上（可能是無痕模式），關掉後資料會消失。</div>`;
  }
  if (store.getLoadProblem() === 'corrupt') {
    return `<div class="notice notice-warn" role="alert">⚠️ 讀取舊資料時發生問題，已從空白開始。如果有備份檔，可以到「設定」還原。</div>`;
  }
  const last = store.lastBackupAt();
  const days = last ? Math.floor((Date.now() - last) / 864e5) : Infinity;
  if (store.entryCount() >= BACKUP_REMIND_MIN_ENTRIES && days >= BACKUP_REMIND_DAYS) {
    const text = last ? `已經 ${days} 天沒有備份了` : '還沒有備份過資料';
    return `<div class="notice">
      <span>💾 ${text}</span>
      <button type="button" class="btn-link" data-goto="settings">去備份</button>
    </div>`;
  }
  return '';
}

function summaryHTML(t) {
  return `<section class="card summary" aria-label="本月總覽">
    <p class="summary-label">本月支出</p>
    <p class="summary-value">${money(t.expense)}</p>
    <dl class="summary-grid">
      <div><dt>收入</dt><dd class="is-income">${money(t.income)}</dd></div>
      <div><dt>結餘</dt><dd class="${t.balance < 0 ? 'is-negative' : ''}">${signedMoney(t.balance)}</dd></div>
    </dl>
  </section>`;
}

const CAMERA_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6H7l1.5-2h7L17 6h1.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="12.5" r="3.5"/></svg>`;

function entryHTML(e) {
  const cat = store.getCategory(e.categoryId);
  const isIncome = e.type === 'income';
  const photoCount = e.photos?.length ?? 0;
  const sub = [
    photoCount ? `<span class="entry-photos">${CAMERA_ICON}${photoCount}<span class="sr-only">張照片</span></span>` : '',
    e.note ? escapeHTML(e.note) : '',
  ].join('');
  return `<li>
    <button type="button" class="entry" data-entry-id="${escapeHTML(e.id)}">
      <span class="entry-icon" aria-hidden="true">${escapeHTML(cat.icon)}</span>
      <span class="entry-text">
        <span class="entry-name">${escapeHTML(cat.name)}</span>
        ${sub ? `<span class="entry-note">${sub}</span>` : ''}
      </span>
      <span class="entry-amount${isIncome ? ' is-income' : ''}">
        <span class="sr-only">${isIncome ? '收入' : '支出'}</span>${isIncome ? '+' : '−'}${money(e.amount)}
      </span>
    </button>
  </li>`;
}

function daysHTML(list) {
  const byDay = new Map();
  for (const e of list) {
    if (!byDay.has(e.date)) byDay.set(e.date, []);
    byDay.get(e.date).push(e);
  }
  return [...byDay]
    .map(([date, items]) => {
      const t = store.totals(items);
      const parts = [];
      if (t.expense) parts.push(`支出 ${money(t.expense)}`);
      if (t.income) parts.push(`收入 ${money(t.income)}`);
      return `<section class="day">
        <div class="day-head">
          <h2 class="day-title">${dayLabel(date)}</h2>
          <span class="day-total">${parts.join(' · ')}</span>
        </div>
        <ul class="card entries">${items.map(entryHTML).join('')}</ul>
      </section>`;
    })
    .join('');
}

function emptyHTML() {
  return `<div class="empty" role="status">
    <p class="empty-icon" aria-hidden="true">📒</p>
    <p class="empty-title">這個月還沒有紀錄</p>
    <p class="empty-text">按右下角的 ＋ 記下第一筆收入或支出。</p>
    <button type="button" class="btn" data-action="add">記一筆</button>
  </div>`;
}

export function renderLedger(root, ym) {
  const list = store.sortEntries(store.entriesInMonth(ym));
  root.innerHTML = noticeHTML() + summaryHTML(store.totals(list)) + (list.length ? daysHTML(list) : emptyHTML());
}
