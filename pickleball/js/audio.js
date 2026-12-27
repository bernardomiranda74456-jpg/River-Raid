'use strict';
// Tiny synthesised sound bank — no assets, works offline.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();

PB.Audio = (function () {
  let ctx = null, master = null, muted = false;
  // The recorded crowd, layer by layer (js/applause.js), decoded once per
  // context. Until it is ready (or if the browser cannot decode MP3) the
  // synthesised crowd stands in. Everything the stands say goes through one
  // gain, so they can be hushed as one.
  const crowd = {};
  let crowdBus = null, lastNear = '', lastCheer = '';
  // the umpire's spoken calls, decoded once alongside the applause
  const calls = {};
  // music: decoded tracks, what is playing, and what was asked for before it
  // could play (no context yet, or the track still decoding)
  const music = {};
  let musicSrc = null, musicGain = null, musicName = null, musicPending = null;
  const MUSIC_VOL = { menu: 0.5, win: 0.8, lose: 0.8 };

  // Audio is a nicety: if the context cannot be created (older iOS, a frame
  // without permission, an autoplay policy) the game must carry on silently.
  function init() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.7;
        master.connect(ctx.destination);
      } catch (e) {
        ctx = null;
        master = null;
        return;
      }
    }
    unlock();
    loadCrowd();
    loadCalls();
    loadMusic();
  }

  function loadMusic() {
    if (!ctx || !PB.MUSIC_MP3) return;
    for (const name in PB.MUSIC_MP3) {
      if (music[name] !== undefined) continue;
      music[name] = null;
      try {
        const bin = atob(PB.MUSIC_MP3[name]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        ctx.decodeAudioData(bytes.buffer, buf => {
          music[name] = buf;
          if (musicPending === name) playMusic(name);
        }, () => { music[name] = null; });
      } catch (e) { music[name] = null; }
    }
  }

  // Start a track, fading out whatever was playing. `menu` loops; the end cues
  // play once. Asking for a track that cannot play yet remembers it, and it
  // starts as soon as it can. Music goes through the master gain, so muting
  // silences it without losing its place. Returns false only when there is no
  // music to play at all, so the caller can fall back to a synthesised cue.
  function playMusic(name) {
    if (!PB.MUSIC_MP3 || !PB.MUSIC_MP3[name]) return false;
    if (musicName === name && musicSrc) return true;
    fadeOutMusic(0.5);
    musicPending = name;
    if (!ctx || !music[name]) return true;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = music[name];
      src.loop = name === 'menu';
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(MUSIC_VOL[name] || 0.6, now + 0.3);
      src.connect(g); g.connect(master);
      src.start(now);
      src.onended = () => { if (musicSrc === src) { musicSrc = null; musicName = null; } };
      musicSrc = src; musicGain = g; musicName = name; musicPending = null;
    } catch (e) { /* music is a nicety */ }
    return true;
  }

  function fadeOutMusic(secs) {
    const src = musicSrc, g = musicGain;
    musicSrc = null; musicGain = null; musicName = null;
    if (!src || !ctx) return;
    try {
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0, now + secs);
      src.stop(now + secs + 0.05);
    } catch (e) { /* already stopped */ }
  }

  function stopMusic(secs) {
    musicPending = null;
    fadeOutMusic(secs === undefined ? 0.6 : secs);
  }
  function musicPlaying() { return musicName; }

  function loadCrowd() {
    if (!ctx || !PB.CROWD_MP3) return;
    for (const name in PB.CROWD_MP3) {
      if (crowd[name] !== undefined) continue;
      crowd[name] = null;                       // claimed, so it decodes once
      try {
        const bin = atob(PB.CROWD_MP3[name]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        // Callback form: older Safari returns no promise from decodeAudioData.
        ctx.decodeAudioData(bytes.buffer, buf => { crowd[name] = buf; }, () => { crowd[name] = null; });
      } catch (e) { crowd[name] = null; }
    }
  }
  function hasApplause() { return !!crowd.dense; }

  // ── the crowd ─────────────────────────────────────────────────────────────
  // A stand answering a point is several sounds at once, and the reaction is
  // mixed from them every time, so no two points sound the same:
  //   near   a few people close by, whose claps can be told apart. They start
  //          at once and are still clapping when the rest have stopped.
  //   dense  the mass of the stand. It swells in under the umpire's call,
  //          holds for longer the longer the rally was, and then crosses into
  //          the last second of the recording, where that audience itself
  //          stopped clapping: the ending is theirs, not a fade.
  //   cheer  voices, only for a rally worth shouting about, and never the
  //          same shout twice running.
  // The end of the match gets all of it, over an ovation that takes eight
  // seconds to die away.
  const XFADE = 0.22;
  const UP = new Float32Array(24), DOWN = new Float32Array(24);
  for (let i = 0; i < 24; i++) { UP[i] = Math.sin(i / 23 * Math.PI / 2); DOWN[i] = Math.cos(i / 23 * Math.PI / 2); }
  const scaled = (curve, k) => { const out = new Float32Array(curve.length); for (let i = 0; i < out.length; i++) out[i] = curve[i] * k; return out; };

  function bus() {
    if (!crowdBus) { crowdBus = ctx.createGain(); crowdBus.connect(master); }
    return crowdBus;
  }

  // one stretch of one recording, under a gain that `shape` schedules
  function layer(buf, when, offset, rate, shape, stopAt) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = 0;
    shape(g.gain);
    src.connect(g); g.connect(bus());
    src.start(when, Math.max(0, Math.min(offset, buf.duration - 0.05)));
    if (stopAt) src.stop(stopAt);
  }
  const other = (a, b, last) => (last === a ? b : last === b ? a : Math.random() < 0.5 ? a : b);

  function cheer(p, final, delay) {
    const cue = PB.CROWD_CUE || { tail: 3.1, hold: {} };
    const now = ctx.currentTime, t0 = now + 0.02;
    // 0 for an ace or a fault, 1 for a rally of a dozen shots
    const q = final ? 1 : Math.max(0, Math.min(1, (p - 0.45) / 0.55));
    const rate = 0.97 + Math.random() * 0.07;
    const swell = 0.16 + delay * 0.7;
    // seconds from the first clap to the moment the stand starts to stop
    const body = Math.max(swell + XFADE + 0.05, final ? 2.6 : 0.65 + 0.6 * q);
    const gD = final ? 0.9 : 0.62 + 0.36 * q;
    const tx = t0 + body;

    const b = bus().gain;
    b.cancelScheduledValues(now);
    b.setTargetAtTime(1, now, 0.03);

    const dense = crowd.dense;
    const room = cue.tail - body * rate - 0.15;       // how far into the recording the body may start
    if (room > 0.45) {
      // the body, from anywhere in the recording, crossed into its own ending
      const from = 0.4 + Math.random() * (room - 0.4);
      layer(dense, t0, from, rate, g => {
        g.setValueAtTime(0, t0);
        g.linearRampToValueAtTime(gD, t0 + swell);
        g.setValueCurveAtTime(scaled(DOWN, gD), tx - XFADE, XFADE);
      }, tx + 0.05);
      layer(dense, tx - XFADE, cue.tail - XFADE * rate, rate, g => {
        g.setValueCurveAtTime(scaled(UP, gD), tx - XFADE, XFADE);
      });
    } else {
      // too long a body for that: the recording, simply, up to its own ending
      layer(dense, t0, cue.tail - body * rate, rate, g => {
        g.setValueAtTime(0, t0);
        g.linearRampToValueAtTime(gD, t0 + swell);
      });
    }

    const nearName = other('near1', 'near2', lastNear);
    if (crowd[nearName]) {
      lastNear = nearName;
      const hold = (cue.hold && cue.hold[nearName]) || 2;
      const gN = final ? 0.9 : 0.65 + 0.3 * q;
      layer(crowd[nearName], t0, Math.max(0.05, hold - (body + 0.35) * rate), rate, g => {
        g.setValueAtTime(0, t0);
        g.linearRampToValueAtTime(gN, t0 + 0.05);
      });
    }

    if (final || q >= 0.55) {
      const name = final ? 'cheer1' : other('cheer1', 'cheer2', lastCheer);
      if (crowd[name]) {
        lastCheer = name;
        const gC = final ? 0.75 : 0.3 + 0.5 * (q - 0.55) / 0.45;
        layer(crowd[name], t0, 0, 0.96 + Math.random() * 0.09, g => { g.setValueAtTime(gC, t0); });
      }
    }
    if (final && crowd.ovation) layer(crowd.ovation, t0, 0, 1, g => { g.setValueAtTime(0.9, t0); });
  }

  // The next serve is struck: whatever the stands are still doing drops away,
  // as a crowd does when play resumes, without being cut off.
  function hush() {
    if (!ctx || !crowdBus) return;
    try {
      const now = ctx.currentTime;
      crowdBus.gain.cancelScheduledValues(now);
      crowdBus.gain.setTargetAtTime(0.3, now, 0.25);
    } catch (e) { /* ignore */ }
  }

  function loadCalls() {
    if (!ctx || !PB.CALLS_MP3) return;
    for (const name in PB.CALLS_MP3) {
      if (calls[name] !== undefined) continue;
      calls[name] = null;                       // claimed, so it decodes once
      try {
        const bin = atob(PB.CALLS_MP3[name]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        ctx.decodeAudioData(bytes.buffer, buf => { calls[name] = buf; }, () => { calls[name] = null; });
      } catch (e) { calls[name] = null; }
    }
  }
  function hasCall(name) { return !!calls[name]; }

  // The call the umpire makes at the end of a rally. It goes out in front of
  // the crowd, because the umpire calls it and the crowd answers.
  function call(name) {
    if (!ctx || muted || !calls[name]) return 0;
    try {
      resume();
      const buf = calls[name];
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = 0.95;
      src.connect(g); g.connect(master);
      src.start(now);
      return buf.duration;
    } catch (e) { return 0; }
  }

  // iOS keeps a fresh context suspended and only honours resume() from inside a
  // user gesture. It can also stop a running context later on (an interruption:
  // the phone turning, a notification, the app losing the audio session), and
  // then only another gesture brings it back. So this is not a one-time unlock:
  // every tap checks, and a context that is not running gets resumed there,
  // with one silent sample played in the same gesture, the classic unlock for
  // WebKit that is harmless everywhere else.
  function unlock() {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    try {
      quiet(ctx.resume());
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) { /* ignore */ }
  }

  // Outside a gesture a resume may be refused, but trying costs nothing; iOS
  // reports an interrupted context as 'interrupted', not 'suspended'.
  function resume() {
    try { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') quiet(ctx.resume()); } catch (e) { /* ignore */ }
  }
  function state() { return ctx ? ctx.state : 'none'; }
  // a refused resume() is expected outside a gesture, not an error
  function quiet(p) { if (p && p.catch) p.catch(() => {}); }
  // the page went to the background: nothing should keep playing there
  function suspend() { try { if (ctx && ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ } }

  function noise(dur) {
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  function blip(freq, dur, type, vol, slideTo) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  }

  function play(kind, power, final, delay) {
    if (!ctx || muted) return;
    try {
      playInner(kind, power, !!final, Math.max(0, delay || 0));
    } catch (e) { /* never let a sound break the frame */ }
  }

  function playInner(kind, power, final, delay) {
    resume();
    const p = Math.max(0.2, Math.min(1, power || 0.6));
    if (kind === 'hit') {
      const src = noise(0.05);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1500 + p * 1800; f.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5 * p, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.06);
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
      blip(700 + p * 500, 0.05, 'square', 0.10 * p);
    } else if (kind === 'bounce') {
      blip(300 + p * 200, 0.06, 'sine', 0.16 * p, 180);
    } else if (kind === 'net') {
      const src = noise(0.09);
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
      src.connect(f); f.connect(g); g.connect(master);
      src.start();
    } else if (kind === 'crowd' && crowd.dense) {
      cheer(p, final, delay);
    } else if (kind === 'crowd') {
      // Fallback while the recording is not decoded: a stand full of people at
      // the end of a point: a low roar and a brighter
      // hiss that swell and fall together, a scatter of claps on top, and on the
      // big points a whistle or two. Loud enough to be heard on a phone speaker.
      const dur = 2.0 + p * 1.3;
      const now = ctx.currentTime;
      const layer = (freq, q, peak) => {
        const src = noise(dur);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(peak, now + 0.22);
        g.gain.setValueAtTime(peak, now + 0.22 + dur * 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(f); f.connect(g); g.connect(master);
        src.start();
      };
      layer(420, 0.6, 0.30 * p + 0.06);          // the roar
      layer(1400 + p * 600, 0.8, 0.20 * p + 0.04); // the hiss of many voices
      const claps = Math.round(10 + p * 16);
      for (let i = 0; i < claps; i++) {
        const at = now + 0.12 + Math.random() * dur * 0.75;
        const c = noise(0.035);
        const cf = ctx.createBiquadFilter();
        cf.type = 'highpass'; cf.frequency.value = 1600;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.09 * p + 0.02, at);
        cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
        c.connect(cf); cf.connect(cg); cg.connect(master);
        c.start(at);
      }
      if (p > 0.7) {
        const whistles = p > 0.9 ? 2 : 1;
        for (let i = 0; i < whistles; i++) {
          setTimeout(() => ctx && blip(2300 + Math.random() * 400, 0.35, 'sine', 0.06, 1900), 250 + i * 420);
        }
      }
    } else if (kind === 'point') {
      blip(520, 0.12, 'triangle', 0.2);
      setTimeout(() => ctx && blip(780, 0.16, 'triangle', 0.18), 90);
    } else if (kind === 'win') {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => ctx && blip(f, 0.22, 'triangle', 0.2), i * 110));
    }
  }

  function setMuted(v) { muted = v; try { if (master) master.gain.value = v ? 0 : 0.7; } catch (e) { /* ignore */ } }
  function isMuted() { return muted; }

  return { init, play, call, hush, setMuted, isMuted, resume, unlock, state, hasApplause, hasCall,
           music: playMusic, stopMusic, musicPlaying, suspend };
})();
