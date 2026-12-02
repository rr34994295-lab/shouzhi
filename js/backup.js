// 備份檔：紀錄 + 分類 + 照片（照片以 base64 放在 JSON 裡，一個檔案就能完整還原）

import * as store from './store.js';
import * as photos from './photos.js';

function bufferToBase64(buf) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([buf]));
  });
}

function base64ToBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** 產生備份檔（Blob 分段組合，照片多時也不用一次組出超長字串） */
export async function buildBackup() {
  const snap = store.snapshot();
  const ids = [...new Set(snap.entries.flatMap((e) => e.photos ?? []))];
  const head = JSON.stringify({ app: 'shouzhi', exportedAt: new Date().toISOString(), ...snap });
  const parts = [head.slice(0, -1), ',"photos":['];
  let count = 0;
  for (const id of ids) {
    const rec = await photos.readPhoto(id);
    if (!rec) continue;
    const data = await bufferToBase64(rec.data);
    parts.push(`${count ? ',' : ''}${JSON.stringify({ id, type: rec.type, width: rec.width, height: rec.height, data })}`);
    count += 1;
  }
  parts.push(']}');
  return { blob: new Blob(parts, { type: 'application/json' }), photoCount: count };
}

const isValidPhoto = (p) =>
  p && typeof p.id === 'string' && typeof p.type === 'string' && p.type.startsWith('image/') && typeof p.data === 'string';

/** 讀取備份檔內容（還不會套用） */
export function readBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('這不是有效的備份檔');
  }
  const { next, count, skipped } = store.prepareImport(parsed);
  const photoList = Array.isArray(parsed.photos) ? parsed.photos.filter(isValidPhoto) : [];
  return { next, count, skipped, photos: photoList };
}

/** 套用備份：先寫照片，成功後才取代紀錄，避免只還原一半 */
export async function applyBackup({ next, photos: list }) {
  let records;
  try {
    records = list.map((p) => ({
      id: p.id,
      type: p.type,
      width: Number(p.width) || 0,
      height: Number(p.height) || 0,
      data: base64ToBuffer(p.data),
      createdAt: Date.now(),
    }));
  } catch {
    throw new Error('備份檔裡的照片資料損壞');
  }
  const have = new Set(records.map((r) => r.id));
  for (const e of next.entries) {
    if (!e.photos) continue;
    e.photos = e.photos.filter((id) => have.has(id));
    if (!e.photos.length) delete e.photos;
  }
  if (records.length) await photos.replaceAll(records);
  else await photos.clearPhotos().catch(() => {});
  store.applyImport(next);
  return records.length;
}
