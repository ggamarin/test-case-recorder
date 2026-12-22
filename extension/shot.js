import { getShot, putShot } from './lib/db.js';
import { COVER } from './lib/shots.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const id = query.get('step');
const caseId = query.get('case');
const canvas = $('canvas');
const g = canvas.getContext('2d');
const blob = await getShot(id);
const image = blob && await createImageBitmap(blob);
const rects = [];

if (image) [canvas.width, canvas.height] = [image.width, image.height];
else {
  $('hint').textContent = 'Скриншот не найден: возможно, шаг уже удалили.';
  $('remove').disabled = true;
}

function draw(extra) {
  if (!image) return;
  g.drawImage(image, 0, 0);
  g.fillStyle = COVER;
  for (const r of extra ? [...rects, extra] : rects) g.fillRect(...r);
  $('undo').disabled = $('save').disabled = !rects.length;
}

const point = (e) => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
};
let start = null;
const rectTo = (e) => {
  const [x, y] = point(e);
  return [Math.min(x, start[0]), Math.min(y, start[1]), Math.abs(x - start[0]), Math.abs(y - start[1])];
};
canvas.onpointerdown = (e) => { start = point(e); canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = (e) => { if (start) draw(rectTo(e)); };
canvas.onpointercancel = () => { start = null; draw(); };
canvas.onpointerup = (e) => {
  if (!start) return;
  const r = rectTo(e);
  start = null;
  if (r[2] > 3 && r[3] > 3) rects.push(r);
  draw();
};

const tell = (size) => chrome.runtime.sendMessage({ cmd: 'setShot', caseId, id, size });
$('undo').onclick = () => { rects.pop(); draw(); };
$('remove').onclick = async () => { await tell(null); window.close(); };
$('save').onclick = async () => {
  draw();
  await putShot(id, await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9)));
  await tell({ width: canvas.width, height: canvas.height });
  window.close();
};
draw();
