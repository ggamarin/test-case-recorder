// Снимок вкладки с закрашенными личными данными. Исходный кадр живёт только в памяти.
export const COVER = '#8b918e';
const MAX_WIDTH = 1280;
const CAPTURE_PAUSE = 550; // Chrome разрешает не больше двух снимков в секунду

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCapture = 0;

const askPage = (tabId) => chrome.tabs.sendMessage(tabId, { type: 'redact' }, { frameId: 0 }).catch(() => null);

async function isVisible(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.active) return null;
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  return win && win.state !== 'minimized' ? tab : null;
}

// Области запрашиваем до и после съёмки. Если страница за это время сдвинулась, закраска могла
// лечь мимо, поэтому такой кадр выбрасываем и пробуем снова.
export async function capture(tabId, stillNeeded) {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(250);
    await sleep(Math.max(0, lastCapture + CAPTURE_PAUSE - Date.now()));
    const tab = await isVisible(tabId);
    if (!tab || !stillNeeded()) return null;
    const before = await askPage(tabId);
    if (!before) continue;
    lastCapture = Date.now();
    const image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }).catch(() => null);
    const after = image && await askPage(tabId);
    if (!after || JSON.stringify(before) !== JSON.stringify(after) || !(await isVisible(tabId))) continue;
    return paint(image, after);
  }
  return null;
}

async function paint(image, { size, rects, mark }) {
  const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const width = Math.min(bitmap.width, MAX_WIDTH);
  const scale = width / size[0];
  const height = Math.round(bitmap.height * (width / bitmap.width));
  const canvas = new OffscreenCanvas(width, height);
  const g = canvas.getContext('2d');
  g.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  g.fillStyle = COVER;
  for (const [x, y, w, h] of rects) {
    const [x1, y1] = [Math.floor(x * scale), Math.floor(y * scale)];
    g.fillRect(x1, y1, Math.ceil((x + w) * scale) - x1, Math.ceil((y + h) * scale) - y1);
  }
  if (mark) {
    g.strokeStyle = '#e8614f';
    g.lineWidth = 3;
    g.strokeRect(...[mark[0] - 4, mark[1] - 4, mark[2] + 8, mark[3] + 8].map((v) => v * scale));
  }
  return { blob: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }), width, height };
}
