#!/usr/bin/env python3
"""The crowd's applause, cut from recordings into the layers the game mixes.

A crowd answering a point is not one sound. It is a dense mass of clapping, a
few people close by whose claps can be told apart, voices on the points worth
shouting about, and an ending in which people stop one after another. The game
used to play a second and a half out of the middle of one long ovation, faded
in and out by hand, from a 22 kHz mono file at 48 kbps: a burst of hiss with
no beginning and no end.

So each of those parts is kept here as its own short recording, levelled, and
`js/audio.js` builds every reaction from them (`crowd`):

  dense     a large audience applauding, from its first claps to its own
            ending. The game plays a stretch of the body and then crosses into
            the recording's last 1.4 s, so applause of any length still ends
            the way the people in it ended it.
  near1/2   scattered claps over a murmur: the people sitting close. They lead
            the reaction and trail after it.
  cheer1/2  voices, for the long rallies. Two, so that the same shout does not
            answer two rallies in a row.
  ovation   cheering and clapping that takes eight seconds to die away, for
            the end of the match.

Sources (tools/audio/src):
  applause-large.flac   vidIQ sound library, reaction-large-audience-applause-11892
  ovation.flac          vidIQ sound library, reaction-crowd-cheering-and-clapping-together-14414
  cheer-crowd.flac      vidIQ sound library, reaction-crowd-cheer-0252
  cheer-small.flac      vidIQ sound library, reaction-cheer-with-applause-small-studio-crowd-3329
  near-1.mp3, near-2.mp3  generated for this game with ElevenLabs Sound Effects v3

    crowd.py            writes js/applause.js
    crowd.py --check    also prints the level of every layer as the game gets it
"""
import base64
import os
import subprocess
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'src')
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'js', 'applause.js'))
SR = 48000

# Where the dense applause starts to end, in seconds of the recording: the
# game crosses into the recording here whatever stretch of the body it played.
TAIL = 3.1

# name: source, first second kept, last second kept (None: to the end), target
# level of the loud part in dBFS, the stretch that level is read from (seconds
# of the cut), fade in, fade out, limiter knee and ceiling, MP3 bitrate, and for
# the near layers the second at which their own dying away begins.
LAYERS = {
    'dense':   dict(src='applause-large.flac', start=0.0,  end=None, level=-17.5, read=(0.6, 3.0), fin=0.010, fout=0.03, knee=0.50, ceil=0.84, kbps=128),
    'near1':   dict(src='near-1.mp3',          start=0.95, end=None, level=-27.0, read=(0.1, 2.0), fin=0.040, fout=0.20, knee=0.25, ceil=0.50, kbps=96, hold=2.05),
    'near2':   dict(src='near-2.mp3',          start=0.70, end=None, level=-27.0, read=(0.1, 1.9), fin=0.040, fout=0.20, knee=0.25, ceil=0.50, kbps=96, hold=1.90),
    'cheer1':  dict(src='cheer-crowd.flac',    start=0.40, end=None, level=-15.0, read=(0.3, 1.3), fin=0.080, fout=0.12, knee=0.50, ceil=0.84, kbps=64),
    'cheer2':  dict(src='cheer-small.flac',    start=0.28, end=None, level=-15.0, read=(0.2, 0.8), fin=0.050, fout=0.10, knee=0.50, ceil=0.84, kbps=64),
    'ovation': dict(src='ovation.flac',        start=0.25, end=None, level=-16.5, read=(0.8, 2.4), fin=0.100, fout=0.40, knee=0.50, ceil=0.84, kbps=80),
}


def decode(path):
    """A file as float samples at 48 kHz, with the channels it has."""
    ch = int(subprocess.run(['ffprobe', '-loglevel', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels',
                             '-of', 'csv=p=0', path], capture_output=True, text=True).stdout.strip())
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-f', 'f32le', '-ar', str(SR), '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).astype(np.float64)


def rms_db(a):
    return 20 * np.log10(max(np.sqrt((a ** 2).mean()), 1e-9))


