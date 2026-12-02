// 「統計」頁：本月分類排行 + 近 6 個月長條圖

import * as store from './store.js';
import { money, round2, shiftYM, ymLabel, monthShort, escapeHTML, TYPE_LABEL } from './util.js';

const TREND_MONTHS = 6;

function segHTML(type) {
  return `<div class="seg" role="group" aria-label="統計類型">
    ${['expense', 'income']
      .map((t) => `<button type="button" data-stats-type="${t}" aria-pressed="${t === type}">${TYPE_LABEL[t]}</button>`)
      .join('')}
  </div>`;
}

function categoryHTML(ym, type) {
  const label = TYPE_LABEL[type];
  const byCat = new Map();
  for (const e of store.entriesInMonth(ym)) {
    if (e.type === type) byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amount);
  }
  const rows = [...byCat]
    .map(([id, amount]) => ({ cat: store.getCategory(id), amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount);
  const total = round2(rows.reduce((s, r) => s + r.amount, 0));
  const max = rows[0]?.amount ?? 0;

  const body = rows.length
    ? `<ul class="cat-bars">${rows
        .map((r) => {
          const share = (r.amount / total) * 100;
          const pct = share < 1 ? '<1%' : `${Math.round(share)}%`;
          return `<li class="cat-row">
            <span class="cat-name"><span aria-hidden="true">${escapeHTML(r.cat.icon)}</span>${escapeHTML(r.cat.name)}</span>
            <span class="cat-amount">${money(r.amount)}<span class="cat-pct">${pct}</span></span>
            <span class="cat-bar" style="--w:${((r.amount / max) * 100).toFixed(1)}%" aria-hidden="true"></span>
          </li>`;
        })
        .join('')}</ul>`
    : `<p class="muted">${ymLabel(ym)}還沒有${label}紀錄。</p>`;

  return `<section class="card stat-block" aria-labelledby="cat-title">
    <div class="stat-head">
      <h2 id="cat-title" class="stat-title">${label}分類</h2>
      <p class="stat-total">${money(total)}</p>
    </div>
    ${body}
  </section>`;
}

function trendHTML(ym, type) {
  const label = TYPE_LABEL[type];
  const months = Array.from({ length: TREND_MONTHS }, (_, i) => shiftYM(ym, i - (TREND_MONTHS - 1)));
  const points = months.map((m) => ({ ym: m, amount: store.totals(store.entriesInMonth(m))[type] }));
  const max = Math.max(0, ...points.map((p) => p.amount));
  const withData = points.filter((p) => p.amount > 0);
  const avg = withData.length ? withData.reduce((s, p) => s + p.amount, 0) / withData.length : 0;

  const cols = points
    .map((p) => {
      const current = p.ym === ym;
      const h = max ? (p.amount / max) * 100 : 0;
      return `<button type="button" class="trend-hit" data-ym="${p.ym}" aria-current="${current}"
          aria-label="${ymLabel(p.ym)}${label} ${money(p.amount)}${current ? '（目前月份）' : ''}">
        <span class="trend-area">
          <span class="trend-bar${p.amount > 0 ? ' has-value' : ''}" style="--h:${h.toFixed(1)}%">
            ${current ? `<span class="trend-value" aria-hidden="true">${money(p.amount)}</span>` : ''}
            <span class="trend-tip" aria-hidden="true">${ymLabel(p.ym)}<br>${money(p.amount)}</span>
          </span>
        </span>
        <span class="trend-label" aria-hidden="true">${monthShort(p.ym)}</span>
      </button>`;
    })
    .join('');

  return `<section class="card stat-block" aria-labelledby="trend-title">
    <div class="stat-head">
      <h2 id="trend-title" class="stat-title">近 ${TREND_MONTHS} 個月${label}</h2>
      <p class="stat-sub">${withData.length ? `月平均 ${money(avg)}` : ''}</p>
    </div>
    <div class="trend">${cols}</div>
    <p class="hint">點長條可以切換月份</p>
  </section>`;
}

export function renderStats(root, ym, type) {
  root.innerHTML = segHTML(type) + categoryHTML(ym, type) + trendHTML(ym, type);
}
