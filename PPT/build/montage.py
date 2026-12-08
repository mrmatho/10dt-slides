"""Tile slide PNGs into labelled contact sheets for quick visual QA.
   python montage.py <png_dir> [cols=3] [rows=3]"""
import sys, glob, os
from PIL import Image, ImageDraw
d = sys.argv[1]; cols = int(sys.argv[2]) if len(sys.argv) > 2 else 3; rows = int(sys.argv[3]) if len(sys.argv) > 3 else 3
files = sorted(glob.glob(os.path.join(d, 'slide-*.png')))
tw, th = 800, 450
for s in range(0, len(files), cols * rows):
    batch = files[s:s + cols * rows]
    sheet = Image.new('RGB', (cols * (tw + 10) + 10, rows * (th + 30) + 10), (90, 90, 90))
    dr = ImageDraw.Draw(sheet)
    for i, f in enumerate(batch):
        im = Image.open(f).convert('RGB').resize((tw, th))
        x = 10 + (i % cols) * (tw + 10); y = 10 + (i // cols) * (th + 30)
        sheet.paste(im, (x, y + 20))
        dr.text((x, y + 4), os.path.basename(f), fill=(255, 255, 255))
    out = os.path.join(d, f'sheet-{s // (cols * rows) + 1:02d}.jpg')
    sheet.save(out, quality=85)
    print(out)
