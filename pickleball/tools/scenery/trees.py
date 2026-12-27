#!/usr/bin/env python3
"""The treeline behind the grandstand.

    python3 tools/scenery/trees.py <picture.png>     # writes img/trees.webp

The picture is a row of tree crowns on a transparent background, drawn by the
image model. It comes with a faint glow around the crowns, which on a blue
sky would read as a green mist: the glow is cut off by its opacity and the
edge softened again. The crowns are then toned toward the sky a little, as
trees a hundred feet behind a court are, and the strip is cropped to the
foliage and shrunk to what the screen can show.
"""
import os, sys
import numpy as np
from scipy import ndimage
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
im = np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(np.float32)
rgb, a = im[..., :3], im[..., 3] / 255.0
solid = a > 0.8
solid = ndimage.binary_opening(solid, iterations=2)
a = np.clip(ndimage.gaussian_filter(solid.astype(np.float32), 1.2) * 1.5 - 0.25, 0, 1)
# pixels of the glow keep its colour; take each edge pixel's colour from the nearest solid one
iy, ix = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
rgb = rgb[iy, ix]
rows = np.nonzero(solid.any(1))[0]
top = max(0, rows.min() - 6)
full = np.nonzero(solid.mean(1) > 0.995)[0]
bottom = min(int(full[len(full) // 2]) if len(full) else rows.max(), rows.max())   # down into the solid mass, no further
rgb, a = rgb[top:bottom], a[top:bottom]
# toward the sky: a little paler, a little bluer, the brightest leaves held back
sky = np.array([150, 185, 220], np.float32)
rgb = rgb * 0.82 + sky * 0.18
rgb = np.minimum(rgb, 215)
out = Image.fromarray(np.dstack([rgb, a * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
w = 1024; out = out.resize((w, round(out.height * w / out.width)), Image.LANCZOS)
dst = os.path.join(ROOT, 'img', 'trees.webp')
out.save(dst, 'WEBP', quality=78, alpha_quality=85, method=6)
print(out.size, os.path.getsize(dst) // 1024, 'KB')
