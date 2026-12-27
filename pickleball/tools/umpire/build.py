#!/usr/bin/env python3
"""The umpire, cut from film.

    python3 tools/umpire/build.py            # writes img/umpire.webp and js/umpire.js
    python3 tools/umpire/build.py --sheet f  # also saves a contact sheet to f

One referee was filmed standing in profile, facing the left of the frame as
she faces the court from the net post, in eight takes that each open on the
same still (clips/<name>.mp4, 864x480, 24 frames a second):

    idle      standing, watching
    lookfar   turning to her right, away from the camera: the far court
    looknear  turned to her left, toward the camera: the near court
    ready     an arm straight up: the point may start
    point     an arm out at shoulder height, palm up: point awarded
    out       an arm thrust up and forward, finger pointing: ball out
    second    two fingers beside the head: second server
    sideout   the hands rolled in front of the chest: change of serve

Every signal is kept as three stretches, the arm going up, the hold and the
arm coming down, so the game can hold a signal for as long as it needs to and
bring the arm down from wherever it is. The frames are listed below by hand,
read off a contact sheet of each take.

The cutting is the grandstand's (tools/crowd/build.py: the backdrop measured
in every frame, the figure's own palette to tell motion smear from cloth),
with two repairs for backdrops the video model turned to in a few takes. On a
near-black backdrop her dark trousers open into holes, which are closed. On a
white one her white shoes vanish; her feet do not move during a signal, so
the shoes are put back from a frame of the same take filmed before the
backdrop changed.
"""
import json, os, sys
import numpy as np
from scipy import ndimage
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'crowd'))
import build as film                      # noqa: E402  the grandstand's cutter

W, H = film.W, film.H
X0, X1 = 432 - 200, 432 + 200             # she stands in the middle of the frame
BODY = 150                                # her height in the atlas, shoes to cap
COLS = 15


def span(a, b, n):
    return [int(v) for v in np.linspace(a, b, n).round()]


# take -> stretches of frames
TAKES = {
    'idle':     {'loop': span(10, 100, 11)},
    'lookfar':  {'turn': span(14, 56, 9)},
    'looknear': {'turn': [3, 5, 7, 9, 30]},
    'ready':    {'up': span(14, 34, 9), 'hold': span(36, 60, 4), 'down': span(62, 90, 9)},
    'point':    {'up': span(9, 27, 8), 'hold': span(29, 52, 4), 'down': span(54, 72, 8)},
    'out':      {'up': span(9, 45, 9), 'hold': span(47, 62, 4), 'down': span(64, 81, 8)},
    'second':   {'up': span(10, 26, 8), 'hold': span(28, 62, 4), 'down': span(64, 82, 8)},
    'sideout':  {'up': span(12, 30, 8), 'hold': span(31, 50, 8), 'down': span(51, 64, 7)},
}


