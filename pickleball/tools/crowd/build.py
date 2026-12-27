#!/usr/bin/env python3
"""The people in the grandstand, cut from film.

    python3 tools/crowd/build.py            # writes img/crowd.webp and js/crowd.js
    python3 tools/crowd/build.py --sheet f  # also saves a contact sheet to f

Eight spectators were filmed seated, four to a clip, in three takes each:
watching the match, applauding, and cheering with both arms up
(clips/<group>/<idle|clap|cheer>.mp4, 864x480, 24 frames a second, each take
opening on the same still of the four on a flat backdrop). This cuts every
spectator out of every frame, picks for each one a stretch of each take that
plays as a loop, and packs the frames into one atlas.

Two things the film does not give for free:

  The backdrop. The video model keeps it flat but does not keep its colour: a
  take may open magenta and turn yellow, green or near black a few frames in.
  So the backdrop is measured in every frame, above each spectator's head,
  and a pixel is backdrop by its distance from that colour at any brightness
  (a shadow on the backdrop is still backdrop). A frame whose backdrop comes
  close to what the spectator is wearing cannot be cut cleanly; those frames
  are found by comparing the backdrop with the spectator's own colours in the
  opening still, and are never used.

  The loop. People do not clap in a period that closes on itself, so a loop
  is a stretch that starts and ends where the hands are momentarily still and
  is played forward and then backward. Clapping and waving look the same in
  either direction; the turn-around falls where nothing is moving.

Each spectator also gets the first frames of the applause and of the cheer,
the hands coming up from the lap, which the game plays once on the way in and
backward on the way out.
"""
import json, os, subprocess, sys
import numpy as np
from scipy import ndimage
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CLIPS = os.path.join(HERE, 'clips')
GROUPS, PER = ['a', 'b'], 4
W, H = 864, 480
CELL = W // PER                 # each spectator has a quarter of the frame
SRC_H = 432                     # rows kept above the feet: room for raised arms
CW, CH = 60, 120                # one frame in the atlas
T0, T1 = 10.0, 28.0             # distance from the backdrop: clear below, solid above (its own noise stays under 5)
FPS = 24.0
N_IDLE, N_LOOP, N_RISE = 10, 14, 5
COLS = 32


def frames_of(path):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)


def matte(f, bg):
    """Alpha of a picture over a flat backdrop of colour bg at any brightness."""
    f = f.astype(np.float32)
    bg = bg.astype(np.float32)
    k = np.clip((f @ bg) / ((bg * bg).sum() + 1e-3), 0.5, 1.06)
    d = np.sqrt(((f - k[..., None] * bg) ** 2).sum(-1))
    return np.clip((d - T0) / (T1 - T0), 0.0, 1.0), k


Q = 12                          # the palette's bins per channel


def palette(pixels):
    """The colours a spectator is made of, as a coarse cube with a little give."""
    cube = np.zeros((Q, Q, Q), bool)
    q = (pixels.astype(np.int32) * Q) // 256
    cube[q[:, 0], q[:, 1], q[:, 2]] = True
    return ndimage.binary_dilation(cube, structure=np.ones((3, 3, 3), bool))


def cut(cell, own=None):
    """One spectator's quarter of a frame -> premultiplied RGBA, backdrop colour, flatness.

    `own` is the spectator's palette. A hand moving fast is filmed as a smear
    of skin and backdrop, a colour the spectator does not have: with the
    palette known, anything near the backdrop's colour that is not one of the
    spectator's own is taken for smear and dropped.
    """
    bg = np.median(cell[:12].reshape(-1, 3), axis=0)
    a, k = matte(cell, bg)
    # how flat the backdrop is around the figure: its border should all be backdrop
    f32 = cell.astype(np.float32)
    edge = np.concatenate([f32[:12].reshape(-1, 3), f32[:, :4].reshape(-1, 3), f32[:, -4:].reshape(-1, 3)])
    ea, _ = matte(edge[None], bg)
    rough = float((ea > 0).mean())
    if own is not None:
        d = np.sqrt(((f32 - k[..., None] * bg.astype(np.float32)) ** 2).sum(-1))
        q = (cell.astype(np.int32) * Q) // 256
        a = np.where((d < 120) & ~own[q[..., 0], q[..., 1], q[..., 2]], 0.0, a)
    # the spectator is the largest solid piece, with whatever lies within reach of it
    lab, n = ndimage.label(a > 0.5)
    if n == 0:
        return np.zeros(cell.shape[:2] + (4,), np.float32), bg, rough
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    main = int(np.argmax(sizes)) + 1
    near = ndimage.binary_dilation(lab == main, iterations=10)
    keep = np.zeros(n + 1, bool)
    for i in range(1, n + 1):
        keep[i] = i == main or (sizes[i - 1] > 12 and near[lab == i].any())
    # The outermost pixel of the figure is part backdrop, in a proportion that
    # cannot be known without knowing what is under it. So it is given up: the
    # figure is its inside, one pixel in, with a soft edge laid back over it
    # and every pixel of that edge coloured from the nearest inside one.
    core = ndimage.binary_erosion(keep[lab], iterations=1)
    if not core.any():
        return np.zeros(cell.shape[:2] + (4,), np.float32), bg, rough
    iy, ix = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
    rgb = cell[iy, ix].astype(np.float32)
    a = np.clip(ndimage.gaussian_filter(core.astype(np.float32), 0.8) * 1.6 - 0.3, 0.0, 1.0)
    return np.dstack([rgb * a[..., None], a * 255.0]), bg, rough


