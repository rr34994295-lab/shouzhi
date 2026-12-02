// 「設定」頁：備份還原、分類管理、清除資料

import * as store from './store.js';
import * as photos from './photos.js';
import { buildBackup, readBackup, applyBackup } from './backup.js';
import { escapeHTML, todayISO, TYPE_LABEL } from './util.js';
import { toast } from './toast.js';

export const APP_VERSION = '1.1.0';

function backupText() {
  const last = store.lastBackupAt();
  if (!last) return '還沒有備份過';
  const d = new Date(last);
  return `上次備份：${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

export function renderSettings(root, catType) {
  const cats = store.visibleCategories(catType);
  const canHide = cats.length > 1;
  root.innerHTML = `
  <section class="settings-group" aria-labelledby="set-backup">
    <h2 id="set-backup" class="group-title">資料備份</h2>
    <div class="card">
      <p class="card-note">資料和照片只存在這支手機的 App 裡。換手機、刪除 App 之前，記得先匯出備份檔（會包含照片）。<br>
        <strong>${backupText()}</strong><br>
        <span id="storage-info"></span>
      </p>
      <button type="button" class="row-btn" data-action="export-json">
        <span>匯出備份檔</span><span class="row-hint">含照片</span>
      </button>
      <label class="row-btn" for="import-file">
        <span>從備份檔還原</span><span class="row-hint">會取代目前資料</span>
      </label>
      <input type="file" id="import-file" class="sr-only" accept=".json,application/json">
      <button type="button" class="row-btn" data-action="export-csv">
        <span>匯出 Excel 表格</span><span class="row-hint">CSV，不含照片</span>
      </button>
    </div>
  </section>

  <section class="settings-group" aria-labelledby="set-cat">
    <h2 id="set-cat" class="group-title">分類</h2>
    <div class="card card-pad">
      <div class="seg" role="group" aria-label="分類類型">
        ${['expense', 'income']
          .map((t) => `<button type="button" data-cat-type="${t}" aria-pressed="${t === catType}">${TYPE_LABEL[t]}</button>`)
          .join('')}
      </div>
      <ul class="cat-manage">
        ${cats
          .map(
            (c) => `<li>
              <span class="cm-icon" aria-hidden="true">${escapeHTML(c.icon)}</span>
              <span class="cm-name">${escapeHTML(c.name)}</span>
              ${canHide ? `<button type="button" class="btn-text btn-quiet" data-hide-cat="${escapeHTML(c.id)}" aria-label="刪除分類「${escapeHTML(c.name)}」">刪除</button>` : ''}
            </li>`,
          )
          .join('')}
      </ul>
      <form class="cat-add" id="cat-add-form" autocomplete="off">
        <label class="sr-only" for="cat-icon">圖示（emoji）</label>
        <input id="cat-icon" class="input cat-add-icon" maxlength="8" placeholder="🏷️">
        <label class="sr-only" for="cat-name">新分類名稱</label>
        <input id="cat-name" class="input" maxlength="12" placeholder="新增${TYPE_LABEL[catType]}分類" enterkeyhint="done">
        <button type="submit" class="btn">新增</button>
      </form>
      <p class="hint">刪除分類不會刪掉舊紀錄，舊紀錄仍會顯示原本的名稱。</p>
    </div>
  </section>

  <section class="settings-group" aria-labelledby="set-other">
    <h2 id="set-other" class="group-title">其他</h2>
    <div class="card">
      <button type="button" class="row-btn danger" data-action="clear-all"><span>清除所有資料</span></button>
    </div>
    <p class="about">收支記帳 v${APP_VERSION} · 共 ${store.entryCount()} 筆紀錄</p>
  </section>`;
  fillStorageInfo(root);
}

async function fillStorageInfo(root) {
  const el = root.querySelector('#storage-info');
  const parts = [`照片 ${store.referencedPhotoIds().size} 張`];
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage) parts.push(`已使用約 ${(est.usage / 1048576).toFixed(1)} MB`);
  } catch {
    /* 有些瀏覽器不提供 */
  }
  if (el?.isConnected) el.textContent = parts.join(' · ');
}

/**
 * 在手機上叫出分享選單（可存到「檔案」），電腦上直接下載。
 * iPhone 規定分享一定要在「點按當下」觸發，等太久會被擋，這時回傳 'needs-tap'。
 */
async function deliverFile(filename, blob) {
  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch && typeof File === 'function' && navigator.canShare) {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      } catch (err) {
        if (err.name === 'AbortError') return 'cancelled';
        if (err.name === 'NotAllowedError') return 'needs-tap';
        console.warn('分享失敗，改用下載', err);
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

async function exportBackup() {
  toast('正在準備備份檔…', { duration: 60_000 });
  let built;
  try {
    built = await buildBackup();
  } catch (err) {
    console.error(err);
    toast(`備份失敗：${err.message}`);
    return;
  }
  const filename = `收支備份-${todayISO()}.json`;
  const photoText = built.photoCount ? `（含 ${built.photoCount} 張照片）` : '';
  const finish = (result) => {
    if (result === 'cancelled' || result === 'needs-tap') return;
    store.markBackedUp();
    toast(`${result === 'shared' ? '已產生' : '已下載'}備份檔${photoText}`);
  };
  const result = await deliverFile(filename, built.blob);
  if (result === 'needs-tap') {
    toast(`備份檔準備好了${photoText}`, {
      actionLabel: '儲存',
      duration: 60_000,
      onAction: async () => finish(await deliverFile(filename, built.blob)),
    });
    return;
  }
  finish(result);
}

async function importBackup(file) {
  let backup;
  try {
    backup = readBackup(await file.text());
  } catch (err) {
    toast(`還原失敗：${err.message}`);
    return;
  }
  const skippedText = backup.skipped ? `（另有 ${backup.skipped} 筆格式不正確，會略過）` : '';
  const msg =
    `備份檔裡有 ${backup.count} 筆紀錄、${backup.photos.length} 張照片${skippedText}。\n` +
    `還原後會「取代」目前手機上的 ${store.entryCount()} 筆紀錄和所有照片，確定嗎？`;
  if (!confirm(msg)) return;
  toast('正在還原…', { duration: 60_000 });
  try {
    const photoCount = await applyBackup(backup);
    toast(`已還原 ${backup.count} 筆紀錄${photoCount ? `、${photoCount} 張照片` : ''}`);
  } catch (err) {
    console.error(err);
    toast(`還原失敗，資料沒有變動：${err.message}`);
  }
}

export function bindSettings(root, { getCatType, setCatType }) {
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.dataset.catType) {
      setCatType(btn.dataset.catType);
    } else if (btn.dataset.hideCat) {
      const cat = store.getCategory(btn.dataset.hideCat);
      if (!confirm(`確定要刪除「${cat.name}」分類嗎？\n舊紀錄不會被刪除。`)) return;
      try {
        store.hideCategory(cat.id);
        toast(`已刪除「${cat.name}」分類`);
      } catch (err) {
        toast(err.message);
      }
    } else if (btn.dataset.action === 'export-json') {
      exportBackup();
    } else if (btn.dataset.action === 'export-csv') {
      const blob = new Blob([store.toCSV()], { type: 'text/csv' });
      const result = await deliverFile(`收支紀錄-${todayISO()}.csv`, blob);
      if (result === 'needs-tap') toast('請再按一次「匯出 Excel 表格」');
      else if (result !== 'cancelled') toast('已匯出 CSV，可以用 Excel 或 Numbers 開啟');
    } else if (btn.dataset.action === 'clear-all') {
      if (!confirm('確定要清除所有紀錄、照片和自訂分類嗎？\n這個動作無法復原，建議先匯出備份檔。')) return;
      store.clearAll();
      await photos.clearPhotos().catch((err) => console.warn('清除照片失敗', err));
      toast('已清除所有資料');
    }
  });

  root.addEventListener('submit', (e) => {
    if (e.target.id !== 'cat-add-form') return;
    e.preventDefault();
    const name = root.querySelector('#cat-name').value;
    const icon = root.querySelector('#cat-icon').value;
    try {
      store.addCategory(getCatType(), name, icon);
      toast(`已新增「${name.trim()}」分類`);
    } catch (err) {
      toast(err.message);
      root.querySelector('#cat-name')?.focus();
    }
  });

  root.addEventListener('change', (e) => {
    if (e.target.id !== 'import-file') return;
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (file) importBackup(file);
  });
}
