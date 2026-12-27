# Etapa 1 do pipeline de sprites: de um clipe sobre fundo liso para quadros
# RGBA só com o jogador, mais as medidas de cada quadro e uma folha numerada
# para inspeção. Os clipes vêm do modelo de vídeo do vidIQ (MiniMax H3, 480p,
# 4 s), todos partindo da mesma imagem do atleta em posição de espera
# (start/), e ficam em clips/<atleta>/<movimento>.mp4.
#   python3 prep.py <atleta> <movimento> [<movimento> ...]
# Precisa de ffmpeg, numpy, scipy e Pillow. Os quadros recortados vão para a
# pasta de trabalho (SPR_WORK, ou a pasta temporária do sistema).
#
# O modelo de vídeo às vezes troca a cor do fundo no meio do clipe (preto,
# marinho, pêssego), e aí o recorte por cor come o que tem a cor do fundo:
# cabelo, saia, tênis. Nesses quadros, e só neles, um segmentador de pessoas
# completa o recorte. É opcional: aponte SPR_SEG para o arquivo
# u2net_human_seg.onnx (do projeto aberto rembg, 176 MB, fora do repositório)
# e instale onnxruntime. Sem ele, os quadros de fundo trocado saem só pela cor.
# Um clipe cujo fundo ganha sombra no chão sem chegar a trocar de cor pede o
# segmentador em todos os quadros: liste o movimento em "segall" do atleta em
# config.json (ou rode com SPR_SEG_ALL=1).
import sys, os, glob, json, subprocess
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

import tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(os.path.dirname(HERE))                 # the game's folder
CLIPS = os.path.join(HERE, 'clips')                           # the source clips, one folder per athlete
SEG_ALL = False                                               # ask the segmenter on every frame of the clip being cut
ROOT = os.environ.get('SPR_WORK') or os.path.join(tempfile.gettempdir(), 'pb-sprites')   # cut frames; can be thrown away

