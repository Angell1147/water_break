#!/usr/bin/env python3
import os
from PIL import Image, ImageFilter
import numpy as np
from collections import deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMAGES = os.path.join(ROOT, 'images')
# Write to a staging folder, never straight into assets/stickers/, so re-running this
# can't wipe or override the hand-picked set the app actually ships with.
# Review the output and copy the ones you want into assets/stickers/.
OUT = os.path.join(IMAGES, 'processed')


def remove_bg_crop(img, bg=None, tol=38, feather=1.2, pad=10):
    im = img.convert('RGBA')
    a = np.array(im).astype(np.float32)
    h, w = a.shape[:2]
    if bg is None:
        border = np.concatenate([a[0, :, :3], a[h-1, :, :3], a[:, 0, :3], a[:, -1, :3]], axis=0)
        bg = np.median(border, axis=0)
    else:
        bg = np.array(bg, dtype=np.float32)
    diff = np.abs(a[:, :, :3] - bg)
    dist = np.max(diff, axis=2)
    # alpha mask with soft edge
    alpha = np.clip((dist - (tol - 10)) / 20.0, 0.0, 1.0)
    # suppress near-white/near-bg noise specks by also requiring some saturation/structure not needed; keep simple
    a[:, :, 3] = (alpha * 255).astype(np.uint8)
    out = Image.fromarray(a.astype(np.uint8), 'RGBA')
    # feather edges slightly
    if feather and feather > 0:
        # blur only alpha
        r, g, b, al = out.split()
        al = al.filter(ImageFilter.GaussianBlur(radius=feather))
        out = Image.merge('RGBA', (r, g, b, al))
    # crop to non-transparent bbox
    bbox = out.getbbox()
    if bbox:
        x0, y0, x1, y1 = bbox
        x0 = max(0, x0 - pad)
        y0 = max(0, y0 - pad)
        x1 = min(w, x1 + pad)
        y1 = min(h, y1 + pad)
        out = out.crop((x0, y0, x1, y1))
    return out


def split_components(path, bg_color=(255, 255, 255), tol=30, min_area=1500):
    im = Image.open(path).convert('RGBA')
    a = np.array(im)
    h, w = a.shape[:2]
    diff = np.abs(a[:, :, :3].astype(np.float32) - np.array(bg_color, dtype=np.float32))
    mask = (np.max(diff, axis=2) > tol)
    scale = 4
    ms = mask[::scale, ::scale]
    H, W = ms.shape
    visited = np.zeros_like(ms, dtype=bool)
    boxes = []
    for y in range(H):
        for x in range(W):
            if ms[y, x] and not visited[y, x]:
                q = deque([(y, x)])
                visited[y, x] = True
                pts = []
                while q:
                    cy, cx = q.popleft()
                    pts.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and not visited[ny, nx] and ms[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
                if len(pts) >= min_area / (scale * scale):
                    ys = [p[0] for p in pts]
                    xs = [p[1] for p in pts]
                    boxes.append((min(xs) * scale, min(ys) * scale, (max(xs) + 1) * scale, (max(ys) + 1) * scale, len(pts)))
    # sort top-to-bottom, left-to-right
    boxes.sort(key=lambda b: (b[1] // 200, b[0]))
    crops = []
    for (x0, y0, x1, y1, area) in boxes:
        pad = 8
        x0 = max(0, x0 - pad); y0 = max(0, y0 - pad)
        x1 = min(w, x1 + pad); y1 = min(h, y1 + pad)
        crops.append(im.crop((x0, y0, x1, y1)))
    return crops


def main():
    os.makedirs(OUT, exist_ok=True)
    # clean only this script's previous output in the staging folder
    for f in os.listdir(OUT):
        if f.startswith('sticker-') and f.lower().endswith('.png'):
            os.remove(os.path.join(OUT, f))

    count = 0
    # images.jpeg - mint bg
    img = Image.open(os.path.join(IMAGES, 'images.jpeg'))
    out = remove_bg_crop(img, tol=40)
    out.save(os.path.join(OUT, 'sticker-1.png'))
    count += 1

    # images (1).jpeg - beige bg
    img = Image.open(os.path.join(IMAGES, 'images (1).jpeg'))
    out = remove_bg_crop(img, tol=42)
    out.save(os.path.join(OUT, 'sticker-2.png'))
    count += 1

    # images(3).jpg - black bg
    img = Image.open(os.path.join(IMAGES, 'images(3).jpg'))
    out = remove_bg_crop(img, bg=(0, 0, 0), tol=35)
    out.save(os.path.join(OUT, 'sticker-3.png'))
    count += 1

    # images (2).jpg - white bg, 6 stickers
    crops = split_components(os.path.join(IMAGES, 'images (2).jpg'), bg_color=(255, 255, 255), tol=30)
    for i, crop in enumerate(crops, start=4):
        out = remove_bg_crop(crop, bg=(255, 255, 255), tol=35)
        out.save(os.path.join(OUT, f'sticker-{i}.png'))
        count += 1

    print(f'generated {count} stickers in {OUT}')
    print('copy the ones you want into assets/stickers/ to use them in the app')
    for name in sorted(os.listdir(OUT)):
        if name.endswith('.png'):
            im = Image.open(os.path.join(OUT, name))
            print(name, im.size)


if __name__ == '__main__':
    main()
