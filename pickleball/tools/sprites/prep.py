# Etapa 1 do pipeline de sprites: de um clipe sobre fundo liso para quadros
# RGBA só com o jogador, mais as medidas de cada quadro e uma folha numerada
# para inspeção. Os clipes vêm do modelo de vídeo do vidIQ (MiniMax H3, 480p,
# 4 s), todos partindo da mesma imagem do atleta em posição de espera
# (start/), e ficam em clips/<atleta>/<movimento>.mp4.
#   python3 prep.py <atleta> <movimento> [<movimento> ...]
# Precisa de ffmpeg, numpy, scipy e Pillow. Os quadros recortados vão para a
# pasta de trabalho (SPR_WORK, ou a pasta temporária do sistema).
import sys, os, glob, json, subprocess
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

import tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(os.path.dirname(HERE))                 # the game's folder
CLIPS = os.path.join(HERE, 'clips')                           # the source clips, one folder per athlete
ROOT = os.environ.get('SPR_WORK') or os.path.join(tempfile.gettempdir(), 'pb-sprites')   # cut frames; can be thrown away

def bg_colour(a):
    # the backdrop is one flat colour per frame, whatever colour the model made it:
    # the median of a border strip, and how flat that strip is
    h, w, _ = a.shape
    strip = np.concatenate([a[:6].reshape(-1, 3), a[-3:].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    med = np.median(strip, axis=0)
    spread = float(np.sqrt(((strip - med) ** 2).sum(axis=1)).mean())
    return med, spread

def key(path, palette=None):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    bg, spread = bg_colour(a)
    dist = np.sqrt(((a - bg) ** 2).sum(axis=2))
    t0, t1 = 20.0 + spread, 50.0 + spread
    alpha = np.clip((dist - t0) / (t1 - t0), 0.0, 1.0)
    solid = alpha > 0.5
    lab, n = ndimage.label(solid)
    dropped = 0
    if n > 1:                                      # the player and whatever he holds; not the stray ball
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        big = sizes.max()
        keep = np.zeros(n + 1, bool)
        for i, sz in enumerate(sizes):
            if sz >= 0.02 * big: keep[i + 1] = True
            else: dropped += int(sz)
        mask = ndimage.binary_dilation(keep[lab], iterations=3)
        alpha = alpha * mask
    # The rim of the figure is a blend with the backdrop, whatever its colour.
    # Pull the matte in by a pixel, and paint the rim with the colour of the
    # nearest pixel that is safely inside, so no coloured fringe survives.
    alpha = ndimage.minimum_filter(alpha, size=3)
    alpha = ndimage.gaussian_filter(alpha, 0.6)
    core = ndimage.binary_erosion(alpha > 0.98, iterations=1)
    if core.any():
        idx = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
        inside = a[idx[0], idx[1]]
        rgb = np.where(core[..., None], a, inside)
    else:
        rgb = a
    rgba = np.dstack([rgb, alpha[..., None] * 255.0]).clip(0, 255).astype(np.uint8)
    # how much of the player's own colours sit close to this backdrop: 0 is safe
    risk = 0.0
    if palette is not None:
        risk = float((np.sqrt(((palette - bg) ** 2).sum(axis=1)) < t1 + 8).mean())
    return rgba, dropped, bg, spread, risk

def measure(rgba):
    al = rgba[..., 3] > 127
    ys, xs = np.nonzero(al)
    y0, y1, x0, x1 = int(ys.min()), int(ys.max()), int(xs.min()), int(xs.max())
    h = y1 - y0
    band = (ys > y0 + 0.46 * h) & (ys < y0 + 0.60 * h)          # the pelvis: the steadiest part of a body
    cx = float(xs[band].mean()) if band.any() else float(xs.mean())
    feet = ys > y1 - 0.05 * h
    fx = float((xs[feet].min() + xs[feet].max()) / 2)
    return dict(x0=x0, x1=x1, y0=y0, y1=y1, cx=cx, fx=fx, area=int(al.sum()))

def run(char, clip):
    d = f'{ROOT}/{char}/{clip}'
    os.makedirs(d, exist_ok=True)
    for f in glob.glob(d + '/*.png'): os.remove(f)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{CLIPS}/{char}/{clip}.mp4', d + '/raw_%03d.png'], check=True)
    files = sorted(glob.glob(d + '/raw_*.png'))
    stats = []; thumbs = []; first = None; total_dropped = 0; palette = None
    for i, f in enumerate(files):
        rgba, dropped, bg, spread, risk = key(f, palette)
        if palette is None:                       # the player's colours, from the first frame
            src = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
            px = src[rgba[..., 3] > 250]
            palette = px[:: max(1, len(px) // 4000)]
        total_dropped += dropped
        Image.fromarray(rgba, 'RGBA').save(f'{d}/cut_{i:03d}.png')
        os.remove(f)
        st = measure(rgba)
        st['bg'] = [int(v) for v in bg]; st['spread'] = round(spread, 1); st['risk'] = round(risk, 3)
        small = np.asarray(Image.fromarray(rgba[..., 3]).resize((108, 60))).astype(np.float32) / 255
        if first is None: first = small
        st['d'] = float(np.abs(small - first).mean())
        stats.append(st)
        if i % 3 == 0:
            t = Image.new('RGBA', (864, 480), (43, 127, 189, 255)); t.alpha_composite(Image.fromarray(rgba, 'RGBA'))
            t = t.convert('RGB').crop((216, 0, 648, 480)).resize((144, 160), Image.LANCZOS)
            ImageDraw.Draw(t).text((4, 2), str(i) + (' !' if risk > 0.04 else ''), fill=(255, 255, 0) if risk <= 0.04 else (255, 60, 60))
            thumbs.append(t)
    json.dump(stats, open(d + '/stats.json', 'w'))
    cols = 12; rows = (len(thumbs) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * 144, rows * 160), (20, 30, 40))
    for i, t in enumerate(thumbs): sheet.paste(t, ((i % cols) * 144, (i // cols) * 160))
    sheet.save(f'{ROOT}/{char}/{clip}-folha.png')
    h = [s['y1'] - s['y0'] for s in stats]; cx = [s['cx'] for s in stats]
    bad = [i for i, st in enumerate(stats) if st['risk'] > 0.04]
    runs = []
    for i in bad:
        if runs and i == runs[-1][1] + 1: runs[-1][1] = i
        else: runs.append([i, i])
    print('  quadros arriscados:', ', '.join(f'{a}-{b}' for a, b in runs) or 'nenhum')
    print(f"{char}/{clip}: {len(files)} quadros | altura {min(h)}..{max(h)} (q0 {h[0]}) | pelve x {min(cx):.0f}..{max(cx):.0f} | topo mín {min(s['y0'] for s in stats)} base máx {max(s['y1'] for s in stats)} | pixels soltos removidos {total_dropped} | d fim {stats[-1]['d']:.3f} pico {max(s['d'] for s in stats):.3f}")

if __name__ == '__main__':
    char = sys.argv[1]
    for clip in sys.argv[2:]: run(char, clip)
