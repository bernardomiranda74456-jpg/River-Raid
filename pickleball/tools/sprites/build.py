# Etapa 2 do pipeline de sprites: dos quadros recortados (prep.py) para os
# atlas do jogo. O que cortar de cada clipe está em config.json: para os laços,
# onde procurar e o tamanho da passada; para os golpes, os quadros de início
# (S), fim da armação (B), contato (C) e volta à espera (E), lidos da folha
# numerada que o prep.py gera.
# Para cada personagem: laços (espera e corridas) achados sozinhos, golpes
# reamostrados em volta do quadro de contato, tudo ancorado nos pés e na mesma
# escala, um atlas WebP por animação e a tabela em js/sprites.js.
#   python3 build.py [atleta ...]
import sys, os, json, glob, math
import numpy as np
from PIL import Image

import tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(os.path.dirname(HERE))                 # the game's folder
CLIPS = os.path.join(HERE, 'clips')                           # the source clips, one folder per athlete
ROOT = os.environ.get('SPR_WORK') or os.path.join(tempfile.gettempdir(), 'pb-sprites')   # cut frames; can be thrown away
N_LOOP, N_PREP, N_SWING, N_FOLLOW = 16, 7, 4, 11

CFG = json.load(open(os.path.join(HERE, 'config.json')))

def frames_of(char, clip):
    d = f'{ROOT}/{char}/{clip}'
    stats = json.load(open(d + '/stats.json'))
    return d, stats

def load(d, i):
    # Whatever is left of the magenta backdrop shows as red and blue both
    # above green: a purple cast on a flying ponytail, pink on white socks.
    # Nothing the athletes wear is that colour, so the excess comes out.
    a = np.asarray(Image.open(f'{d}/cut_{i:03d}.png').convert('RGBA')).astype(np.int16)
    spill = np.clip(np.minimum(a[..., 0], a[..., 2]) - a[..., 1], 0, None)
    a[..., 0] -= spill; a[..., 2] -= spill
    # An athlete whose kit the player may recolour has it written in exact
    # colours, so that the game can tell shirt and shorts by hue alone (kit.py).
    if CFG.get(os.path.basename(os.path.dirname(d)), {}).get('kit'):
        a = kit.exact(a.astype(np.float64))[0]
    return Image.fromarray(a.astype(np.uint8), 'RGBA')

def descr(d, st, i):
    # the silhouette, centred on the pelvis and sat on its own lowest point
    im = load(d, i).getchannel('A')
    c = Image.new('L', (400, 480), 0)
    c.paste(im, (int(round(200 - st[i]['cx'])), int(round(470 - st[i]['y1']))))
    return np.asarray(c.resize((50, 60), Image.BILINEAR)).astype(np.float32) / 255

def find_loop(d, st, lo, hi, minlen, maxlen, prefer_long=False):
    D = {i: descr(d, st, i) for i in range(lo, hi + 1)}
    best = None; cands = []
    for a in range(lo, hi + 1 - minlen):
        for b in range(a + minlen, min(hi, a + maxlen) + 1):
            v = float(np.abs(D[a] - D[b]).mean())
            cands.append((v, a, b))
            if best is None or v < best[0]: best = (v, a, b)
    # among the near-best, the shortest whole stride (or the longest, for a slow idle)
    ok = [c for c in cands if c[0] <= best[0] * 1.3 + 0.002]
    pick = max(ok, key=lambda c: c[2] - c[1]) if prefer_long else min(ok, key=lambda c: (c[2] - c[1], c[0]))
    return pick

def place(frames, k_of, anchors):
    # frames: list of RGBA images; k_of[i]: scale; anchors[i]: (ax, ay) in source pixels
    boxes = []
    for im, k, (ax, ay) in zip(frames, k_of, anchors):
        bb = im.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
        boxes.append(bb)
    L = min((bb[0] - ax) * k for bb, k, (ax, ay) in zip(boxes, k_of, anchors))
    T = min((bb[1] - ay) * k for bb, k, (ax, ay) in zip(boxes, k_of, anchors))
    R = max((bb[2] - ax) * k for bb, k, (ax, ay) in zip(boxes, k_of, anchors))
    B = max((bb[3] - ay) * k for bb, k, (ax, ay) in zip(boxes, k_of, anchors))
    ox, oy = int(math.ceil(-L)) + 2, int(math.ceil(-T)) + 2
    cw, ch = ox + int(math.ceil(R)) + 2, oy + int(math.ceil(max(B, 0))) + 2
    cells = []
    for im, bb, k, (ax, ay) in zip(frames, boxes, k_of, anchors):
        crop = im.crop(bb).convert('RGBa')                    # premultiplied, so the resize leaves no dark rim
        w, h = max(1, int(round((bb[2] - bb[0]) * k))), max(1, int(round((bb[3] - bb[1]) * k)))
        crop = crop.resize((w, h), Image.LANCZOS).convert('RGBA')
        cell = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        cell.alpha_composite(crop, (int(round(ox + (bb[0] - ax) * k)), int(round(oy + (bb[1] - ay) * k))))
        cells.append(cell)
    return cells, cw, ch, ox, oy