def study(name):
    clip = film.frames_of(os.path.join(HERE, 'clips', name + '.mp4'))[:, :, X0:X1]
    first, _, _ = film.cut(clip[0])
    inside = ndimage.binary_erosion(first[..., 3] > 230, iterations=2)
    mine = clip[0][inside]
    pal = film.palette(mine)
    own = mine.astype(np.float32)[:: max(1, len(mine) // 4000)]
    rows0 = np.nonzero((first[..., 3] > 128).max(1))[0]
    cuts, ok, bgs = [], [], []
    for t, f in enumerate(clip):
        c, bg, rough = film.cut(f, pal)
        if np.abs(bg).max() < 60:
            # near-black backdrop: close the holes her dark clothes open into
            solid = c[..., 3] > 128
            holes = ndimage.binary_fill_holes(solid) & ~solid
            c[holes, :3] = f[holes]
            c[holes, 3] = 255
        a, _ = film.matte(own[None], bg)
        lost = float((a < 0.5).mean())
        cuts.append(c); bgs.append(bg)
        ok.append(t >= 2 and rough < 0.08 and (lost < 0.03 or np.abs(bg).max() < 60 or bg.min() > 205))
    sound = [t for t in range(len(clip)) if ok[t] and bgs[t].min() <= 205 and np.abs(bgs[t]).max() >= 60] or [0]
    alpha = np.stack([cuts[t][..., 3] > 128 for t in sound])
    by = int(np.median([np.nonzero(a.max(1))[0].max() for a in alpha]))
    feet = alpha[:, by - 24:by + 1].sum((0, 1)).astype(np.float64)
    ax = int(round((feet * np.arange(X1 - X0)).sum() / max(feet.sum(), 1)))
    # white backdrop: the shoes come from the nearest earlier frame that has them
    shoes = slice(by - 30, min(H, by + 4))
    for t in range(len(clip)):
        if bgs[t].min() > 205:
            ref = max([u for u in sound if u < t] or sound[:1])
            cur, r = cuts[t][shoes], cuts[ref][shoes]
            take = r[..., 3] > cur[..., 3]
            cur[take] = r[take]
    return dict(cuts=cuts, ok=ok, ax=ax, by=by, height=by - int(rows0.min()))


def nearest_sound(st, t):
    for d in (0, 1, -1, 2, -2, 3, -3):
        u = t + d
        if 0 <= u < len(st['ok']) and st['ok'][u]:
            return u
    return None


def main():
    studies = {n: study(n) for n in TAKES}
    scale = BODY / float(np.median([s['height'] for s in studies.values()]))
    # every chosen frame, and the room the figure needs around her feet
    picks, table = [], {}
    left = right = up = 0
    for name, parts in TAKES.items():
        st = studies[name]
        table[name] = {}
        for part, ts in parts.items():
            kept = []
            for t in ts:
                u = nearest_sound(st, t)
                if u is None:
                    print(f'  {name}.{part}: frame {t} cannot be cut cleanly, left out')
                    continue
                kept.append(u)
                a = st['cuts'][u][..., 3] > 20
                ys, xs = np.nonzero(a)
                left = max(left, st['ax'] - xs.min()); right = max(right, xs.max() - st['ax']); up = max(up, st['by'] - ys.min())
            table[name][part] = [len(picks), len(kept)]
            picks += [(name, u) for u in kept]
            print(f'  {name}.{part}: {kept}')
    ox, oy = int(np.ceil(left * scale)) + 2, int(np.ceil(up * scale)) + 2
    cw, ch = ox + int(np.ceil(right * scale)) + 2, oy + 6
    rows = -(-len(picks) // COLS)
    atlas = Image.new('RGBa', (COLS * cw, rows * ch))
    for i, (name, t) in enumerate(picks):
        st = studies[name]
        src = Image.fromarray(np.clip(st['cuts'][t], 0, 255).astype(np.uint8), 'RGBa')
        w, h = round(src.width * scale), round(src.height * scale)
        im = src.resize((w, h), Image.LANCZOS)
        cell = Image.new('RGBa', (cw, ch))
        cell.paste(im, (ox - round(st['ax'] * scale), oy - round(st['by'] * scale)))
        atlas.paste(cell, ((i % COLS) * cw, (i // COLS) * ch))
    atlas = atlas.convert('RGBA')
    out = os.path.join(ROOT, 'img', 'umpire.webp')
    atlas.save(out, 'WEBP', quality=84, alpha_quality=92, method=6)
    data = dict(cw=cw, ch=ch, cols=COLS, ox=ox, oy=oy, body=BODY, takes=table)
    with open(os.path.join(ROOT, 'js', 'umpire.js'), 'w') as f:
        f.write("""'use strict';
// The umpire: one referee filmed in profile, cut out frame by frame and packed
// into img/umpire.webp by tools/umpire/build.py. Every frame is one cell of
// `cw` x `ch`, numbered along the rows of the atlas, with her feet at
// (`ox`, `oy`) and the figure `body` pixels tall. `takes` gives, as
// [first cell, cells]: the standing loop (`idle.loop`), the turn of the head
// and shoulders toward the far court (`lookfar.turn`) and toward the near one
// (`looknear.turn`), and for each signal the arm going `up`, the `hold` and
// the arm coming `down`.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();
PB.UMPIRE = """ + json.dumps(data, separators=(',', ':')) + ";\n")
    print(f'{len(picks)} frames, cell {cw}x{ch}, atlas {atlas.size[0]}x{atlas.size[1]}, {os.path.getsize(out) // 1024} KB')
    if '--sheet' in sys.argv:
        bg = Image.new('RGB', atlas.size, (43, 98, 196))
        bg.paste(atlas, (0, 0), atlas)
        bg.save(sys.argv[sys.argv.index('--sheet') + 1], quality=86)


if __name__ == '__main__':
    main()
