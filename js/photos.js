// 照片：壓縮後存在手機的 IndexedDB（localStorage 容量太小放不下照片）
// 每張照片一筆資料：{ id, type, data: ArrayBuffer, width, height, createdAt }

const DB_NAME = 'shouzhi-photos';
const STORE = 'photos';

// 壓縮設定：最多約 250 萬像素（12MP 手機照片會縮成約 1840×1380），
// 長收據也能保留足夠解析度看清楚字
const MAX_PIXELS = 2_500_000;
const MAX_SIDE = 3000;
const JPEG_QUALITY = 0.82;

export const MAX_PHOTOS_PER_ENTRY = 5;

/* ---------- 資料庫 ---------- */

let dbPromise = null;

function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in globalThis)) {
        reject(new Error('這個瀏覽器無法儲存照片'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('無法開啟照片資料庫'));
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

/** 開一個交易；work 裡要「同步」發出請求，交易完成才 resolve */
async function run(mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    let result;
    const set = (v) => {
      result = v;
    };
    work(tx.objectStore(STORE), set);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error('照片資料庫發生錯誤'));
    tx.onabort = () => reject(tx.error ?? new Error('照片儲存失敗，可能是手機空間不足'));
  });
}

const onValue = (req, set) => {
  req.onsuccess = () => set(req.result);
};

/** items: [{ id, blob, width, height }] */
export async function putPhotos(items) {
  if (!items.length) return;
  const records = await Promise.all(
    items.map(async (p) => ({
      id: p.id,
      type: p.blob.type || 'image/jpeg',
      data: await p.blob.arrayBuffer(),
      width: p.width ?? 0,
      height: p.height ?? 0,
      createdAt: Date.now(),
    })),
  );
  await run('readwrite', (store) => records.forEach((r) => store.put(r)));
}

/** 原始資料（備份用） */
export async function readPhoto(id) {
  return (await run('readonly', (store, set) => onValue(store.get(id), set))) ?? null;
}

export async function getPhotoBlob(id) {
  const rec = await readPhoto(id);
  return rec ? new Blob([rec.data], { type: rec.type }) : null;
}

export async function deletePhotos(ids) {
  if (!ids.length) return;
  await run('readwrite', (store) => ids.forEach((id) => store.delete(id)));
}

export async function allPhotoIds() {
  return (await run('readonly', (store, set) => onValue(store.getAllKeys(), set))) ?? [];
}

export async function photoCount() {
  return (await run('readonly', (store, set) => onValue(store.count(), set))) ?? 0;
}

export async function clearPhotos() {
  await run('readwrite', (store) => store.clear());
}

/** 還原備份：清空後放入全部照片（同一個交易，失敗就全部不變） */
export async function replaceAll(records) {
  await run('readwrite', (store) => {
    store.clear();
    records.forEach((r) => store.put(r));
  });
}

/* ---------- 壓縮 ---------- */

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('無法讀取這張照片'));
    img.src = url;
  });
}

/** 把相機 / 相簿的照片縮小並轉成 JPEG（瀏覽器會自動依照片的方向資訊轉正） */
export async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) throw new Error('無法讀取這張照片');
    const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)), MAX_SIDE / Math.max(w, h));
    const width = Math.max(1, Math.round(w * scale));
    const height = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // 透明背景（例如截圖 PNG）轉 JPEG 時補白底
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('照片壓縮失敗'))), 'image/jpeg', JPEG_QUALITY);
    });
    canvas.width = 0; // iPhone 上要主動釋放畫布記憶體
    canvas.height = 0;
    return { blob, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
