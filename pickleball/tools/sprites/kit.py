#!/usr/bin/env python3
"""The kit of an athlete, found in a cut frame and written in exact colours.

The game lets the player pick the colour of the shirt and of the skirt or
shorts, and repaints the filmed kit as it draws. It can only tell a garment by
its colour, and film does not keep to one colour: the deepest folds of navy
cloth are black, and a yellow shirt in shade turns the orange of tanned skin.
Repainted white, those folds stayed behind as black and golden patches.

So the garments are found here, where there is time to look at shape as well
as colour, and each is then written in one hue of its own that nothing else in
the picture is allowed to keep:

  shirt             hue 50 (yellow), shading carried by brightness
  skirt or shorts   hue 222 (navy), never darker than a floor, so that the hue
                    survives the picture's compression
  everything else   moved off those two hues

The game's key is then two narrow bands of hue (js/render.js, `repaint`).

    kit.py picture.png out.png        one picture, such as a menu portrait
    kit.py --check a.png b.png …      a sheet of each picture as filmed, in its
                                      exact colours and repainted white
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

SHIRT_HUE, BOTTOM_HUE = 50.0, 222.0


def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); dl = mx - mn
    hue = np.zeros_like(mx); m = dl > 0
    rr = (mx == r) & m; gg = (mx == g) & m & ~rr; bb = m & ~rr & ~gg
    hue[rr] = (60 * ((g - b)[rr] / dl[rr]) + 360) % 360
    hue[gg] = 60 * ((b - r)[gg] / dl[gg] + 2)
    hue[bb] = 60 * ((r - g)[bb] / dl[bb] + 4)
    return hue, np.where(mx > 0, dl / np.maximum(mx, 1), 0), mx / 255.0, dl


def rgb_of(hue, sat, val):
    h = (hue / 60.0) % 6; i = np.floor(h).astype(int); f = h - i
    p = val * (1 - sat); q = val * (1 - sat * f); t = val * (1 - sat * (1 - f))
    out = np.zeros(hue.shape + (3,))
    for k, (rr, gg, bb) in enumerate(((val, t, p), (q, val, p), (p, val, t), (p, q, val), (t, p, val), (val, p, q))):
        m = i == k
        out[m, 0] = rr[m]; out[m, 1] = gg[m]; out[m, 2] = bb[m]
    return out * 255.0


def box_of(mask, pad):
    ys, xs = np.nonzero(mask)
    out = np.zeros_like(mask)
    if len(ys) == 0: return out
    y0, y1 = np.percentile(ys, [0.5, 99.5]); x0, x1 = np.percentile(xs, [0.5, 99.5])
    out[max(int(y0 - pad), 0):int(y1 + pad) + 1, max(int(x0 - pad), 0):int(x1 + pad) + 1] = True
    return out


def garment(mask, least, reach):
    """the largest piece of the mask and the pieces close to it: a ball or a blurred paddle of the same colour, far off, is not the garment"""
    lab, n = ndimage.label(mask)
    if n <= 1: return mask
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    far = ndimage.distance_transform_edt(lab != int(np.argmax(sizes)) + 1)
    near = np.asarray(ndimage.minimum(far, lab, range(1, n + 1)))
    keep = np.concatenate(([False], (sizes >= least) & (near <= reach)))
    return keep[lab]


def fill_small(mask, most):
    """holes of the mask up to `most` pixels are closed; a hand or a paddle in front of the cloth is not a hole"""
    holes = ndimage.binary_fill_holes(mask) & ~mask
    lab, n = ndimage.label(holes)
    if n == 0: return mask
    small = np.concatenate(([False], ndimage.sum(holes, lab, range(1, n + 1)) <= most))
    return mask | small[lab]


def segment(a):
    """(shirt, bottom) masks of an RGBA float picture of one athlete"""
    rgb = a[..., :3]; op = a[..., 3] > 40
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue, sat, val, dl = hsv(rgb); mx = rgb.max(-1)
    ys, xs = np.nonzero(op)
    if len(ys) == 0: return op, op
    H = float(max(ys.max() - ys.min(), 0.8 * (xs.max() - xs.min())))     # about the athlete's height in pixels
    S3 = np.ones((3, 3), bool)

    # what colour alone settles
    yellow = garment(op & (dl >= 12) & (hue > 38) & (hue < 70) & (sat > 0.35) & (val > 0.35), 0.0004 * H * H, 0.10 * H)
    navy = garment(op & (dl >= 12) & (hue > 200) & (hue < 256) & (sat > 0.20) & (val < 0.55), 0.0003 * H * H, 0.10 * H)

    # the skirt or shorts: navy, and the dark that is not the warm dark of skin, reached from the navy
    dark = op & (mx < 92) & (b + 10 >= r) & ~yellow
    bottom = navy
    if navy.any():
        # Beyond the navy's own extent the dark only counts under the shirt or
        # the navy itself: a side of the shorts wholly in shade is under them,
        # and a paddle held at the hip is not.
        over = np.cumsum(yellow | navy, axis=0)
        D = int(0.30 * H)
        under = (over - np.vstack([np.zeros((min(D, len(over)), over.shape[1]), over.dtype), over[:-D]])[:len(over)]) > 0
        room = (navy | dark) & (box_of(navy, 0) | (box_of(navy, 0.06 * H) & under))
        bottom = ndimage.binary_dilation(navy, S3, iterations=max(2, int(0.22 * H)), mask=room)
        bottom = fill_small(bottom, 0.0008 * H * H)

    # the shirt: yellow, and its orange shade reached from the yellow a short way
    shirt = yellow
    if yellow.any():
        shade = op & (r >= g) & (g > b) & (hue >= 29) & (sat >= 0.45) & (val > 0.18) & ~bottom
        room = (yellow | shade) & box_of(yellow, 0.03 * H)
        grown = ndimage.binary_dilation(yellow, S3, iterations=max(2, int(0.09 * H)), mask=room) & ~yellow
        grown = ndimage.binary_opening(grown, S3)                       # threads through skin are not cloth
        shirt = fill_small(yellow | grown, 0.0006 * H * H) & ~bottom
    return shirt, bottom


def exact(a):
    """the picture with its kit in exact colours, and the two masks"""
    a = a.astype(np.float64).copy()
    shirt, bottom = segment(a)
    hue, sat, val, dl = hsv(a[..., :3]); op = a[..., 3] > 0
    # nothing else may sit on the kit's hues
    off = op & ~shirt & (hue > 34) & (hue < 66) & (sat > 0.26) & (val > 0.18)
    hue = np.where(off, np.where(hue < 50, 33.0, 67.0), hue)
    blue = op & ~bottom & (hue > 196) & (hue < 250) & (val < 0.76) & (sat > 0.15)
    sat = np.where(blue, 0.10, sat)
    # the kit itself
    hue = np.where(shirt, SHIRT_HUE, hue)
    sat = np.where(shirt, np.clip(sat, 0.58, 0.95), sat)
    val = np.where(shirt, np.maximum(val, 0.30), val)
    hue = np.where(bottom, BOTTOM_HUE, hue)
    sat = np.where(bottom, np.clip(sat, 0.62, 0.85), sat)
    val = np.where(bottom, np.maximum(val, 0.16 + 0.45 * val), val)
    change = off | blue | shirt | bottom
    out = rgb_of(hue, sat, val)
    a[..., :3] = np.where(change[..., None], out, a[..., :3])
    return np.clip(a, 0, 255), shirt, bottom


def ramp(v, lo, hi):
    return np.clip((v - lo) / (hi - lo), 0, 1)


def repaint(a, shirt_rgb, bottom_rgb):
    """what the game does with the exact colours: kept in step with `repaint` in js/render.js"""
    a = a.astype(np.float64).copy(); rgb = a[..., :3]
    hue, sat, val, dl = hsv(rgb); op = a[..., 3] > 0
    ks = ramp(hue, 36, 42) * (1 - ramp(hue, 58, 64)) * ramp(sat, 0.30, 0.45) * ramp(val, 0.20, 0.28) * (op & (dl >= 12))
    kb = ramp(hue, 200, 208) * (1 - ramp(hue, 238, 246)) * ramp(sat, 0.24, 0.38) * (1 - ramp(val, 0.62, 0.74)) * (op & (dl >= 14))
    kb = np.where(ks > 0, 0, kb)
    sh = 0.42 + 0.58 * ramp(val, 0.30, 0.98)
    rgb += (np.array(shirt_rgb) * sh[..., None] - rgb) * ks[..., None]
    sh = 0.62 + 0.38 * ramp(val, 0.17, 0.34)
    rgb += (np.array(bottom_rgb) * sh[..., None] - rgb) * kb[..., None]
    return a


def lossy(a):
    """through the atlas's own compression, as the game will see it"""
    import io
    buf = io.BytesIO()
    Image.fromarray(a.astype(np.uint8), 'RGBA').save(buf, 'WEBP', quality=84, method=4, alpha_quality=90)
    return np.asarray(Image.open(buf).convert('RGBA')).astype(np.float64)