def limit(a, knee, ceil):
    """Untouched below the knee; above it the excess bends towards the ceiling.

    Only the tallest claps reach it, and a clap bent at its tip is still a
    clap, where a clipped one is a click.
    """
    mag = np.abs(a)
    over = mag > knee
    out = a.copy()
    out[over] = np.sign(a[over]) * (knee + (ceil - knee) * np.tanh((mag[over] - knee) / (ceil - knee)))
    return out


def cut(name, spec):
    a = decode(os.path.join(SRC, spec['src']))
    a = a[int(spec['start'] * SR):(int(spec['end'] * SR) if spec['end'] else len(a))]
    lo, hi = (int(t * SR) for t in spec['read'])
    gain = 10 ** ((spec['level'] - rms_db(a[lo:hi].mean(1))) / 20)
    a = limit(a * gain, spec['knee'], spec['ceil'])
    n = int(spec['fin'] * SR)
    a[:n] *= np.linspace(0, 1, n)[:, None]
    n = int(spec['fout'] * SR)
    a[-n:] *= np.linspace(1, 0, n)[:, None]
    return a, gain


def encode(a, kbps):
    """MP3 at 44.1 kHz: every browser the game runs in decodes it."""
    cmd = ['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(a.shape[1]), '-i', '-',
           '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-id3v2_version', '0', '-write_id3v1', '0',
           '-map_metadata', '-1', '-f', 'mp3', '-']
    return subprocess.run(cmd, input=a.astype(np.float32).tobytes(), capture_output=True, check=True).stdout


def main():
    check = '--check' in sys.argv
    out, total = {}, 0
    for name, spec in LAYERS.items():
        a, gain = cut(name, spec)
        mp3 = encode(a, spec['kbps'])
        out[name] = base64.b64encode(mp3).decode()
        total += len(mp3)
        line = f"  {name:8s} {len(a) / SR:4.2f} s  {a.shape[1]} canal(is)  {spec['kbps']:3d} kbps  {len(mp3) / 1024:5.1f} KB  ganho {20 * np.log10(gain):+5.1f} dB"
        if check:
            tmp = subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'mp3', '-i', '-', '-f', 'f32le', '-ar', str(SR), '-'],
                                 input=mp3, capture_output=True, check=True).stdout
            b = np.frombuffer(tmp, np.float32).reshape(-1, a.shape[1])
            lo, hi = (int(t * SR) for t in spec['read'])
            over = (np.abs(a) > spec['knee']).mean() * 100
            line += f"  | nível {rms_db(b[lo:hi].mean(1)):5.1f} dB  pico {20 * np.log10(np.abs(b).max()):5.1f} dB  acima do joelho {over:.3f}%"
        print(line)

    hold = {k: v['hold'] for k, v in LAYERS.items() if 'hold' in v}
    js = [
        "'use strict';",
        "// The crowd's applause, as MP3 inside the page so the game still works",
        "// offline and as a single file. Not one recording but the layers of one:",
        "// `dense`, a large audience from its first claps to its own ending; `near1`",
        "// and `near2`, scattered claps over a murmur, the people sitting close;",
        "// `cheer1` and `cheer2`, voices for the long rallies; `ovation`, cheering",
        "// that takes eight seconds to die away, for the end of the match.",
        "// js/audio.js mixes every reaction from them. PB.CROWD_CUE says where the",
        "// dense applause starts to end and where each near layer starts to thin.",
        "// Written by tools/audio/crowd.py, which names the source of each one.",
        "var PB = (function () {",
        "  var g = typeof window !== 'undefined' ? window : globalThis;",
        "  return g.PB || (g.PB = {});",
        "})();",
        "",
        "PB.CROWD_CUE = { tail: %s, hold: { %s } };" % (TAIL, ', '.join(f'{k}: {v}' for k, v in hold.items())),
        "",
        "PB.CROWD_MP3 = {",
    ]
    js += [f"  {name}: '{b64}'," for name, b64 in out.items()]
    js += ["};", ""]
    with open(OUT, 'w') as f:
        f.write('\n'.join(js))
    print(f"js/applause.js escrito: {len(out)} camadas, {total / 1024:.0f} KB de MP3, {os.path.getsize(OUT) / 1024:.0f} KB no arquivo")


if __name__ == '__main__':
    main()
