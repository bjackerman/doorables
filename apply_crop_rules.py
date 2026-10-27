import json, sys
from pathlib import Path
from PIL import Image

rules_file = sys.argv[1] if len(sys.argv) > 1 else None
if not rules_file:
    print("Usage: python apply_crop_rules.py <rules.json>")
    sys.exit(1)

rules_path = Path(rules_file)
with open(rules_path, 'r', encoding='utf-8') as f:
    rules = json.load(f)

root = Path(__file__).resolve().parent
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
