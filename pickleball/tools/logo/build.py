#!/usr/bin/env python3
"""The 3EMP mark, from the artwork to the two files the game uses.

    python3 tools/logo/build.py              # reads tools/logo/src/3emp.png
    python3 tools/logo/build.py --sheet f    # also writes a sheet to look at

The artwork is the mark in red on white: four characters made of one glyph,
touching, kept apart by thin white cuts. Two files come out of it.

  img/3emp.png   the mark in its own red on a transparent background, for the
                 entrance screen. The cuts are as drawn.
  js/logos.js    a white silhouette on a transparent background, for the court:
                 the renderer paints it white on the wall and behind the
                 baseline, and multiplies it by a dark red in the kitchen.
                 On the wall the whole mark is some forty points tall, and
                 cuts as thin as drawn would close up and leave a red bar; so
                 here the cuts, and only the cuts, are opened wider.

Both are written as a palette of one colour at thirty-two strengths, which
keeps a flat mark with soft edges to a few kilobytes.
"""
import base64, io, os, re, sys
import numpy as np
from scipy import ndimage
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'tools', 'logo', 'src', '3emp.png')
SPLASH_W = 1120        # shown at up to 340 points: sharp on a 3x screen
COURT_W = 840
CUT = 7                # how far each cut is opened on either side, in pixels of the artwork
LEVELS = 32


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def read(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    ink = 255.0 - np.minimum(im[..., 1], im[..., 2])        # white 0, the mark's red about 250
    a = np.clip((ink / np.percentile(ink, 99.5) - 0.06) / 0.88, 0, 1)
    solid = a > 0.98
    red = tuple(int(v) for v in np.median(im[solid], axis=0))
    ys, xs = np.nonzero(a > 0.5)
    pad = round((ys.max() - ys.min()) * 0.02)
    a = a[max(0, ys.min() - pad):ys.max() + pad + 1, max(0, xs.min() - pad):xs.max() + pad + 1]
    return a, red


def open_cuts(a, by):
    """The cuts are the gaps a disk cannot pass through: closing the mark fills
    them, and the difference is the cuts plus a few specks in the sharp inner
    corners, which are dropped by size. Each cut is then grown by `by`."""
    if by <= 0:
        return a
    mark = a > 0.5
    r = 9
    padded = np.pad(mark, r + 2)
    closed = ndimage.binary_closing(padded, disk(r))[r + 2:-(r + 2), r + 2:-(r + 2)]
    gaps = closed & ~mark
    lab, n = ndimage.label(gaps)
    if not n:
        return a
    area = ndimage.sum(gaps, lab, range(1, n + 1))
    cuts = np.isin(lab, 1 + np.nonzero(area > 400)[0])
    wide = ndimage.binary_dilation(cuts, disk(by))
    return a * (1 - np.clip(ndimage.gaussian_filter(wide.astype(np.float32), 1.0) * 1.6 - 0.3, 0, 1))


def png(a, width, colour):
    h = round(a.shape[0] * width / a.shape[1])
    small = Image.fromarray((a * 255).astype(np.uint8), 'L').resize((width, h), Image.LANCZOS)
    idx = np.round(np.asarray(small).astype(np.float32) / 255 * (LEVELS - 1)).astype(np.uint8)
    im = Image.fromarray(idx, 'P')
    im.putpalette(list(colour) * LEVELS)
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True, transparency=bytes(round(i * 255 / (LEVELS - 1)) for i in range(LEVELS)))
    return buf.getvalue(), (width, h)


def main():
    a, red = read(SRC)
    splash, size = png(a, SPLASH_W, red)
    with open(os.path.join(ROOT, 'img', '3emp.png'), 'wb') as f:
        f.write(splash)
    print('img/3emp.png', size, len(splash) // 1024, 'KB', 'red', red, 'ratio %.3f' % (size[0] / size[1]))

    court, csize = png(open_cuts(a, CUT), COURT_W, (255, 255, 255))
    b64 = base64.b64encode(court).decode()
    p = os.path.join(ROOT, 'js', 'logos.js')
    js = open(p).read()
    js, n = re.subn(r"('3emp': ')[A-Za-z0-9+/=]+(')", lambda m: m.group(1) + b64 + m.group(2), js)
    assert n == 1, 'the 3emp entry of js/logos.js was not found'
    open(p, 'w').write(js)
    print('js/logos.js', csize, len(b64), 'characters of base64')

    if '--sheet' in sys.argv:
        out = sys.argv[sys.argv.index('--sheet') + 1]
        tiles = []
        for by in (0, CUT):
            data, _ = png(open_cuts(a, by), COURT_W, (255, 255, 255))
            mark = Image.open(io.BytesIO(data)).convert('RGBA')
            for w in (840, 260, 130):
                m = mark.resize((w, round(mark.height * w / mark.width)), Image.LANCZOS)
                bg = Image.new('RGBA', (w + 40, m.height + 40), (34, 83, 176, 255))
                bg.alpha_composite(m, (20, 20))
                tiles.append(bg)
        W = max(t.width for t in tiles); H = sum(t.height + 8 for t in tiles)
        sheet = Image.new('RGB', (W, H), (12, 18, 26)); y = 0
        for t in tiles:
            sheet.paste(t.convert('RGB'), (0, y)); y += t.height + 8
        sheet.save(out, quality=90)


if __name__ == '__main__':
    main()
