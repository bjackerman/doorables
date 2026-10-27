const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const dropzone = document.getElementById('dropzone');
let img = null;
let scale = 1;
let fileName = '';
let measuring = false;
let measureStart = null;
let measureEnd = null;

const inputs = {
  rows: document.getElementById('rows'),
  cols: document.getElementById('cols'),
  cellPad: document.getElementById('cellPad'),
  spacing: document.getElementById('spacing'),
  offsetX: document.getElementById('offsetX'),
  offsetY: document.getElementById('offsetY'),
  scale: document.getElementById('scale'),
  showLabels: document.getElementById('showLabels'),
  cellW: document.getElementById('cellW'),
  cellH: document.getElementById('cellH'),
  useExactCell: document.getElementById('useExactCell'),
  seriesName: document.getElementById('seriesName'),
  fileTemplate: document.getElementById('fileTemplate'),
  outFolder: document.getElementById('outFolder'),
};

function getState() {
  return {
    rows: +inputs.rows.value,
    cols: +inputs.cols.value,
    cellPad: +inputs.cellPad.value,
    spacing: +inputs.spacing.value,
    offsetX: +inputs.offsetX.value,
    offsetY: +inputs.offsetY.value,
    scalePct: +inputs.scale.value,
    showLabels: inputs.showLabels.checked,
    cellW: inputs.cellW.value === '' ? null : +inputs.cellW.value,
    cellH: inputs.cellH.value === '' ? null : +inputs.cellH.value,
    useExactCell: inputs.useExactCell.checked,
    seriesName: inputs.seriesName.value.trim(),
    fileTemplate: inputs.fileTemplate.value.trim(),
    outFolder: inputs.outFolder.value.trim(),
  };
}

function loadImage(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    img = new Image();
    img.onload = () => {
      fileName = file.name;
      draw();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function draw() {
  if (!img) return;
  const s = getState();
  scale = s.scalePct / 100;
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const w = img.width * scale;
  const h = img.height * scale;
  const cellW = s.useExactCell && s.cellW ? s.cellW * scale : w / s.cols;
  const cellH = s.useExactCell && s.cellH ? s.cellH * scale : h / s.rows;

  ctx.strokeStyle = 'rgba(91, 192, 190, 0.85)';
  ctx.lineWidth = 2;
  ctx.font = '14px sans-serif';
  ctx.fillStyle = 'rgba(91, 192, 190, 0.9)';

  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.cols; c++) {
      const x = c * cellW + s.offsetX * scale + (s.spacing * scale) * c;
      const y = r * cellH + s.offsetY * scale + (s.spacing * scale) * r;
      const cw = cellW - s.cellPad * 2 * scale - (s.spacing * scale);
      const ch = cellH - s.cellPad * 2 * scale - (s.spacing * scale);
      if (cw <= 0 || ch <= 0) continue;
      ctx.strokeRect(x + s.cellPad * scale, y + s.cellPad * scale, cw, ch);
      if (s.showLabels) {
        ctx.fillText(`${r},${c}`, x + s.cellPad * scale + 4, y + s.cellPad * scale + 14);
      }
    }
  }

  // draw measurement selection
  if (measureStart && measureEnd) {
    const x = Math.min(measureStart.x, measureEnd.x);
    const y = Math.min(measureStart.y, measureEnd.y);
    const w = Math.abs(measureEnd.x - measureStart.x);
    const h = Math.abs(measureEnd.y - measureStart.y);
    ctx.strokeStyle = 'rgba(255, 99, 71, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 99, 71, 1)';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`${Math.round(w / scale)}×${Math.round(h / scale)} px`, x + 4, y + 16);
  }
}

function getCellCoords(r, c, state) {
  const w = img.width;
  const h = img.height;
  const scale = state.scalePct / 100;
  const cellW = state.useExactCell && state.cellW ? state.cellW * scale : (w * scale) / state.cols;
  const cellH = state.useExactCell && state.cellH ? state.cellH * scale : (h * scale) / state.rows;
  const padPx = state.cellPad * scale;
  const gapPx = state.spacing * scale;
  const x = (c * cellW + state.offsetX * scale + gapPx * c + padPx) / scale;
  const y = (r * cellH + state.offsetY * scale + gapPx * r + padPx) / scale;
  const cw = (cellW - 2 * padPx - gapPx) / scale;
  const ch = (cellH - 2 * padPx - gapPx) / scale;
  return { x, y, w: Math.max(1, cw), h: Math.max(1, ch) };
}

function previewCrops() {
  const s = getState();
  if (!img) { alert('Load an image first.'); return; }
  const preview = document.getElementById('preview');
  preview.innerHTML = '';
  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.cols; c++) {
      const coord = getCellCoords(r, c, s);
      const canvas2 = document.createElement('canvas');
      canvas2.width = coord.w;
      canvas2.height = coord.h;
      const ctx2 = canvas2.getContext('2d');
      ctx2.drawImage(img, coord.x, coord.y, coord.w, coord.h, 0, 0, coord.w, coord.h);
      const cell = document.createElement('div');
      cell.className = 'preview-cell';
      const thumb = document.createElement('img');
      thumb.src = canvas2.toDataURL('image/jpeg', 0.92);
      const label = document.createElement('div');
      label.className = 'label';
      label.textContent = templateName(r, c, s);
      cell.appendChild(thumb);
      cell.appendChild(label);
      preview.appendChild(cell);
    }
  }
}