def smooth(v, n=3):
    return np.convolve(np.pad(v, n // 2, mode='edge'), np.ones(n) / n, mode='valid')


def runs(ok):
    out, s = [], None
    for i, v in enumerate(list(ok) + [False]):
        if v and s is None: s = i
        if not v and s is not None: out.append((s, i)); s = None
    return out


def study(clip, col):
    """Cuts one spectator out of a whole take and says which frames are sound."""
    x0 = col * CELL
    cells = clip[:, :, x0:x0 + CELL]
    # the spectator's own colours, from the opening still on its known backdrop
    first, _, _ = cut(cells[0])
    mine = cells[0][ndimage.binary_erosion(first[..., 3] > 230, iterations=2)]
    pal = palette(mine)
    cuts, bgs, rough = [], [], []
    for f in cells:
        c, bg, r = cut(f, pal)
        cuts.append(c); bgs.append(bg); rough.append(r)
    alpha = np.stack([c[..., 3] / 255.0 for c in cuts])
    own = mine.astype(np.float32)
    own = own[:: max(1, len(own) // 4000)]
    area0 = alpha[0].sum()
    ok = np.zeros(len(cells), bool)
    lost = np.zeros(len(cells))
    for t in range(len(cells)):
        a, _ = matte(own[None], bgs[t])
        lost[t] = float((a < 0.5).mean())
        ok[t] = t >= 2 and lost[t] < 0.025 and rough[t] < 0.03 and 0.7 < alpha[t].sum() / area0 < 1.6
    grey = cells.astype(np.float32).mean(-1)
    move = np.zeros(len(cells))
    for t in range(1, len(cells)):
        m = np.maximum(alpha[t], alpha[t - 1]) > 0.5
        move[t] = np.abs(grey[t] - grey[t - 1])[m].mean() if m.any() else 0
    # where the feet are: fixed for the take, so nobody shivers in their seat
    sound = [t for t in range(len(cells)) if ok[t]] or [0]
    rows = [np.nonzero(alpha[t].max(1) > 0.5)[0] for t in sound]
    by = int(np.median([r.max() for r in rows if len(r)]))
    low = alpha[sound][:, by - 110:by].sum((0, 1))
    ax = int(round((low * np.arange(CELL)).sum() / max(low.sum(), 1e-6)))
    top0 = int(np.nonzero(alpha[0].max(1) > 0.5)[0].min())
    return dict(cuts=cuts, ok=ok, lost=lost, move=smooth(move, 3), ax=ax, by=by, seated=by - top0)


def window(st, lo, lmin, lmax):
    """A stretch of sound frames that starts and ends where little is moving."""
    best = None
    mean = st['move'][lo:].mean() + 1e-6
    for s, e in runs(st['ok']):
        s = max(s, lo)
        for a in range(s, e - lmin + 1):
            for L in range(lmin, min(lmax, e - a) + 1):
                score = (st['move'][a] + st['move'][a + L - 1]) / mean - 0.03 * L + 40 * st['lost'][a:a + L].mean()
                if best is None or score < best[0]: best = (score, a, L)
    return best and (best[1], best[2])


def cell_of(st, t, scale):
    """One frame, scaled, feet on the cell's anchor."""
    src = st['cuts'][t]
    pad = np.zeros((SRC_H + 8, CELL, 4), np.float32)
    y1 = min(H, st['by'] + 8); y0 = y1 - (SRC_H + 8)
    sy0 = max(0, y0)
    shift = st['ax'] - CELL // 2
    xs = np.clip(np.arange(CELL) + shift, 0, CELL - 1)
    inside = (np.arange(CELL) + shift >= 0) & (np.arange(CELL) + shift < CELL)
    pad[sy0 - y0:] = src[sy0:y1][:, xs] * inside[None, :, None]
    w = max(1, round(CELL * scale)); h = max(1, round((SRC_H + 8) * scale))
    im = Image.fromarray(np.clip(pad, 0, 255).astype(np.uint8), 'RGBa').resize((w, h), Image.LANCZOS)
    out = Image.new('RGBa', (CW, CH))
    out.paste(im, ((CW - w) // 2, CH - h))
    return out


def main():
    people = []
    for g in GROUPS:
        takes = {n: frames_of(os.path.join(CLIPS, g, n + '.mp4')) for n in ('idle', 'clap', 'cheer')}
        for col in range(PER):
            people.append({n: study(takes[n], col) for n in takes})
    scale = 80.0 / float(np.median([p['idle']['seated'] for p in people]))
    cells, table = [], []
    for pi, p in enumerate(people):
        row = {}
        def put(name, st, ts, dur):
            row[name] = [len(cells), len(ts), round(dur, 3)]
            for t in ts: cells.append(cell_of(st, int(t), scale))
        # watching: a long quiet stretch, thinned out
        w = window(p['idle'], 4, 24, 60)
        if not w: raise SystemExit(f'spectator {pi}: no sound stretch of the quiet take')
        put('idle', p['idle'], np.linspace(w[0], w[0] + w[1] - 1, N_IDLE).round(), w[1] / FPS)
        for name in ('clap', 'cheer'):
            st = p[name]
            w = window(st, 14, 12, 22)
            if not w: raise SystemExit(f'spectator {pi}: no sound stretch of the {name} take')
            n = min(N_LOOP, w[1])
            put(name, st, np.linspace(w[0], w[0] + w[1] - 1, n).round(), w[1] / FPS)
            rise = [t for t in range(3, min(w[0], 13)) if st['ok'][t]]
            if len(rise) >= 3:
                ts = np.array(rise)[np.linspace(0, len(rise) - 1, min(N_RISE, len(rise))).round().astype(int)]
                put('to' + name.capitalize(), st, ts, (rise[-1] - rise[0] + 1) / FPS)
            print(f'  spectator {pi} {name}: frames {w[0]}..{w[0] + w[1] - 1}, rise {len(rise)} sound')
        table.append(row)
    rows = -(-len(cells) // COLS)
    atlas = Image.new('RGBa', (COLS * CW, rows * CH))
    for i, c in enumerate(cells): atlas.paste(c, ((i % COLS) * CW, (i // COLS) * CH))
    atlas = atlas.convert('RGBA')
    out = os.path.join(ROOT, 'img', 'crowd.webp')
    atlas.save(out, 'WEBP', quality=80, alpha_quality=90, method=6)
    data = dict(cw=CW, ch=CH, cols=COLS, seated=80, ox=CW // 2, oy=CH - round(8 * scale), people=table)
    with open(os.path.join(ROOT, 'js', 'crowd.js'), 'w') as f:
        f.write("""'use strict';
// The people in the grandstand: eight spectators filmed seated, cut out frame
// by frame and packed into img/crowd.webp by tools/crowd/build.py. Every frame
// is one cell of `cw` x `ch`, numbered along the rows of the atlas, with the
// spectator's feet at (`ox`, `oy`) and a seated figure `seated` pixels tall.
// For each of the `people`: [first cell, cells, seconds] of watching (`idle`),
// applauding (`clap`) and cheering with both arms up (`cheer`), each a stretch
// played forward and then backward, and of the hands coming up into the
// applause (`toClap`) and into the cheer (`toCheer`), played once.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();
PB.CROWD = """ + json.dumps(data, separators=(',', ':')) + ";\n")
    print(f'{len(cells)} frames, atlas {atlas.size[0]}x{atlas.size[1]}, {os.path.getsize(out) // 1024} KB')
    if '--sheet' in sys.argv:
        bg = Image.new('RGB', atlas.size, (39, 72, 123))
        bg.paste(atlas, (0, 0), atlas)
        bg.save(sys.argv[sys.argv.index('--sheet') + 1], quality=85)


if __name__ == '__main__':
    main()
