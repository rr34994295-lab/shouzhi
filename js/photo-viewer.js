// 全螢幕看照片：左右切換、移除（雙指可以放大看收據上的小字）

const viewer = document.getElementById('photo-viewer');
const img = document.getElementById('viewer-img');
const posEl = document.getElementById('viewer-pos');
const prevBtn = viewer.querySelector('[data-viewer="prev"]');
const nextBtn = viewer.querySelector('[data-viewer="next"]');

let getItems = () => [];
let onRemove = null;
let index = 0;

function show() {
  const items = getItems();
  if (!items.length) {
    viewer.close();
    return;
  }
  index = Math.min(Math.max(index, 0), items.length - 1);
  img.src = items[index].url;
  img.alt = `第 ${index + 1} 張照片`;
  posEl.textContent = `${index + 1} / ${items.length}`;
  const multi = items.length > 1;
  prevBtn.hidden = !multi;
  nextBtn.hidden = !multi;
  prevBtn.disabled = index === 0;
  nextBtn.disabled = index === items.length - 1;
}

/**
 * @param {() => Array<{id: string, url: string}>} itemsFn 目前可以看的照片
 * @param {number} start 從第幾張開始
 * @param {(id: string) => void} remove 按「移除」時呼叫
 */
export function openViewer(itemsFn, start, remove) {
  getItems = itemsFn;
  onRemove = remove;
  index = start;
  show();
  viewer.showModal();
}

function step(delta) {
  const next = index + delta;
  if (next < 0 || next >= getItems().length) return;
  index = next;
  show();
}

viewer.addEventListener('click', (e) => {
  const action = e.target.closest('[data-viewer]')?.dataset.viewer;
  if (action === 'close') viewer.close();
  else if (action === 'prev') step(-1);
  else if (action === 'next') step(1);
  else if (action === 'remove') {
    const item = getItems()[index];
    if (!item || !confirm('要移除這張照片嗎？\n按「儲存」之後才會真的刪除。')) return;
    onRemove?.(item.id);
    show();
  }
});

viewer.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
});

viewer.addEventListener('close', () => {
  img.removeAttribute('src');
});

// 左右滑動換張（兩指縮放時不算）
let start = null;
viewer.addEventListener(
  'touchstart',
  (e) => {
    start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  },
  { passive: true },
);
viewer.addEventListener(
  'touchend',
  (e) => {
    if (!start || window.visualViewport?.scale > 1.05) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  },
  { passive: true },
);