def on_court(a):
    bg = Image.new('RGBA', (a.shape[1], a.shape[0]), (40, 124, 190, 255))
    bg.alpha_composite(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA'))
    return bg.convert('RGB')


def check(paths, out, tall=300):
    rows = []
    for p in paths:
        a = np.asarray(Image.open(p).convert('RGBA')).astype(np.float64)
        ys, xs = np.nonzero(a[..., 3] > 20)
        a = a[max(ys.min() - 4, 0):ys.max() + 5, max(xs.min() - 4, 0):xs.max() + 5]
        e, shirt, bottom = exact(a)
        seen = lossy(e)
        mask = a.copy(); mask[shirt, :3] = (255, 0, 255); mask[bottom, :3] = (0, 255, 0)
        tiles = [on_court(x) for x in (a, mask, seen, repaint(seen, (240, 240, 240), (240, 240, 240)), repaint(seen, (46, 160, 255), (214, 48, 49)))]
        w = int(tiles[0].width * tall / tiles[0].height)
        row = Image.new('RGB', (w * 5 + 8, tall), (10, 14, 20))
        for i, t in enumerate(tiles): row.paste(t.resize((w, tall), Image.LANCZOS), (i * (w + 2), 0))
        rows.append(row)
    per = max(1, int(round(len(rows) ** 0.5 * 0.75)))
    lines = [rows[i:i + per] for i in range(0, len(rows), per)]
    W = max(sum(r.width + 10 for r in ln) for ln in lines)
    sheet = Image.new('RGB', (W, (tall + 6) * len(lines)), (10, 14, 20))
    for j, ln in enumerate(lines):
        x = 0
        for r in ln: sheet.paste(r, (x, j * (tall + 6))); x += r.width + 10
    sheet.save(out, quality=88)
    print(out, sheet.size)


if __name__ == '__main__':
    if sys.argv[1] == '--check':
        check(sys.argv[3:], sys.argv[2])
    else:
        a = np.asarray(Image.open(sys.argv[1]).convert('RGBA'))
        e, _, _ = exact(a)
        Image.fromarray(e.astype(np.uint8), 'RGBA').save(sys.argv[2])