def atlas(cells, cw, ch, path, quality=84):
    n = len(cells)
    cols = max(1, min(n, int(round(math.sqrt(n * cw * ch) / cw))))
    rows = (n + cols - 1) // cols
    A = Image.new('RGBA', (cols * cw, rows * ch), (0, 0, 0, 0))
    for i, c in enumerate(cells): A.paste(c, ((i % cols) * cw, (i // cols) * ch))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    A.save(path, 'WEBP', quality=quality, method=6, alpha_quality=90)
    return cols, A

def build_char(char):
    cfg = CFG[char]
    bodyH = cfg['bodyH']
    out = {}; preview = []; total_kb = 0; total_px = 0
    def emit(name, cells, cw, ch, ox, oy, extra):
        nonlocal total_kb, total_px
        path = f'{GAME}/img/spr/{char}-{name}.webp'
        cols, A = atlas(cells, cw, ch, path)
        kb = os.path.getsize(path) / 1024
        total_kb += kb; total_px += A.width * A.height
        meta = dict(img=f'spr-{char}-{name}', n=len(cells), cols=cols, cw=cw, ch=ch, ox=ox, oy=oy)
        meta.update(extra)
        out[name] = meta
        preview.append((name, A))
        print(f'  {name:9s} {len(cells):2d} quadros  célula {cw}x{ch}  atlas {A.width}x{A.height}  {kb:5.0f} KB  {extra}')

    # loops: idle and the runs
    for name, lc in cfg.get('loops', {}).items():
        d, st = frames_of(char, lc.get('clip', name))
        if 'len' in lc:      # the stride measured beforehand: only where it starts is searched
            v, a, b = find_loop(d, st, lc['lo'], lc['hi'], lc['len'], lc['len'])
        else:
            v, a, b = find_loop(d, st, lc['lo'], lc['hi'], lc['minlen'], lc['maxlen'], lc.get('long', False))
        L = b - a
        n = min(lc.get('n', N_LOOP), L)
        idx = [a + int(round(i * L / n)) for i in range(n)]
        h0 = st[0]['y1'] - st[0]['y0']
        k = bodyH / h0
        frames = [load(d, i) for i in idx]
        ground = max(st[i]['y1'] for i in range(a, b + 1))
        if lc.get('planted'):
            anchors = [(st[0]['fx'], st[0]['y1'])] * n
        elif lc.get('dir') == 0:
            # Side steps taken on the spot go one way and come back, so there
            # is no steady drift to take out: each frame hangs from its own
            # pelvis, the middle of three to ride over a paddle crossing the
            # hips, and the feet do the stepping under it. Hung from a straight
            # line instead, the body swung a fifth of its width around the
            # player's place on court and jumped when the steps gave way to
            # the waiting pose.
            off = st[0]['fx'] - st[0]['cx']
            mid = lambda i: sorted(st[j]['cx'] for j in (max(i - 1, 0), i, min(i + 1, len(st) - 1)))[1]
            anchors = [(mid(i) + off, ground) for i in idx]
        else:
            # the pelvis, with the clip's slow drift taken out between the two ends of the loop
            off = st[0]['fx'] - st[0]['cx']
            anchors = [(st[a]['cx'] + (st[b]['cx'] - st[a]['cx']) * ((i - a) / L) + off, ground) for i in idx]
        # a size drift between the ends (the runner creeping toward the camera) is taken out the same way
        ha, hb = st[a]['y1'] - st[a]['y0'], st[b]['y1'] - st[b]['y0']
        ks = [k * (1.0 + (ha / hb - 1.0) * ((i - a) / L)) for i in idx]
        cells, cw, ch, ox, oy = place(frames, ks, anchors)
        extra = dict(loop=True, fps=round(n / (L / 24.0), 2), src=[a, b], match=round(v, 4))
        if 'dir' in lc: extra['dir'] = lc['dir']
        emit(name, cells, cw, ch, ox, oy, extra)

    # strokes: ready -> top of the backswing -> contact -> back to ready
    for name, sc in cfg.get('strokes', {}).items():
        d, st = frames_of(char, sc.get('clip', name))
        S, B, C, E = sc['S'], sc['B'], sc['C'], sc['E']
        idx = list(np.linspace(S, B, N_PREP).round().astype(int))
        idx += list(np.linspace(B, C, N_SWING + 1).round().astype(int))[1:]
        idx += list(np.linspace(C, E, N_FOLLOW + 1).round().astype(int))[1:]
        h0 = st[0]['y1'] - st[0]['y0']
        k = bodyH / h0
        frames = [load(d, int(i)) for i in idx]
        # feet planted: one anchor for the clip, with whatever he drifted by the end walked back after contact
        drift = st[E]['cx'] - st[S]['cx']
        anchors = []
        for i in idx:
            u = 0.0 if i <= C else (i - C) / float(E - C)
            anchors.append((st[0]['fx'] + drift * u, st[0]['y1']))
        cells, cw, ch, ox, oy = place(frames, [k] * len(frames), anchors)
        extra = dict(iB=N_PREP - 1, iC=N_PREP - 1 + N_SWING)
        if sc.get('mirror'): extra['mirror'] = True
        emit(name, cells, cw, ch, ox, oy, extra)

    # the serve: the set-up pose he holds, then contact and the follow-through
    if 'serve' in cfg:
        sc = cfg['serve']
        d, st = frames_of(char, 'serve')
        idx = [sc['H']] + list(np.linspace(sc['H'], sc['C'], 3).round().astype(int))[1:] + list(np.linspace(sc['C'], sc['E'], 7).round().astype(int))[1:]
        h0 = st[0]['y1'] - st[0]['y0']
        frames = [load(d, int(i)) for i in idx]
        anchors = [(st[0]['fx'], st[0]['y1'])] * len(idx)
        cells, cw, ch, ox, oy = place(frames, [bodyH / h0] * len(idx), anchors)
        emit('serve', cells, cw, ch, ox, oy, dict(iC=2))
    print(f'  total {char}: {total_kb:.0f} KB, {total_px / 1e6:.1f} megapixels ({total_px * 4 / 1048576:.0f} MB decodificado)')
    # one sheet to look at
    W = max(A.width for _, A in preview); Hh = sum(A.height for _, A in preview)
    sheet = Image.new('RGBA', (W, Hh), (43, 127, 189, 255)); y = 0
    for _, A in preview: sheet.alpha_composite(A, (0, y)); y += A.height
    sheet.convert('RGB').resize((W // 2, Hh // 2), Image.LANCZOS).save(f'{ROOT}/{char}-atlas.jpg', quality=85)
    return dict(view=cfg['view'], bodyH=bodyH, anims=out)

if __name__ == '__main__':
    chars = sys.argv[1:] or list(CFG.keys())
    path = f'{ROOT}/sprites-meta.json'
    meta = json.load(open(path)) if os.path.exists(path) else {}
    for c in chars:
        print(c)
        meta[c] = build_char(c)
    json.dump(meta, open(path, 'w'))
    js = ("'use strict';\n"
          "// The players as sprites: every movement is a short clip made with vidIQ's\n"
          "// video model from one still of the athlete, cut out frame by frame, anchored\n"
          "// at the feet and packed into one atlas per animation (img/spr/). `bodyH` is\n"
          "// the height in atlas pixels of the athlete standing ready; (ox, oy) is where\n"
          "// the point between the feet sits in each cell. Loops carry their own frame\n"
          "// rate; strokes carry the index of the top of the backswing (iB) and of\n"
          "// contact (iC). Built by the sprite pipeline, never by hand.\n"
          "var PB = (function () {\n  var g = typeof window !== 'undefined' ? window : globalThis;\n  return g.PB || (g.PB = {});\n})();\n"
          "PB.SPRITES = " + json.dumps(meta, separators=(',', ':')) + ";\n")
    open(f'{GAME}/js/sprites.js', 'w').write(js)
    # the page carries one hidden <img> per atlas; the block between the markers is rewritten here
    tags = []
    for c, cm in meta.items():
        for name, a in cm['anims'].items():
            rows = (a['n'] + a['cols'] - 1) // a['cols']
            tags.append(f'  <img id="{a["img"]}" src="img/spr/{c}-{name}.webp" alt="" width="{a["cols"] * a["cw"]}" height="{rows * a["ch"]}" hidden decoding="async">')
    html = open(f'{GAME}/index.html').read()
    i0 = html.index('<!--SPRITES-->') + len('<!--SPRITES-->'); i1 = html.index('  <!--/SPRITES-->')
    html = html[:i0] + '\n' + '\n'.join(tags) + '\n' + html[i1:]
    open(f'{GAME}/index.html', 'w').write(html)
    # the page carries one hidden <img> per atlas; the block between the markers is rewritten here
    tags = []
    for c, cm in meta.items():
        for name, a in cm['anims'].items():
            rows = (a['n'] + a['cols'] - 1) // a['cols']
            tags.append(f'  <img id="{a["img"]}" src="img/spr/{c}-{name}.webp" alt="" width="{a["cols"] * a["cw"]}" height="{rows * a["ch"]}" hidden decoding="async">')
    html = open(f'{GAME}/index.html').read()
    i0 = html.index('<!--SPRITES-->') + len('<!--SPRITES-->'); i1 = html.index('  <!--/SPRITES-->')
    html = html[:i0] + '\n' + '\n'.join(tags) + '\n' + html[i1:]
    open(f'{GAME}/index.html', 'w').write(html)
    print('js/sprites.js escrito:', ', '.join(meta.keys()))