def bg_colour(a):
    # the backdrop is one flat colour per frame, whatever colour the model made it:
    # the median of a border strip, and how flat that strip is
    h, w, _ = a.shape
    strip = np.concatenate([a[:6].reshape(-1, 3), a[-3:].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    med = np.median(strip, axis=0)
    spread = float(np.sqrt(((strip - med) ** 2).sum(axis=1)).mean())
    return med, spread

def chroma_share(a, bg):
    k = bg - bg.mean()                                   # the backdrop's chroma
    kk = float((k * k).sum())
    if kk < 2000.0: return None                          # a grey backdrop has no chroma to follow
    return ((a - a.mean(axis=-1, keepdims=True)) * k).sum(axis=-1) / kk

def unspill(a, alpha, bg, mlim):
    m = chroma_share(a, bg)
    if m is None: return alpha, a
    # the figure proper: opaque, and no more of the backdrop's chroma than its own colours have
    clean = ndimage.binary_erosion((alpha > 0.98) & (m <= mlim), iterations=2)
    if not clean.any(): return alpha, a
    far, idx = ndimage.distance_transform_edt(~clean, return_distances=True, return_indices=True)
    own = np.clip(m[idx[0], idx[1]], 0.0, mlim)          # what the figure's own colour carries there
    t = np.clip((m - own) / (1.0 - own), 0.0, 1.0)
    t = np.clip((t - 0.08) / 0.92, 0.0, 0.97)
    t = np.where((alpha > 0) & ~clean, t, 0.0)[..., None]
    out = np.where(t > 0, (a - t * bg) / (1.0 - t), a).clip(0, 255)
    # Close to the figure, a blurred edge is the figure's own colour seen
    # through the blur: lean on the nearest clean pixel, more the more of the
    # backdrop there was, and less with distance.
    near = np.clip(1.0 - (far - 10.0) / 8.0, 0.0, 1.0)[..., None]
    lean = np.clip(t * 3.0, 0.0, 1.0) * near
    out = out + (a[idx[0], idx[1]] - out) * lean
    return alpha * (1.0 - t[..., 0]), out

_SEG = None
def person(a):
    # where the person is, 0..1, from an open human-segmentation network; None without the model
    global _SEG
    path = os.environ.get('SPR_SEG')
    if not path or not os.path.exists(path): return None
    if _SEG is None:
        import onnxruntime as ort
        opts = ort.SessionOptions(); opts.intra_op_num_threads = int(os.environ.get('SPR_SEG_THREADS', '0'))
        _SEG = ort.InferenceSession(path, opts, providers=['CPUExecutionProvider'])
    H, W = a.shape[:2]; x0 = (W - H) // 2                     # the athlete stays in the middle square
    crop = Image.fromarray(a[:, x0:x0 + H].astype(np.uint8)).resize((320, 320), Image.BILINEAR)
    x = (np.asarray(crop).astype(np.float32) / 255.0 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    y = _SEG.run(None, {_SEG.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0]
    y = (y - y.min()) / (y.max() - y.min() + 1e-6)
    m = np.asarray(Image.fromarray((y * 255).astype(np.uint8)).resize((H, H), Image.BILINEAR)).astype(np.float32) / 255
    out = np.zeros((H, W), np.float32); out[:, x0:x0 + H] = m
    return out

def rescue(alpha, dist, spread, seg, dark=True):
    # A frame whose backdrop left the chroma colour. The key still draws every
    # edge where the figure differs from the backdrop; the network says where
    # the person is where it cannot.
    who = seg > 0.5
    if who.sum() < 2000: return alpha
    ys, xs = np.nonzero(who)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max(); h = y1 - y0; w = x1 - x0
    # the inside of the person, pulled in a little so no backdrop comes with it
    inside = ndimage.binary_erosion(who, iterations=2)
    out = np.maximum(alpha, ndimage.gaussian_filter(inside.astype(np.float32), 0.8))
    # a dark paddle on a dark backdrop: a tighter key, taken only as a compact
    # new blob above the ankles, never as a rim around what is already there
    # (only on a backdrop that went dark: on any other the plain key already has the paddle, and a
    # tighter one would take every patch of backdrop that is a shade off)
    tight = (dist > 14.0 + spread) & ~ndimage.binary_dilation(out > 0.5, iterations=5) & dark
    tight = ndimage.binary_opening(tight, iterations=2)
    tight[int(y1 - 0.10 * h):] = False
    lab, n = ndimage.label(tight)
    if n:
        sizes = ndimage.sum(tight, lab, range(1, n + 1))
        blob = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz >= 120])
        blob = ndimage.binary_dilation(blob, iterations=6) & (dist > 14.0 + spread)
        blob &= ndimage.binary_dilation(who, iterations=60)   # something the player holds, not a far corner
        out = np.maximum(out, ndimage.gaussian_filter(blob.astype(np.float32), 0.6))
    # a floor, a disc of light or a shadow under the feet is not the player
    low = np.zeros(who.shape, bool); low[int(y1 - 0.12 * h):] = True
    feet = ndimage.gaussian_filter(ndimage.binary_dilation(who, iterations=2).astype(np.float32), 0.8)
    out = np.where(low, np.minimum(out, feet), out)
    # nothing the player holds reaches further from him than a paddle at arm's length: shapes the video
    # model paints at the edge of the frame are not his
    out = np.where(ndimage.distance_transform_edt(~who) > 110.0, 0.0, out)
    # a patch of backdrop a shade off, beside the player: faint all over, unlike anything he holds
    # (judged a few pixels clear of the body, so its soft rim does not tie every patch to it, and then
    # taken out right up to the body)
    away = ~ndimage.binary_dilation(who, iterations=8)
    lab, n = ndimage.label((out > 0.08) & away)
    if n:
        idx = range(1, n + 1)
        area = np.asarray(ndimage.sum(np.ones_like(out), lab, idx)); mean = np.asarray(ndimage.mean(out, lab, idx))
        faint = [i + 1 for i in range(n) if area[i] >= 40 and mean[i] < 0.55]
        if faint:
            patch = ndimage.binary_dilation(np.isin(lab, faint), iterations=10) & ~ndimage.binary_dilation(who, iterations=1)
            out = np.where(patch, 0.0, out)
    # the paddle held in front of the chest, the colour of the backdrop, is a hole in the middle of the body
    solid = out > 0.5
    holes, n = ndimage.label(ndimage.binary_fill_holes(solid) & ~solid)
    for i, (cy, cx) in enumerate(ndimage.center_of_mass(np.ones_like(holes), holes, range(1, n + 1))):
        if abs(cx - (x0 + x1) / 2) < 0.22 * w and y0 + 0.12 * h < cy < y0 + 0.62 * h:
            out = np.where(holes == i + 1, 1.0, out)
    return out

def desmudge(alpha):
    """The backdrop sometimes grows a cast shadow under the feet, or a patch of
    another shade as it starts to drift: faint, see-through stains that are no
    part of the athlete. What is solid stays, with a thin fringe around it. A
    stain keeps nothing on the floor, and elsewhere only what is at least half
    there, which a fast paddle's motion blur is and a patch of backdrop is not.
    Frames with nothing much to remove are left exactly as they were."""
    solid = ndimage.binary_opening(alpha > 0.8, iterations=1)
    if not solid.any(): return alpha
    rows = np.nonzero(solid.any(axis=1))[0]
    y0, y1 = int(rows[0]), int(rows[-1])
    near = ndimage.binary_dilation(solid, iterations=3)
    keep = near | (alpha >= 0.5)
    floor = np.zeros_like(solid)
    floor[int(y1 - 0.10 * (y1 - y0 + 1)):] = True
    keep &= ~floor | near
    if int(((alpha > 0.08) & ~keep).sum()) < 300: return alpha
    return np.where(keep, alpha, 0.0)


def key(path, palette=None, bg0=None):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    bg, spread = bg_colour(a)
    dist = np.sqrt(((a - bg) ** 2).sum(axis=2))
    t0, t1 = 20.0 + spread, 50.0 + spread
    alpha = np.clip((dist - t0) / (t1 - t0), 0.0, 1.0)
    # the backdrop is no longer the clip's own; SPR_SEG_ALL=1 asks the network about every frame of a clip
    # whose backdrop grows shadows and patches without ever leaving its colour
    drifted = bg0 is not None and float(np.abs(bg - bg0).max()) > 40.0
    if bg0 is not None and (drifted or SEG_ALL):
        seg = person(a)
        if seg is not None: alpha = rescue(alpha, dist, spread, seg, drifted and float(bg.max()) < 90.0)
    alpha = desmudge(alpha)
    solid = alpha > 0.5
    lab, n = ndimage.label(solid)
    dropped = 0
    if n > 1:                                      # the player and whatever he holds; not the stray ball
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        big = sizes.max()
        # and nothing further from him than a paddle at arm's length: a strip at the edge of the frame is not his
        reach = ndimage.distance_transform_edt(lab != int(np.argmax(sizes)) + 1)
        near = np.asarray(ndimage.minimum(reach, lab, range(1, n + 1)))
        keep = np.zeros(n + 1, bool)
        for i, sz in enumerate(sizes):
            if sz >= 0.02 * big and near[i] <= 110.0: keep[i + 1] = True
            else: dropped += int(sz)
        mask = ndimage.binary_dilation(keep[lab], iterations=3)
        alpha = alpha * mask
        solid = keep[lab]
    # A ball caught in mid air by a soft key never counts as solid, so it is
    # not among the pieces above: whatever faint island touches nothing solid
    # goes too. Blur that hangs on the figure is left alone.
    soft, m = ndimage.label(alpha > 0.08)
    if m > 1:
        held = np.asarray(ndimage.maximum(solid, soft, range(1, m + 1))) > 0
        stray = (soft > 0) & ~np.concatenate(([True], held))[soft]
        dropped += int(stray.sum())
        alpha = np.where(stray, 0.0, alpha)
    # Motion blur (a swinging ponytail, a fast paddle) leaves soft tufts where
    # the figure and the backdrop are mixed. Near the edge, measure how much of
    # the backdrop's own chroma a pixel carries beyond what the solid figure
    # next to it carries, and take that share of the backdrop out of the
    # pixel's colour and out of its opacity.
    # Only where the athlete's own colours (the palette of the sharp first
    # frame) stay well clear of this frame's backdrop: when the video model
    # lets the backdrop drift toward the shirt's colour, there is nothing safe
    # to take out.
    if palette is not None:
        own = chroma_share(palette, bg)
        if own is not None:
            mlim = float(np.percentile(own, 99.5)) + 0.03
            if mlim <= 0.55: alpha, a = unspill(a, alpha, bg, max(mlim, 0.12))
    # The rim of the figure is a blend with the backdrop, whatever its colour.
    # Pull the matte in by a pixel, and paint the rim with the colour of the
    # nearest pixel that is safely inside, so no coloured fringe survives.
    alpha = ndimage.minimum_filter(alpha, size=3)
    alpha = ndimage.gaussian_filter(alpha, 0.6)
    core = ndimage.binary_erosion(alpha > 0.98, iterations=1)
    if core.any():
        far, idx = ndimage.distance_transform_edt(~core, return_distances=True, return_indices=True)
        inside = a[idx[0], idx[1]]
        rgb = np.where((core | (far > 2.5))[..., None], a, inside)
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
    global SEG_ALL
    cfg = json.load(open(os.path.join(HERE, 'config.json'))).get(char, {})
    SEG_ALL = os.environ.get('SPR_SEG_ALL') == '1' or clip in cfg.get('segall', [])
    d = f'{ROOT}/{char}/{clip}'
    os.makedirs(d, exist_ok=True)
    for f in glob.glob(d + '/*.png'): os.remove(f)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{CLIPS}/{char}/{clip}.mp4', d + '/raw_%03d.png'], check=True)
    files = sorted(glob.glob(d + '/raw_*.png'))
    stats = []; thumbs = []; first = None; total_dropped = 0; palette = None; bg0 = None
    for i, f in enumerate(files):
        rgba, dropped, bg, spread, risk = key(f, palette, bg0)
        if bg0 is None: bg0 = bg
        if palette is None:                       # the player's colours, from the first frame
            src = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
            inner = ndimage.binary_erosion(rgba[..., 3] > 250, iterations=3)
            px = src[inner]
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