function templateName(r, c, state) {
  return state.fileTemplate
    .replace('{series}', state.seriesName)
    .replace('{r}', r)
    .replace('{c}', c)
    .replace('{n}', r * state.cols + c + 1);
}

function buildRules() {
  const s = getState();
  const cells = [];
  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.cols; c++) {
      const coord = getCellCoords(r, c, s);
      cells.push({
        row: r,
        col: c,
        filename: templateName(r, c, s),
        x: Math.round(coord.x),
        y: Math.round(coord.y),
        w: Math.round(coord.w),
        h: Math.round(coord.h),
      });
    }
  }
  return {
    source: fileName,
    seriesName: s.seriesName,
    outFolder: s.outFolder,
    fileTemplate: s.fileTemplate,
    originalSize: { width: img.width, height: img.height },
    rows: s.rows,
    cols: s.cols,
    offsetX: s.offsetX,
    offsetY: s.offsetY,
    cellPad: s.cellPad,
    spacing: s.spacing,
    scalePct: s.scalePct,
    useExactCell: s.useExactCell,
    cellW: s.cellW,
    cellH: s.cellH,
    cells,
  };
}

function exportJson() {
  if (!img) { alert('Load an image first.'); return; }
  const rules = buildRules();
  const json = JSON.stringify(rules, null, 2);
  document.getElementById('jsonOut').value = json;
  return rules;
}

function download(filename, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = filename;
  a.click();
}

Object.values(inputs).forEach(el => {
  el.addEventListener('input', draw);
  el.addEventListener('change', draw);
});

document.getElementById('imageInput').addEventListener('change', (e) => {
  if (e.target.files[0]) loadImage(e.target.files[0]);
});

document.getElementById('previewBtn').addEventListener('click', previewCrops);
document.getElementById('exportBtn').addEventListener('click', () => {
  const rules = exportJson();
  download(`${rules.seriesName || 'crop'}_rules.json`, JSON.stringify(rules, null, 2));
});
document.getElementById('copyJsonBtn').addEventListener('click', () => {
  exportJson();
  document.getElementById('jsonOut').select();
  document.execCommand('copy');
  alert('JSON copied to clipboard.');
});

document.getElementById('downloadScriptBtn').addEventListener('click', () => {
  const rules = exportJson();
  const script = generateApplyScript();
  download('apply_crop_rules.py', script);
});

const measureBtn = document.getElementById('measureBtn');
const measureResult = document.getElementById('measureResult');

measureBtn.addEventListener('click', () => {
  measuring = !measuring;
  measureBtn.classList.toggle('active', measuring);
  canvas.style.cursor = measuring ? 'nwse-resize' : 'crosshair';
  measureResult.textContent = measuring ? 'Drag on image to measure a cell' : '';
  if (!measuring) {
    measureStart = null;
    measureEnd = null;
    draw();
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (!measuring || !img) return;
  const rect = canvas.getBoundingClientRect();
  measureStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  measureEnd = { ...measureStart };
});

canvas.addEventListener('mousemove', (e) => {
  if (!measuring || !measureStart || !img) return;
  const rect = canvas.getBoundingClientRect();
  measureEnd = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  draw();
});

canvas.addEventListener('mouseup', (e) => {
  if (!measuring || !measureStart || !img) return;
  const rect = canvas.getBoundingClientRect();
  measureEnd = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const w = Math.abs(measureEnd.x - measureStart.x) / scale;
  const h = Math.abs(measureEnd.y - measureStart.y) / scale;
  const text = `Measured: ${Math.round(w)} × ${Math.round(h)} px`;
  measureResult.textContent = text;
  // Optionally auto-fill exact cell size if checkbox is on
  if (inputs.useExactCell.checked) {
    inputs.cellW.value = Math.round(w);
    inputs.cellH.value = Math.round(h);
    draw();
  }
});

canvas.addEventListener('mouseleave', () => {
  if (!measuring) return;
  measureStart = null;
  measureEnd = null;
  draw();
});

function generateApplyScript() {
  return `import json, sys
from pathlib import Path
from PIL import Image

rules_file = sys.argv[1] if len(sys.argv) > 1 else '${rules.seriesName || 'crop'}_rules.json'
with open(rules_file, 'r', encoding='utf-8') as f:
    rules = json.load(f)

root = Path.cwd()
source = root / 'checklists' / rules['source']
out_dir = root / rules['outFolder']
out_dir.mkdir(parents=True, exist_ok=True)

im = Image.open(source)
for cell in rules['cells']:
    x, y = cell['x'], cell['y']
    w, h = cell['w'], cell['h']
    crop = im.crop((x, y, x + w, y + h)).convert('RGB')
    crop.save(out_dir / cell['filename'], quality=95)
    print('saved', cell['filename'], x, y, w, h)
print('done', len(rules['cells']), 'crops to', out_dir)
`;
}

canvas.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.style.display = 'block'; });
canvas.addEventListener('dragleave', () => { dropzone.style.display = 'none'; });
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.style.display = 'none';
  const file = e.dataTransfer.files[0];
  if (file) loadImage(file);
});
