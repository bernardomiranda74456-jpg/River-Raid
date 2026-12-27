'use strict';
// Pseudo-3D renderer: a pinhole camera sitting behind the baseline, drawing the
// court, net, players and ball straight onto a 2D canvas.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();

PB.Renderer = (function () {
  const T = (k, v) => (PB.I18n ? PB.I18n.t(k, v) : k);
  const C = PB.Court;

  const COL = {
    skyTop: '#3f86c9', skyMid: '#8fbfe6', skyGlow: '#e08a58',
    surround: '#2a579d', court: '#2f63ad', kitchen: '#c0554e', kitchen2: '#a13a25',
    line: '#f0f6fa', net: '#0d1420', tape: '#f4f8fb',
    ball: '#d9ff3d', shadow: 'rgba(0,0,0,0.30)',
    team: [
      { shirt: '#ffd24a', shirt2: '#e8ac1f', trim: '#ffeaa0', shorts: '#1b2634', shorts2: '#111a25' },
      { shirt: '#ff5f6d', shirt2: '#d63b53', trim: '#ffc2c7', shorts: '#221a33', shorts2: '#171126' },
    ],
    skin: ['#e2b083', '#c68a5c', '#9c6640', '#6f462b'],
    skinDark: ['#c9955f', '#a86f45', '#7d4e2f', '#573520'],
    hair: ['#1d150f', '#3b2416', '#7a4a22', '#c9a24a', '#2b2b31', '#8d8d96'],
    shoe: '#f2f5f8',
    paddleFace: ['#2b4a6b', '#6b2b3a', '#1f5a4a', '#4a3a6b'],
  };

  const BACK_ROOM = 4.5;   // how far behind the baseline a player may run
  // The far end, as at a tournament court: a tall blue wall close behind the
  // baseline, a raked stand rising from the top of it, and a flat white
  // canopy over the stand on thin poles. All of it is real geometry, so both
  // cameras see the same venue. Every seat holds one of the atlas spectators,
  // drawn seated, SEATED_H from the shoes to the top of the head; the row in
  // front hides the legs of the row behind, as it does in a real stand.
  const WALL_Z = C.HALF_L + 6.2, WALL_H = 7.6;
  const STAND_HALF = 54;                       // half the stand's width, ft
  const ROWS = 5, RAKE_Y = 2.0, RAKE_Z = 2.6;
  const ROW0_Y = WALL_H - 0.5, ROW0_Z = WALL_Z + 2.2;
  const SEAT_W = 2.05;                         // ft between seats along a row
  const SEATED_H = 4.3;
  const AISLES = [-18, 18];                    // stairs up through the rows
  const ROOF_Y = ROW0_Y + (ROWS - 1) * RAKE_Y + 7.0;
  const ROOF_Z0 = WALL_Z + 0.4, ROOF_Z1 = ROW0_Z + ROWS * RAKE_Z + 1.5;
  const BAY = 18;                              // ft between the canopy's poles
  // The sun. Shadows fall away from it: to the right on screen and toward the
  // camera, by this much ground per foot of height of whatever casts them.
  const SUN_DX = 0.42, SUN_DZ = 0.50;
  // One colour per shot family, the same four the tutorial teaches. The flight
  // wears the colour so a drive, a volley, a lob and a dink are told apart in
  // the air rather than after they land. A serve belongs to no family.
  const SHOT_COL = {
    drive: '#d9ff3d', ret: '#d9ff3d', smash: '#d9ff3d',   // rápido e longo
    punch: '#9fe4ff',                                     // rápido e curto
    lob:   '#ffd166',                                     // lento e longo
    dink:  '#ff9db1', drop: '#ff9db1',                    // lento e curto
    serve: '#e8f2fb',                                     // fora das quatro famílias
  };
  function shotColor(b) {
    return (b && SHOT_COL[b.style]) || '#e8f2fb';
  }

  // The ball is drawn a quarter over life size, and never under two pixels. A
  // regulation ball is barely five pixels across at the far baseline on a phone,
  // and a ball you cannot see is worse than one slightly too big.
  function ballRadius(s) {
    return Math.max(3.5, s * C.BALL_R * 2.4);
  }
  const UI = (a, b, c) => `rgb(${Math.round(a*255)},${Math.round(b*255)},${Math.round(c*255)})`;

  // Scale and height of the broadcast scoreboard panel. The camera needs both so
  // it never frames a player underneath the panel, so they live outside the
  // renderer and the drawing code reads the same numbers.
  function hudScale(rect) {
    return Math.max(0.55, Math.min(1.05, Math.min(rect.w / 900, rect.h / 520)));
  }
  function hudBand(rect) {
    const k = hudScale(rect);
    return Math.min(0.24, (10 * k + 20 * k + 30 * k * 2 + 15 * k + 6) / rect.h);
  }

  const BASE_AT = 0.90, SKY_AT = 0.055;   // where a wide frame puts the near baseline and the canopy's edge
  const RIG = {
    wide: { y: 12.5, z: -56, aimY: 2.0, aimZ: 6 },
    tall: { y: 40, z: -50, aimY: 2.0, aimZ: 6 },
  };
  function Cam(vp, side, focusX) {
    // Two rigs. A wide frame gets the angle of a camera on a short tower
    // behind the baseline: twelve feet up, so the court lies flat and wide,
    // the near pair stands large in front of it, the far pair plays against
    // the wall, and the stand and its canopy close the picture. A narrow frame
    // cannot afford that (the court would be a thin strip across a tall
    // screen), so it keeps a higher camera, as low as it can go with the court
    // still filling the width and the far half still readable.
    const wide = vp.w >= vp.h * 1.3;
    const rig = wide ? RIG.wide : RIG.tall;
    const camY = rig.y, camZ = rig.z;
    const aimY = rig.aimY, aimZ = rig.aimZ;
    const pitch = Math.atan2(camY - aimY, aimZ - camZ);
    const sin = Math.sin(pitch), cos = Math.cos(pitch);
    const czOf = z => camY * sin + (z - camZ) * cos;
    const vOf = z => -((-camY) * cos + (z - camZ) * sin) / czOf(z);

    const BACK = C.HALF_L + BACK_ROOM;
    // Width is fitted on the ground at the near run-back, sideline plus the room
    // a player may chase into. That is where a wide ball gets played, and it has
    // to be on screen whichever side the player is standing on.
    // A narrow frame is width-bound already; fitting the side room there shrinks
    // the court to a stamp, so portrait keeps fitting the court itself.
    const czGround = z => camY * sin + (z - camZ) * cos;
    // Portrait is the phone held upright, which is where most play happens: a
    // higher camera so the court fills the height instead of the stands, three
    // feet of room past each sideline, fitted a step behind the baseline.
    const halfNear = wide
      ? (C.HALF_W + C.SIDE_ROOM) / czGround(-BACK)
      : (C.HALF_W + 3) / czGround(-C.HALF_L - 2);
    // Vertical extent measured between what actually has to be on screen: the
    // feet of the deepest near player and the HEAD of the deepest far one.
    const czAt = (y, z) => (y - camY) * -sin + (z - camZ) * cos;
    const vAt = (y, z) => -((y - camY) * cos + (z - camZ) * sin) / czAt(y, z);
    const topV = vAt(6.4, BACK);
    const botV = vAt(0, -BACK);
    // Room the scoreboard needs at the top of this viewport; nothing that must
    // stay legible is framed under it.
    const top = hudBand(vp) + 0.005;
    // A wide frame also has to hold the far end whole: the canopy's front edge
    // under a strip of sky at the top, the near baseline low in the frame.
    const roofV = vAt(ROOF_Y + 0.6, ROOF_Z0);
    let focal = Math.min(
      (wide ? 0.96 : 0.98) * vp.w / (2 * halfNear),
      (0.995 - top) * vp.h / (botV - topV),
      wide ? (BASE_AT - SKY_AT) * vp.h / (vOf(-C.HALF_L) - roofV) : Infinity
    );

    this.side = side; this.sin = sin; this.cos = cos; this.focal = focal;
    this.y = camY; this.z = camZ;
    // A whisper of follow, no more: the sides beyond the court must stay in view
    // wherever the player stands.
    this.x = (side === 1 ? -1 : 1) * focusX * 0.06;
    this.cx = vp.x + vp.w / 2;
    // Preferred framing: the near baseline low in a wide frame, the run-back at
    // the bottom for a narrow one — then slid until nobody is cut off at either
    // edge. Sitting the baseline low keeps the raised camera from leaving a band
    // of empty floor under the near pair.
    let cy = wide
      ? vp.y + vp.h * BASE_AT - focal * vOf(-C.HALF_L)
      : vp.y + vp.h * 0.99 - focal * vOf(-BACK);
    cy = Math.max(cy, vp.y + vp.h * top - focal * topV);
    cy = Math.min(cy, vp.y + vp.h * 0.995 - focal * botV);
    this.cy = cy;
    this.horizonY = cy - focal * (sin / cos);
    this.vp = vp;
    this.wide = wide;
  }

  // Inverse of proj at a fixed depth: which world height lands on this screen
  // row? Lets the stadium fit whatever band the camera leaves above the court.
  Cam.prototype.yAtScreen = function (z, screenY) {
    if (this.side === 1) z = -z;
    const dz = z - this.z;
    const v = (this.cy - screenY) / this.focal;
    const den = -v * this.sin - this.cos;
    if (Math.abs(den) < 1e-6) return this.y;
    return this.y + (dz * (this.sin - v * this.cos)) / den;
  };

  Cam.prototype.proj = function (x, y, z) {
    if (this.side === 1) { x = -x; z = -z; }
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    const cz = -dy * this.sin + dz * this.cos;
    const cy = dy * this.cos + dz * this.sin;
    const s = this.focal / Math.max(0.8, cz);
    return { x: this.cx + dx * s, y: this.cy - cy * s, s, cz };
  };

  // Anything that stands on the court is drawn upright, facing the camera: the
  // figures already were (their height is feet-to-head times the scale at the
  // feet), and the net and the ball follow the same rule here. Projecting a
  // height through the pitched camera instead squashes it — in portrait the
  // camera looks down at 43°, and a net drawn that way read knee-high beside
  // players drawn at full height.
  Cam.prototype.up = function (x, h, z) {
    const g = this.proj(x, 0, z);
    return { x: g.x, y: g.y - h * g.s, s: g.s, cz: g.cz };
  };


  // ── character rig ────────────────────────────────────────────────────────
  // Bodies are drawn from profiled outlines, not primitives: every bone carries
  // a width profile (a thigh swells at the quad and tapers to the knee, a calf
  // bulges high, a forearm narrows to the wrist) and is filled with a gradient
  // laid across the limb, which is what gives a drawn figure its roundness.
  // half-widths in feet along each bone, start joint to end joint
  const PROFILE_MII = {
    arm:   [[0, 0.165], [0.5, 0.15], [1, 0.125]],
    leg:   [[0, 0.23], [0.45, 0.21], [1, 0.165]],
    sock:  [[0, 0.20], [1, 0.185]],
    neck:  [[0, 0.17], [1, 0.15]],
  };

  // Wii Sports proportions: about three and a half heads tall, thin limbs,
  // no neck, and all the character in the face.
  const BODY_MII = {
    ankle: 0.30, knee: 1.32, hip: 2.42, waist: 2.90, shoulder: 3.94,
    head: 5.02, headR: 0.56,
    shoulderHalf: 0.70, hipHalf: 0.50,
    upperArm: 0.78, foreArm: 0.72,
    thigh: 1.06, shin: 1.02,
  };

  const BODY = BODY_MII;
  const OUTLINE_COL = '#131d29';
  const LIGHT = { x: -0.55, y: -0.83 };     // key light, upper left

  // ── colour helpers ───────────────────────────────────────────────────────
  // The same lightening and darkening, but back to hex, for colours that are
  // tinted again later (a kit's shirt2 goes through tint on the shoes).
  function tintHex(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    return '#' + [r, g, b].map(v => (v | 0).toString(16).padStart(2, '0')).join('');
  }

  const tintCache = new Map();
  function tint(hex, amt) {
    const key = hex + '|' + amt;
    let v = tintCache.get(key);
    if (v) return v;
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt >= 0) {
      r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt;
    } else {
      r *= 1 + amt; g *= 1 + amt; b *= 1 + amt;
    }
    v = `rgb(${r | 0},${g | 0},${b | 0})`;
    tintCache.set(key, v);
    return v;
  }

  function ik(ax, ay, bx, by, l1, l2, bend) {
    let dx = bx - ax, dy = by - ay;
    let d = Math.hypot(dx, dy);
    if (d < 1e-4) { d = 1e-4; dx = 1e-4; }
    const dd = Math.min(d, l1 + l2 - 0.002);
    const a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
    let h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    h *= Math.max(0.18, Math.min(1, (dd - 0.45) / 0.9));
    const ux = dx / d, uy = dy / d;
    return { x: ax + ux * a - uy * h * bend, y: ay + uy * a + ux * h * bend };
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }
  function mix(p1, p2, t) { return { x: lerp(p1.x, p2.x, t), y: lerp(p1.y, p2.y, t) }; }
  function reachable(sh, target, len) {
    const dx = target.x - sh.x, dy = target.y - sh.y;
    const d = Math.hypot(dx, dy);
    if (d <= len || d < 1e-4) return target;
    const k = len / d;
    return { x: sh.x + dx * k, y: sh.y + dy * k };
  }

  const BLINK_DUR = 0.14;          // s the lids take to close and open again
  const BLINK_GAP = [2.4, 5.5];     // s between blinks, drawn at random each time

  const Char = {
    // A player dressed by the match (p.look: skin, hair, style by name) wears
    // that; anyone else draws from the old rota by id.
    look(p) {
      if (!p._look) {
        const i = p.id;
        const L = PB.Looks;
        // the match hands every player a full look; anything else is read as a menu pick
        const l = p.look && L ? (L.SKIN[p.look.skin] && L.HAIR[p.look.hair] ? p.look : L.normalize(p.look)) : null;
        p._look = {
          skin: l ? L.SKIN[l.skin] : COL.skin[i % COL.skin.length],
          hair: l ? L.HAIR[l.hair] : COL.hair[(i * 2 + 1) % COL.hair.length],
          long: l ? l.style === 'rabo' : i % 4 === 1,
          skirt: l ? l.garment === 'saia' : i % 4 === 1,
          shirt: l && l.shirt ? L.SHIRT[l.shirt] : null,
          bottom: l && l.bottom ? L.BOTTOM[l.bottom] : null,
          paddle: COL.paddleFace[i % COL.paddleFace.length],
        };
      }
      return p._look;
    },

    // What the player wears: the team's kit, unless the look names a shirt or
    // a skirt/shorts colour, which only the human's does.
    kit(p, look) {
      const team = COL.team[p.team];
      const shirt = look.shirt && look.shirt !== team.shirt ? look.shirt : null;
      const shorts = look.bottom && look.bottom !== team.shorts ? look.bottom : null;
      if (!shirt && !shorts) return team;
      if (!look._kit) {
        look._kit = {
          shirt: shirt || team.shirt,
          shirt2: shirt ? tintHex(shirt, -0.22) : team.shirt2,
          trim: shirt ? tintHex(shirt, 0.5) : team.trim,
          shorts: shorts || team.shorts,
          shorts2: shorts ? tintHex(shorts, -0.25) : team.shorts2,
        };
      }
      return look._kit;
    },

    // ── the drawn limb ─────────────────────────────────────────────────────
    // Walks the width profile up one side and back down the other, smoothing
    // through the points, then rounds both ends. One gradient across the bone
    // does the modelling.
    bone(ctx, P, ax, ay, bx, by, profile, color, opts) {
      const o = opts || {};
      const x1 = P.X(ax), y1 = P.Y(ay), x2 = P.X(bx), y2 = P.Y(by);
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      const k = P.s;
      const pt = (t, w) => [x1 + ux * len * t + nx * w * k, y1 + uy * len * t + ny * w * k];

      const path = new Path2D();
      const side = (sign, reverse) => {
        const list = reverse ? profile.slice().reverse() : profile;
        for (let i = 0; i < list.length; i++) {
          const [t, w] = list[i];
          const [px, py] = pt(t, w * sign);
          if (i === 0 && sign > 0 && !reverse) path.moveTo(px, py);
          else if (i === 0) { /* continues from the cap */ }
          else {
            const [pt0, pw0] = list[i - 1];
            const [mx, my] = pt((t + pt0) / 2, ((w + pw0) / 2) * sign);
            path.quadraticCurveTo(mx, my, px, py);
          }
        }
      };
      const endW = profile[profile.length - 1][1] * k;
      const startW = profile[0][1] * k;
      // Caps are drawn as curves that continue the outline. Arcs here reversed
      // the winding and punched holes through the limb at every joint.
      const cap = (cx, cy, w, dir) => {
        const r1x = cx + nx * w, r1y = cy + ny * w;
        const l1x = cx - nx * w, l1y = cy - ny * w;
        path.bezierCurveTo(r1x + ux * w * 1.34 * dir, r1y + uy * w * 1.34 * dir,
                           l1x + ux * w * 1.34 * dir, l1y + uy * w * 1.34 * dir,
                           l1x, l1y);
      };
      side(1, false);
      cap(x2, y2, endW, 1);
      side(-1, true);
      cap(x1, y1, startW, -1);
      path.closePath();

      ctx.fillStyle = this.crossGradient(ctx, x1, y1, x2, y2, nx, ny, startW, color);
      ctx.fill(path);
      return path;
    },

    // light on one edge, the body colour across the middle, shadow on the other
    crossGradient(ctx, x1, y1, x2, y2, nx, ny, w, color) {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const sign = (nx * LIGHT.x + ny * LIGHT.y) >= 0 ? 1 : -1;
      const r = Math.max(2, w * 1.6);
      const g = ctx.createLinearGradient(mx + nx * r * sign, my + ny * r * sign,
                                         mx - nx * r * sign, my - ny * r * sign);
      g.addColorStop(0, tint(color, 0.20));
      g.addColorStop(0.42, color);
      g.addColorStop(1, tint(color, -0.32));
      return g;
    },

    // People blink about every three to five seconds, for a bit over a tenth
    // of a second, and never in step with each other. Each player keeps their
    // own clock on the figure itself, so a blink that began survives the frame.
    blink(p) {
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      let b = p._blink;
      if (!b) b = p._blink = { at: now + 1 + Math.random() * 3 };
      if (now >= b.at + BLINK_DUR) b.at = now + BLINK_GAP[0] + Math.random() * (BLINK_GAP[1] - BLINK_GAP[0]);
      if (now < b.at) return 0;
      // closed fastest at the middle of the blink, open at both ends
      const t = (now - b.at) / BLINK_DUR;
      return Math.sin(t * Math.PI);
    },

    draw(ctx, cam, p, base, s, isMe) {
      const look = this.look(p);
      const kit = this.kit(p, look);
      const blink = this.blink(p);
      const skin = look.skin;
      const facing = cam.side === p.team ? 1 : -1;
      const hand = facing;
      const P = { s, X: v => base.x + v * s, Y: v => base.y - v * s };

      const crouch = p.crouch || 0;
      const stride = p.speedN || 0;
      const ph = p.runPhase || 0;
      const mir = cam.side === 1 ? -1 : 1;
      const lean = (p.lean || 0) * mir;
      const yaw = (p.yaw || 0) * mir;
      const bob = Math.abs(Math.sin(ph)) * 0.10 * stride;
      const hipY = BODY.hip - crouch * 0.85 - bob + (p.hop || 0);
      const shY = hipY + (BODY.shoulder - BODY.hip) - crouch * 0.12;

      const swinging = p.swingT > 0;
      const prog = swinging ? 1 - p.swingT / (p.swingDur || 0.42) : 0;
      const coilAmt = swinging ? (prog < 0.32 ? 1 - prog / 0.32 : 0) : (p.prep || 0);
      const kind = p.swingKind || 'ground';
      const fore = p.swingFore !== false;
      const coil = coilAmt * (fore ? 0.55 : -0.42) * hand;

      // Serving, the body turns side-on to the net, non-paddle shoulder leading,
      // the way a server actually stands. Squares up again once the ball is hit.
      const serveTurn = (p.serveStance && !(p.swingT > 0)) ? hand * 1.3 : 0;
      const turn = yaw + coil + serveTurn;
      const shHalf = BODY.shoulderHalf * (0.70 + 0.30 * Math.cos(turn * 1.25));
      const shOff = Math.sin(turn) * 0.36 + lean * 0.55;
      const hipTurn = yaw * 0.55 + coil * 0.25;
      const hipHalf = BODY.hipHalf * (0.76 + 0.24 * Math.cos(hipTurn * 1.25));
      const hipOff = Math.sin(hipTurn) * 0.22 + lean * 0.3;
      const shL = { x: -shHalf + shOff, y: shY };
      const shR = { x: shHalf + shOff, y: shY };
      const hipL = { x: -hipHalf + hipOff, y: hipY };
      const hipR = { x: hipHalf + hipOff, y: hipY };

      const resid = (p.runAngle || 0) - (p.yaw || 0);
      const strideLat = Math.sin(resid) * stride * mir;
      const strideDep = Math.cos(resid) * stride;
      // Athletic base: feet wider than the hips, wider still as the knees bend.
      const stanceHalf = BODY.hipHalf + 0.26 + crouch * 0.34;
      const legs = [];
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        const phase = ph + (i === 0 ? Math.PI : 0);
        const sw = Math.sin(phase);
        const hipJ = side < 0 ? hipL : hipR;
        // Serving: a staggered stance, non-paddle foot forward, feet planted.
        const serving = !!p.serveStance && !swinging;
        const ahead = serving ? (side === -hand ? 0.55 : -0.35) : sw * strideDep;
        const lift = serving ? 0 : Math.max(0, sw) * stride * 0.55;
        // side-on, the feet line up along the depth axis instead of across it
        const footX = serving ? side * 0.34 + ahead * 0.18
                              : side * stanceHalf + sw * strideLat * 1.15 + lean * 0.8 + ahead * 0.18;
        const footY = serving ? BODY.ankle + ahead * 0.45
                              : BODY.ankle + lift * 0.42 + Math.max(0, ahead) * 0.30;
        const knee = ik(hipJ.x, hipJ.y, footX, footY, BODY.thigh, BODY.shin, side * 0.42);
        legs.push({ side, hip: hipJ, knee, foot: { x: footX, y: footY }, depth: ahead });
      }

      const hitDX = p.swingHit ? p.swingHit.dx * mir : 0;
      const hitY = p.swingHit ? p.swingHit.dy : shY - 0.4;
      const swA = Math.sin(ph + Math.PI) * stride;
      // Ready position, the way the sport is actually played: paddle up in front
      // of the chest near the midline, tip toward the sky, both hands together,
      // elbows bent down and out. Never hanging at the side.
      const ready = {
        x: hand * (0.48 + 0.10 * Math.cos(turn)) + Math.sin(turn) * 0.30 - swA * 0.10,
        y: shY - 0.18 + swA * 0.10,
      };
      const readyElbow = {
        x: hand * (1.02 + 0.10 * Math.cos(turn)) + Math.sin(turn) * 0.20,
        y: shY - 0.60 + swA * 0.06,
      };
      let load, contact, follow;
      if (kind === 'over') {
        load = { x: hand * 0.95, y: shY - 1.45 };
        contact = { x: Math.max(-1.3, Math.min(1.3, hitDX)), y: Math.max(hitY, shY + 1.25) };
        follow = { x: -hand * 0.85, y: shY - 1.05 };
      } else if (kind === 'soft') {
        load = { x: hand * (fore ? 0.95 : -0.55), y: shY - 1.42 };
        contact = { x: Math.max(-1.8, Math.min(1.8, hitDX)), y: Math.max(0.85, Math.min(2.9, hitY)) };
        follow = { x: hand * 0.34, y: shY - 0.52 };
      } else if (fore) {
        load = { x: hand * 1.42, y: shY - 1.12 };
        contact = { x: Math.max(-2.2, Math.min(2.2, hitDX)), y: Math.max(0.95, Math.min(5.2, hitY)) };
        follow = { x: -hand * 0.88, y: shY + 0.34 };
      } else {
        load = { x: -hand * 0.78, y: shY - 0.98 };
        contact = { x: Math.max(-2.2, Math.min(2.2, hitDX)), y: Math.max(0.95, Math.min(5.2, hitY)) };
        follow = { x: hand * 1.52, y: shY + 0.42 };
      }
      let handP = swinging
        ? (prog < 0.32 ? mix(load, contact, ease(prog / 0.32))
                       : mix(contact, follow, ease((prog - 0.32) / 0.68)))
        : mix(ready, load, ease(p.prep || 0));

      const shPad = hand > 0 ? shR : shL;
      const shFree = hand > 0 ? shL : shR;
      const armLen = (BODY.upperArm + BODY.foreArm) * 0.97;
      handP = reachable(shPad, handP, armLen);
      // How much of the pose is the waiting stance rather than a loaded swing.
      const readyAmt = swinging ? 0 : 1 - ease(p.prep || 0);
      const freeSwing = {
        x: -hand * (0.86 + Math.abs(swA) * 0.26) + Math.sin(turn) * 0.42 - swA * 0.26,
        y: shY - 1.06 + swA * 0.34 + coilAmt * 0.42,
      };
      // The free hand supports the paddle throat rather than dangling.
      const freeReady = {
        x: -hand * 0.14 + Math.sin(turn) * 0.26 - swA * 0.10,
        y: shY - 0.36 + swA * 0.08,
      };
      const freeReadyElbow = {
        x: -hand * (0.80 + 0.10 * Math.cos(turn)) + Math.sin(turn) * 0.16,
        y: shY - 0.58,
      };
      const freeHand = mix(freeSwing, freeReady, readyAmt);
      let freeHandR = reachable(shFree, freeHand, armLen);
      let freeElbow = mix(
        ik(shFree.x, shFree.y, freeHandR.x, freeHandR.y, BODY.upperArm, BODY.foreArm, hand * 0.75),
        freeReadyElbow, readyAmt);
      let elbow = mix(
        ik(shPad.x, shPad.y, handP.x, handP.y, BODY.upperArm, BODY.foreArm, -hand * 0.8),
        readyElbow, readyAmt);

      // The serve posture: paddle drawn back and low beside the hip, tip toward
      // the ground, and the free hand out in front holding the ball at the
      // waist. The hand goes exactly where the match keeps the ball, so the
      // ball sits in it rather than near it.
      const serveAmt = p.serveStance && !swinging ? 1 : 0;
      if (serveAmt) {
        handP = reachable(shPad, { x: hand * 0.55, y: hipY - 0.55 }, armLen);
        elbow = ik(shPad.x, shPad.y, handP.x, handP.y, BODY.upperArm, BODY.foreArm, -hand * 0.55);
        let hold = { x: -hand * 0.55, y: shY - 1.15 };
        if (p.serveHold) {
          const q = cam.up(p.serveHold.x, p.serveHold.y, p.serveHold.z);
          hold = { x: (q.x - base.x) / s, y: (base.y - q.y) / s };
        }
        freeHandR = reachable(shFree, hold, armLen);
        freeElbow = ik(shFree.x, shFree.y, freeHandR.x, freeHandR.y, BODY.upperArm, BODY.foreArm, hand * 0.5);
      }

      // Seen from behind, everything the player holds in front of their chest is
      // behind their back — arms and paddle go under the torso, and only what
      // sticks out past the silhouette shows. Facing the camera, they go on top.
      const drawPaddle = () =>
        this.paddle(ctx, P, elbow, handP, look, hand, swinging, prog, serveAmt ? 0 : readyAmt, serveAmt);

      this.shadow(ctx, P, base, s, stanceHalf, isMe, p);
      this.mii(ctx, P, {
        legs, shL, shR, hipL, hipR, shY, hipY, shPad, shFree,
        elbow, handP, freeElbow, freeHandR, swA,
      }, kit, skin, look, facing, turn, drawPaddle, blink);
    },

    // ── Wii-style figure ───────────────────────────────────────────────────
    mii(ctx, P, parts, kit, skin, look, facing, turn, drawPaddle, blink) {
      const { legs, shL, shR, hipL, hipR, shY, hipY, shPad, shFree,
              elbow, handP, freeElbow, freeHandR, swA } = parts;
      const X = P.X, Y = P.Y;
      const soft = (c, a) => tint(c, a);

      // legs, then a small pair of shorts, then the rounded body
      for (const L of [legs[0], legs[1]].sort((a, b) => a.depth - b.depth)) {
        const dim = L === legs[0] && legs[0].depth < legs[1].depth ? -0.10 : 0;
        this.bone(ctx, P, L.hip.x, L.hip.y, L.knee.x, L.knee.y, PROFILE_MII.leg, soft(skin, dim));
        this.bone(ctx, P, L.knee.x, L.knee.y, L.foot.x, L.foot.y + 0.14, PROFILE_MII.leg, soft(skin, dim));
        // a white sock from the shoe a third of the way up the shin
        this.bone(ctx, P, L.foot.x, L.foot.y + 0.14,
                  L.foot.x + (L.knee.x - L.foot.x) * 0.32, L.foot.y + 0.14 + (L.knee.y - L.foot.y - 0.14) * 0.32,
                  PROFILE_MII.sock, soft('#f3f6f9', dim));
        // shoe: a rounded block, no laces at this scale
        ctx.beginPath();
        ctx.ellipse(X(L.foot.x + L.side * 0.06), Y(L.foot.y + 0.10),
                    P.s * 0.30, P.s * 0.21, 0, 0, Math.PI * 2);
        ctx.fillStyle = soft('#f4f7fa', dim);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(X(L.foot.x + L.side * 0.06), Y(L.foot.y + 0.03),
                    P.s * 0.30, P.s * 0.09, 0, 0, Math.PI * 2);
        ctx.fillStyle = soft(kit.shirt2, dim - 0.1);
        ctx.fill();
      }

      // The lower garment, over the top of the thighs and under the shirt: a
      // skirt or shorts, as the look says, in the kit's shorts colour.
      // Both hang from a waistband a little above the hip joint; the shorts
      // stop mid-thigh with a notch between the legs, the skirt flares to a
      // hem that swings a touch below its corners, with two pleat lines.
      {
        const hx = (hipL.x + hipR.x) / 2, hipHalf = (hipR.x - hipL.x) / 2;
        const waistY = hipY + 0.28, waistHalf = hipHalf + 0.14;
        const g = new Path2D();
        if (look.skirt) {
          const hemY = hipY - 0.62, hemHalf = hipHalf + 0.56;
          g.moveTo(X(hx - waistHalf), Y(waistY));
          g.lineTo(X(hx + waistHalf), Y(waistY));
          g.quadraticCurveTo(X(hx + hemHalf * 0.72), Y(hemY + 0.52), X(hx + hemHalf), Y(hemY + 0.04));
          g.quadraticCurveTo(X(hx), Y(hemY - 0.16), X(hx - hemHalf), Y(hemY + 0.04));
          g.quadraticCurveTo(X(hx - hemHalf * 0.72), Y(hemY + 0.52), X(hx - waistHalf), Y(waistY));
        } else {
          const hemY = hipY - 0.55, hemHalf = hipHalf + 0.26;
          g.moveTo(X(hx - waistHalf), Y(waistY));
          g.lineTo(X(hx + waistHalf), Y(waistY));
          g.lineTo(X(hx + hemHalf), Y(hemY + 0.12));
          g.quadraticCurveTo(X(hx + hemHalf), Y(hemY), X(hx + hemHalf - 0.12), Y(hemY));
          g.lineTo(X(hx + 0.07), Y(hemY));
          g.lineTo(X(hx), Y(hemY + 0.20));
          g.lineTo(X(hx - 0.07), Y(hemY));
          g.lineTo(X(hx - hemHalf + 0.12), Y(hemY));
          g.quadraticCurveTo(X(hx - hemHalf), Y(hemY), X(hx - hemHalf), Y(hemY + 0.12));
        }
        g.closePath();
        const sg = ctx.createLinearGradient(X(hx - waistHalf - 0.3), 0, X(hx + waistHalf + 0.3), 0);
        sg.addColorStop(0, tint(kit.shorts, 0.18));
        sg.addColorStop(0.5, kit.shorts);
        sg.addColorStop(1, tint(kit.shorts, -0.22));
        ctx.fillStyle = sg;
        ctx.fill(g);
        if (look.skirt) {
          ctx.strokeStyle = tint(kit.shorts, -0.30);
          ctx.lineWidth = Math.max(1, P.s * 0.035);
          ctx.beginPath();
          for (const f of [-0.45, 0.45]) {
            ctx.moveTo(X(hx + f * waistHalf), Y(waistY - 0.06));
            ctx.lineTo(X(hx + f * (hipHalf + 0.56) * 0.9), Y(hipY - 0.56));
          }
          ctx.stroke();
        }
      }

      // arms: thin tubes with mitten hands. Rounded caps at the shoulder and the
      // elbow hide the seam where two bones meet at a sharp angle — and in the
      // ready pose the elbows are bent hard, so the seam would show.
      const joint = (x, y, r, c) => {
        ctx.beginPath();
        ctx.ellipse(X(x), Y(y), P.s * r, P.s * r, 0, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
      };
      const arms = () => {
        const armPair = [[shFree, freeElbow, freeHandR, swA <= 0], [shPad, elbow, handP, false]];
        for (const [sh, el, hd, far] of armPair) {
          const dim = far ? -0.10 : 0;
          this.bone(ctx, P, sh.x, sh.y - 0.05, el.x, el.y, PROFILE_MII.arm, soft(skin, dim));
          joint(el.x, el.y, 0.145, soft(skin, dim));
          this.bone(ctx, P, el.x, el.y, hd.x, hd.y, PROFILE_MII.arm, soft(skin, dim));
          joint(sh.x, sh.y - 0.05, 0.145, soft(skin, dim));
          joint(hd.x, hd.y, 0.165, soft(skin, dim + 0.04));
        }
      };
      // From behind, the arms and the paddle are on the far side of the chest.
      const fromBehind = facing > 0;
      if (fromBehind) { arms(); drawPaddle(); }

      // the shirt ends just under the waistband, so the garment shows below it
      const bodyTop = shY + 0.10, bodyBot = hipY + 0.10;
      const halfTop = BODY.shoulderHalf, halfBot = BODY.hipHalf + 0.20;
      const body = new Path2D();
      body.moveTo(X(-halfTop + (shL.x + shR.x) / 2), Y(bodyTop));
      body.bezierCurveTo(X(-halfTop - 0.20 + (shL.x + shR.x) / 2), Y(bodyTop - 0.5),
                         X(-halfBot - 0.10 + (hipL.x + hipR.x) / 2), Y(bodyBot + 0.5),
                         X(-halfBot + (hipL.x + hipR.x) / 2), Y(bodyBot));
      body.quadraticCurveTo(X((hipL.x + hipR.x) / 2), Y(bodyBot - 0.24),
                            X(halfBot + (hipL.x + hipR.x) / 2), Y(bodyBot));
      body.bezierCurveTo(X(halfBot + 0.10 + (hipL.x + hipR.x) / 2), Y(bodyBot + 0.5),
                         X(halfTop + 0.20 + (shL.x + shR.x) / 2), Y(bodyTop - 0.5),
                         X(halfTop + (shL.x + shR.x) / 2), Y(bodyTop));
      body.quadraticCurveTo(X((shL.x + shR.x) / 2), Y(bodyTop + 0.22),
                            X(-halfTop + (shL.x + shR.x) / 2), Y(bodyTop));
      body.closePath();
      const bg = ctx.createLinearGradient(X(-halfTop - 0.4), 0, X(halfTop + 0.4), 0);
      bg.addColorStop(0, tint(kit.shirt, 0.20));
      bg.addColorStop(0.5, kit.shirt);
      bg.addColorStop(1, tint(kit.shirt, -0.24));
      ctx.fillStyle = bg;
      ctx.fill(body);
      // a fine dark rim, which is what separates a figure from the court
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = Math.max(1, P.s * 0.028);
      ctx.stroke(body);

      if (!fromBehind) arms();

      // sleeves: a cap over each shoulder, which is what makes the shirt a
      // shirt rather than a painted torso
      for (const [sh, side] of [[shL, -1], [shR, 1]]) {
        ctx.beginPath();
        ctx.ellipse(X(sh.x + side * 0.08), Y(sh.y - 0.16), P.s * 0.26, P.s * 0.31, side * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = side < 0 ? tint(kit.shirt, 0.10) : tint(kit.shirt, -0.18);
        ctx.fill();
      }

      // head: the whole character lives here
      const cx = (shL.x + shR.x) / 2 + Math.sin(turn) * 0.10;
      const R = BODY.headR;
      const cy = shY + (BODY.head - BODY.shoulder);
      // the neck, and the collar of the polo over it
      this.bone(ctx, P, (shL.x + shR.x) / 2, shY + 0.02, cx, cy - R * 0.8, PROFILE_MII.neck, tint(skin, -0.06));
      {
        const ncx = (shL.x + shR.x) / 2, ncy = shY + 0.10;
        ctx.strokeStyle = tint(kit.shirt, -0.34);
        ctx.lineWidth = Math.max(1, P.s * 0.055);
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (fromBehind) {
          ctx.moveTo(X(ncx - 0.24), Y(ncy + 0.06));
          ctx.quadraticCurveTo(X(ncx), Y(ncy - 0.06), X(ncx + 0.24), Y(ncy + 0.06));
        } else {
          ctx.moveTo(X(ncx - 0.24), Y(ncy + 0.10));
          ctx.lineTo(X(ncx), Y(ncy - 0.22));
          ctx.lineTo(X(ncx + 0.24), Y(ncy + 0.10));
        }
        ctx.stroke();
      }
      // Long hair is tied in a ponytail. Facing the camera the tail hangs
      // behind the head and shows beside the neck, on the free-hand side;
      // seen from behind it falls from the crown, over the cap, down the back.
      const tail = (x1, y1, x2, y2) =>
        this.bone(ctx, P, x1, y1, x2, y2, [[0, 0.20], [0.45, 0.27], [1, 0.10]], look.hair);
      const crownX = cx + Math.sin(turn) * 0.18;
      if (look.long && !fromBehind) {
        tail(cx - facing * R * 0.45, cy + R * 0.35, cx - facing * R * 1.0, cy - R * 1.75);
      }
      const hg = ctx.createRadialGradient(X(cx - R * 0.4), Y(cy + R * 0.4), P.s * R * 0.1,
                                          X(cx), Y(cy), P.s * R * 1.15);
      hg.addColorStop(0, tint(skin, 0.16));
      hg.addColorStop(0.72, skin);
      hg.addColorStop(1, tint(skin, -0.22));
      ctx.beginPath();
      ctx.ellipse(X(cx), Y(cy), P.s * R * 0.92, P.s * R, 0, 0, Math.PI * 2);
      ctx.fillStyle = hg;
      ctx.fill();
      // ears
      for (const es of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(X(cx + es * R * 0.90), Y(cy - R * 0.05), P.s * R * 0.13, P.s * R * 0.22, 0, 0, Math.PI * 2);
        ctx.fillStyle = tint(skin, -0.12);
        ctx.fill();
      }
      // hair
      const cap = new Path2D();
      cap.moveTo(X(cx - R * 0.95), Y(cy + R * 0.12));
      cap.quadraticCurveTo(X(cx - R * 1.0), Y(cy + R * 1.10), X(cx), Y(cy + R * 1.12));
      cap.quadraticCurveTo(X(cx + R * 1.0), Y(cy + R * 1.10), X(cx + R * 0.95), Y(cy + R * 0.12));
      if (facing < 0) {
        // seen from the front: a fringe across the brow
        cap.quadraticCurveTo(X(cx + R * 0.5), Y(cy + R * 0.30), X(cx + R * 0.05), Y(cy + R * 0.44));
        cap.quadraticCurveTo(X(cx - R * 0.5), Y(cy + R * 0.58), X(cx - R * 0.95), Y(cy + R * 0.12));
      } else {
        // seen from behind: hair covers the whole skull
        cap.quadraticCurveTo(X(cx), Y(cy - R * 0.55), X(cx - R * 0.95), Y(cy + R * 0.12));
      }
      cap.closePath();
      ctx.fillStyle = look.hair;
      ctx.fill(cap);
      // a sheen on the crown, from the key light
      ctx.beginPath();
      ctx.ellipse(X(cx - R * 0.28), Y(cy + R * 0.78), P.s * R * 0.34, P.s * R * 0.11, -0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fill();
      if (look.long && fromBehind) {
        tail(crownX, cy + R * 0.72, crownX + R * 0.14, cy - R * 2.0);
        // the tie, in the team's trim colour
        ctx.beginPath();
        ctx.ellipse(X(crownX), Y(cy + R * 0.66), P.s * R * 0.17, P.s * R * 0.11, 0, 0, Math.PI * 2);
        ctx.fillStyle = kit.trim;
        ctx.fill();
      }
      if (facing < 0) this.face(ctx, P, cx, cy, R, look, blink);
      if (!fromBehind) drawPaddle();
    },

    // Two eyes, two brows, one mouth — the Mii formula. `blink` is how far
    // the lids are down, 0 open to 1 shut: the eyes squash toward a line of
    // skin-dark lid, and the pupils go with them.
    face(ctx, P, cx, cy, R, look, blink) {
      const X = P.X, Y = P.Y;
      const eyeDX = R * 0.36, eyeY = cy + R * 0.10;
      const open = 1 - Math.max(0, Math.min(1, blink || 0));
      for (const s of [-1, 1]) {
        if (open < 0.18) {
          // shut: a short lid line where the eye was
          ctx.strokeStyle = '#4a3328';
          ctx.lineWidth = Math.max(1, P.s * R * 0.07);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(X(cx + s * eyeDX - R * 0.13), Y(eyeY));
          ctx.lineTo(X(cx + s * eyeDX + R * 0.13), Y(eyeY));
          ctx.stroke();
          continue;
        }
        ctx.beginPath();
        ctx.ellipse(X(cx + s * eyeDX), Y(eyeY), P.s * R * 0.13, P.s * R * 0.16 * open, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#fdfdfd';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(X(cx + s * eyeDX), Y(eyeY - R * 0.02 * open), P.s * R * 0.075, P.s * R * 0.10 * open, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#231a15';
        ctx.fill();
      }
      // the nose: a short hook of shadow between the eyes and the mouth
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = Math.max(1, P.s * R * 0.06);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X(cx + R * 0.02), Y(cy + R * 0.02));
      ctx.lineTo(X(cx + R * 0.09), Y(cy - R * 0.16));
      ctx.lineTo(X(cx - R * 0.03), Y(cy - R * 0.19));
      ctx.stroke();
      ctx.strokeStyle = tint(look.hair, -0.1);
      ctx.lineWidth = Math.max(1, P.s * R * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const s of [-1, 1]) {
        ctx.moveTo(X(cx + s * eyeDX - R * 0.17), Y(eyeY + R * 0.34));
        ctx.lineTo(X(cx + s * eyeDX + R * 0.17), Y(eyeY + R * 0.36));
      }
      ctx.stroke();
      ctx.strokeStyle = '#7d4436';
      ctx.lineWidth = Math.max(1, P.s * R * 0.075);
      ctx.beginPath();
      ctx.moveTo(X(cx - R * 0.17), Y(cy - R * 0.34));
      ctx.quadraticCurveTo(X(cx), Y(cy - R * 0.46), X(cx + R * 0.17), Y(cy - R * 0.34));
      ctx.stroke();
    },

    shadow(ctx, P, base, s, stanceHalf, isMe, p) {
      ctx.save();
      const g = ctx.createRadialGradient(base.x, base.y, s * 0.1, base.x, base.y, s * 1.5);
      g.addColorStop(0, 'rgba(0,0,0,0.36)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(base.x, base.y, s * (1.5 + stanceHalf), s * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (isMe || p.ctrl === 'human') {
        ctx.save();
        ctx.strokeStyle = isMe ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = Math.max(1.5, s * (isMe ? 0.06 : 0.045));
        ctx.beginPath();
        ctx.ellipse(base.x, base.y, s * 1.22, s * 0.41, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },

    // A pickleball paddle: rounded face, throat, grip with a butt cap.
    paddle(ctx, P, elbow, hand, look, side, swinging, prog, readyAmt, serveAmt) {
      const dx = hand.x - elbow.x, dy = hand.y - elbow.y;
      const len = Math.hypot(dx, dy) || 1;
      let ux = dx / len, uy = dy / len;
      // Serving: the paddle hangs back, face down, ready to swing up under the ball.
      if (serveAmt) {
        ux = lerp(ux, side * 0.40, serveAmt);
        uy = lerp(uy, -0.92, serveAmt);
        const n = Math.hypot(ux, uy) || 1;
        ux /= n; uy /= n;
      }
      // Waiting: the face points at the sky, barely tilted off vertical.
      if (readyAmt > 0.001) {
        ux = lerp(ux, side * 0.28, readyAmt);
        uy = lerp(uy, 0.99, readyAmt);
        const n = Math.hypot(ux, uy) || 1;
        ux /= n; uy /= n;
      }
      if (swinging && prog > 0.2 && prog < 0.55) {
        ux = lerp(ux, side * 0.35, 0.5);
        uy = lerp(uy, 0.9, 0.5);
        const n = Math.hypot(ux, uy) || 1;
        ux /= n; uy /= n;
      }
      const ang = Math.atan2(-(P.Y(hand.y + uy) - P.Y(hand.y)), P.X(hand.x + ux) - P.X(hand.x));
      ctx.save();
      ctx.translate(P.X(hand.x), P.Y(hand.y));
      ctx.rotate(-ang + Math.PI / 2);
      const u = P.s;
      const face = new Path2D();
      const w = 0.33 * u, h = 0.50 * u, top = -1.02 * u;
      face.moveTo(-w * 0.55, -0.30 * u);
      face.quadraticCurveTo(-w, top + h * 0.9, -w * 0.72, top + h * 0.25);
      face.quadraticCurveTo(-w * 0.5, top - 0.02 * u, 0, top);
      face.quadraticCurveTo(w * 0.5, top - 0.02 * u, w * 0.72, top + h * 0.25);
      face.quadraticCurveTo(w, top + h * 0.9, w * 0.55, -0.30 * u);
      face.quadraticCurveTo(0, -0.16 * u, -w * 0.55, -0.30 * u);
      face.closePath();
      const grip = new Path2D();
      grip.moveTo(-0.09 * u, -0.34 * u);
      grip.lineTo(0.09 * u, -0.34 * u);
      grip.lineTo(0.10 * u, 0.06 * u);
      grip.lineTo(-0.10 * u, 0.06 * u);
      grip.closePath();

      ctx.strokeStyle = OUTLINE_COL;
      ctx.lineWidth = Math.max(1, 0.012 * u * 2);
      ctx.stroke(grip);
      ctx.fillStyle = '#1b2530';
      ctx.fill(grip);
      ctx.stroke(face);
      const faceGrad = ctx.createLinearGradient(-w, 0, w, 0);
      faceGrad.addColorStop(0, tint(look.paddle, 0.22));
      faceGrad.addColorStop(1, tint(look.paddle, -0.24));
      ctx.fillStyle = faceGrad;
      ctx.fill(face);
      // edge guard
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(1, u * 0.035);
      ctx.stroke(face);
      ctx.restore();
    },
  };

  // ── sprite players ───────────────────────────────────────────────────────
  // An athlete with sprites (PB.SPRITES) is drawn from them instead of the rig:
  // every movement is a strip of frames cut from a short clip, anchored between
  // the feet. What the player is doing picks the strip and the frame:
  //   holding the ball to serve   the serve's first frame, then its swing
  //   a hit on its way or landing the stroke: its wind-up follows `prep`, the
  //                               forward swing reaches contact a third of the
  //                               way through the swing, the rest is the finish
  //   moving                      a run loop, sideways or along the court,
  //                               stepped by the same phase the rig ran on
  //   otherwise                   the waiting loop
  // Every strip starts and ends in the ready pose, so one can follow any other;
  // the change is also cross-faded over a few frames.
  const SPR_FT = 5.4;           // an athlete standing ready is this tall, in feet
  const SPR_BLEND = 0.09;       // s over which one movement dissolves into the next
  const SPR_IMG = {};
  function sprImg(id) {
    let el = SPR_IMG[id];
    if (el === undefined) el = SPR_IMG[id] = (typeof document !== 'undefined' && document.getElementById(id)) || null;
    return el && el.complete && el.naturalWidth ? el : null;
  }
  // ── the kit ──────────────────────────────────────────────────────────────
  // The athletes were filmed in the team's yellow and navy. Another shirt, or
  // another colour of skirt or shorts, is painted over those two colours and
  // nothing else: a pixel counts as shirt by its yellow and as skirt or
  // shorts by its dark blue, and keeps its own light and shade under the new
  // colour. Skin, hair, shoes and paddle are none of those and stay as filmed.
  function ramp(v, a, b) { return v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); }
  // Repaints the filmed kit. The pictures arrive with the kit written in exact
  // colours by the sprite pipeline (tools/sprites/kit.py): every pixel of the
  // shirt on one yellow hue, every pixel of the skirt or shorts on one navy
  // hue never darker than a floor, and nothing else on either. Film does not
  // keep to one colour, so that sorting is done there, with time to look at
  // shape; here two narrow bands of hue are enough, and the brightness of the
  // pixel carries the fold. Kept in step with `repaint` in kit.py.
  function repaint(img, shirt, bottom) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    let d;
    try { d = g.getImageData(0, 0, w, h); } catch (e) { return null; }   // a page opened from disk may not read its own pictures
    const px = d.data;
    const S = shirt ? hexRgb(shirt) : null, B = bottom ? hexRgb(bottom) : null;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] === 0) continue;
      const r = px[i], gr = px[i + 1], b = px[i + 2];
      const mx = r > gr ? (r > b ? r : b) : (gr > b ? gr : b);
      const mn = r < gr ? (r < b ? r : b) : (gr < b ? gr : b);
      const dl = mx - mn;
      if (dl < 12) continue;                      // greys: shoes, paddle, dark hair
      const sat = dl / mx, val = mx / 255;
      const hue = 60 * (mx === r ? ((gr - b) / dl + 6) % 6 : mx === gr ? (b - r) / dl + 2 : (r - gr) / dl + 4);
      let to = null, k = 0, sh = 1;
      if (S && hue > 36 && hue < 64) {
        to = S;
        k = ramp(hue, 36, 42) * (1 - ramp(hue, 58, 64)) * ramp(sat, 0.30, 0.45) * ramp(val, 0.20, 0.28);
        sh = 0.42 + 0.58 * ramp(val, 0.30, 0.98);
      } else if (B && dl >= 14 && hue > 200 && hue < 246) {
        to = B;
        k = ramp(hue, 200, 208) * (1 - ramp(hue, 238, 246)) * ramp(sat, 0.24, 0.38) * (1 - ramp(val, 0.62, 0.74));
        sh = 0.62 + 0.38 * ramp(val, 0.17, 0.34);
      }
      if (!to || k <= 0) continue;
      px[i] = r + (to[0] * sh - r) * k;
      px[i + 1] = gr + (to[1] * sh - gr) * k;
      px[i + 2] = b + (to[2] * sh - b) * k;
    }
    g.putImageData(d, 0, 0);
    return cv;
  }
  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const Kit = {
    made: {},           // picture | shirt | bottom → its repainted canvas, or 0 where it cannot be made
    at: -1,
    // the colours a look asks for beyond the team's own, or null
    of(look) {
      const L = PB.Looks;
      if (!look || !L) return null;
      const s = look.shirt && look.shirt !== L.DEFAULT_SHIRT ? L.SHIRT[look.shirt] : null;
      const b = look.bottom && look.bottom !== L.DEFAULT_BOTTOM ? L.BOTTOM[look.bottom] : null;
      return s || b ? { s, b, key: (s || '') + '|' + (b || '') } : null;
    },
    // The picture in that kit. Repainting takes a moment, so at most one
    // picture is done per frame, and until then the filmed one is shown.
    image(id, img, kit, t) {
      if (!kit) return img;
      // one kit at a time: an athlete's pictures in one kit take some 35 MB, so those of the kit before go
      if (this.key !== kit.key) {
        for (const k in this.made) if (this.made[k]) this.made[k].width = this.made[k].height = 0;
        this.made = {}; this.key = kit.key;
      }
      const key = id + '|' + kit.key;
      let cv = this.made[key];
      if (cv === undefined && (t === undefined || Math.abs(t - this.at) > 0.012)) {
        this.at = t === undefined ? -1 : t;
        cv = this.made[key] = repaint(img, kit.s, kit.b) || 0;
      }
      return cv || img;
    },
    // Repaints an athlete's pictures ahead of the match, one at a time between
    // frames, so that the first rally in a new kit does not stutter.
    warm(set, look) {
      clearTimeout(this.timer);
      const kit = this.of(look), c = PB.SPRITES && PB.SPRITES[set];
      if (!kit || !c) return;
      const step = () => {
        for (const n in c.anims) {
          const o = c.anims[n], im = sprImg(o.img);
          if (im && (this.key !== kit.key || this.made[o.img + '|' + kit.key] === undefined)) {
            this.image(o.img, im, kit);
            this.timer = setTimeout(step, 60);
            return;
          }
        }
      };
      this.timer = setTimeout(step, 700);
    },
  };

  const Sprite = {
    // the athlete's sprite set, once its waiting loop has decoded
    set(p) {
      if (!Renderer.FLAGS.sprites) return null;
      const S = PB.SPRITES;
      const c = S && p.sprite && S[p.sprite];
      return c && c.anims.idle && sprImg(c.anims.idle.img) ? c : null;
    },

    pick(p, c, cam, t) {
      const A = c.anims;
      const usable = a => a && sprImg(a.img) ? a : null;
      const swinging = p.swingT > 0;
      const serve = usable(A.serve);
      if (serve && swinging && p.swingType === 'serve') {
        // the serve leaves the hand the instant it is hit: straight into the swing
        const u = Math.max(0, Math.min(1, 1 - p.swingT / 0.3));
        return { a: serve, f: 1 + u * (serve.n - 2) };
      }
      if (serve && p.serveStance) return { a: serve, f: 0 };

      const prep = p.prep || 0;
      if (swinging || prep > 0.03) {
        const kind = swinging ? (p.swingKind || 'ground') : (p.prepKind || 'ground');
        const fore = swinging ? p.swingFore !== false : p.prepFore !== false;
        const a = usable(kind === 'over' ? A.smash : kind === 'soft' ? (fore ? A.dinkfh : A.dinkbh)
                                                                  : (fore ? A.forehand : A.backhand));
        if (a) {
          let f;
          if (swinging) {
            const prog = Math.max(0, Math.min(1, 1 - p.swingT / (p.swingDur || 0.42)));
            const from = p._sprPrep && p._sprPrep.img === a.img ? p._sprPrep.f : a.iB * 0.6;
            f = prog < 0.32 ? from + (a.iC - from) * (prog / 0.32)
                            : a.iC + (a.n - 1 - a.iC) * ((prog - 0.32) / 0.68);
          } else {
            f = prep * a.iB;
            p._sprPrep = { img: a.img, f };
          }
          return { a, f, mirror: !!a.mirror };
        }
      }
      if (!swinging) p._sprPrep = null;

      // running: with a little stickiness, so a diagonal does not flicker between strips
      const sp = p.speedN || 0;
      // A player nudging into place crosses the threshold several times a
      // second, and each crossing would swap the steps for the waiting pose
      // and back. So the swap waits until the new state has held a moment:
      // briefly to start running, a little longer to stop.
      const run = p._sprRun || (p._sprRun = { on: false, lat: true, since: t });
      const want = run.on ? sp > 0.07 : sp > 0.15;
      if (want === run.on) run.since = t;
      else if (t - run.since > (want ? 0.07 : 0.16) || t < run.since) { run.on = want; run.since = t; }
      if (run.on) {
        const mir = cam.side === 1 ? -1 : 1;
        const sx = (p.vx || 0) * mir, sz = (p.vz || 0) * mir;      // screen right, and away from the camera
        const ax = Math.abs(sx), az = Math.abs(sz);
        run.lat = run.lat ? ax > az * 0.75 : ax > az * 1.35;
        const cyc = ((p.runPhase || 0) / (Math.PI * 2)) % 1;
        if (run.lat) {
          const a = usable(A.lateral);
          // a clip that travels one way is mirrored for the other; one that steps on the spot (dir 0) never is
          if (a) return { a, f: cyc * a.n, mirror: a.dir !== 0 && (sx < 0) !== ((a.dir || 1) < 0), loop: true };
        } else {
          // toward the net is away from the camera for the near pair, toward it for the far pair
          const toNet = (c.view === 'back') === (sz > 0);
          const a = usable(toNet ? A.forward : A.back) || usable(A.forward);
          if (a) return { a, f: cyc * a.n, loop: true };
        }
      }
      const a = A.idle;
      return { a, f: (t + p.id * 1.7) * (a.fps || 8), loop: true };
    },

    blit(ctx, a, fi, x, y, k, mirror, alpha, kit, t) {
      let img = sprImg(a.img);
      if (!img) return;
      if (kit) img = Kit.image(a.img, img, kit, t);
      const sx = (fi % a.cols) * a.cw, sy = Math.floor(fi / a.cols) * a.ch;
      const dw = a.cw * k, dh = a.ch * k;
      ctx.save();
      if (alpha < 1) ctx.globalAlpha = alpha;
      if (mirror) {
        ctx.translate(x, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, sx, sy, a.cw, a.ch, -a.ox * k, y - a.oy * k, dw, dh);
      } else {
        ctx.drawImage(img, sx, sy, a.cw, a.ch, x - a.ox * k, y - a.oy * k, dw, dh);
      }
      ctx.restore();
    },

    // One movement gives way to the next as a true dissolve: the two poses are
    // added on a scratch canvas in the shares u and 1 - u and laid on the court
    // as one figure. Drawn one over the other instead, a runner pulling up
    // into the waiting crouch showed as two whole athletes for a frame.
    dissolve(ctx, q, a, fi, mirror, base, k, u, kit, t) {
      if (typeof document === 'undefined') return false;
      const m = ctx.getTransform ? ctx.getTransform() : null;
      const dpr = Math.min(3, Math.max(1, m ? Math.hypot(m.a, m.b) : 1));        // the court's own pixels per point
      const half = Math.max(a.cw, q.a.cw) * k + 2, up = Math.max(a.oy, q.a.oy) * k + 2;
      const down = Math.max(a.ch - a.oy, q.a.ch - q.a.oy) * k + 2;
      const W = Math.ceil(2 * half * dpr), H = Math.ceil((up + down) * dpr);
      if (!(W > 0 && H > 0) || W > 2048 || H > 2048) return false;
      const cv = this.pad || (this.pad = document.createElement('canvas'));
      if (cv.width < W || cv.height < H) { cv.width = Math.max(cv.width, W); cv.height = Math.max(cv.height, H); }
      const g = cv.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, W, H);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = 'lighter';
      this.blit(g, q.a, q.fi, half, up, k, q.mirror, 1 - u, kit, t);
      this.blit(g, a, fi, half, up, k, mirror, u, kit, t);
      ctx.drawImage(cv, 0, 0, W, H, base.x - half, base.y - up, W / dpr, H / dpr);
      return true;
    },

    draw(ctx, cam, p, base, s, isMe, c) {
      const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      const P = { s, X: v => base.x + v * s, Y: v => base.y - v * s };
      Char.shadow(ctx, P, base, s, 0.8, isMe, p);
      const cur = this.pick(p, c, cam, t);
      const a = cur.a;
      const fi = cur.loop ? ((Math.floor(cur.f) % a.n) + a.n) % a.n : Math.max(0, Math.min(a.n - 1, Math.round(cur.f)));
      const k = (SPR_FT * s) / c.bodyH;
      const st = p._spr || (p._spr = { key: '', last: null, prev: null, at: 0 });
      const key = a.img + (cur.mirror ? '|m' : '');
      if (key !== st.key) { st.prev = st.last; st.at = t; st.key = key; }
      const kit = Kit.of(p.look);
      const u = (t - st.at) / SPR_BLEND, q = st.prev;
      if (q && u >= 0 && u < 1 && !this.dissolve(ctx, q, a, fi, !!cur.mirror, base, k, u, kit, t)) {
        this.blit(ctx, a, fi, base.x, base.y, k, !!cur.mirror, 1, kit, t);
        this.blit(ctx, q.a, q.fi, base.x, base.y, k, q.mirror, 1 - u, kit, t);
      } else if (!q || !(u >= 0 && u < 1)) {
        this.blit(ctx, a, fi, base.x, base.y, k, !!cur.mirror, 1, kit, t);
      }
      st.last = { a, fi, mirror: !!cur.mirror };
      // the other movements get their kit one per frame, before they are needed
      if (kit) {
        for (const n in c.anims) {
          const o = c.anims[n], im = sprImg(o.img);
          if (im && Kit.made[o.img + '|' + kit.key] === undefined) { Kit.image(o.img, im, kit, t); break; }
        }
      }
    },
  };

  function spaced(s) { return s.split('').join(' '); }

  // ── sponsor dressing ─────────────────────────────────────────────────────
  // Logos are decoded once and then painted onto planes. Every point at the
  // same depth shares one scale, so a thin band of a plane maps to a band on
  // screen with a constant width: slice the artwork into bands and the
  // perspective falls out, no texture mapper needed.
  const LOGO_IMG = {};
  function logo(name, tint) {
    if (tint) return tintedLogo(name, tint);
    if (LOGO_IMG[name] === undefined) {
      LOGO_IMG[name] = null;
      const data = PB.LOGOS_PNG && PB.LOGOS_PNG[name];
      if (data && typeof Image !== 'undefined') {
        const el = new Image();
        el.onload = () => { LOGO_IMG[name] = el; };
        el.onerror = () => { LOGO_IMG[name] = null; };
        el.src = 'data:image/png;base64,' + data;
      }
    }
    return LOGO_IMG[name];
  }

  // The same mark in a colour: the white artwork multiplied by the tint, so
  // the letters take the colour and the grey shadows between them come out a
  // shade darker and keep the letters apart. Built once the base image is
  // in, and cached per colour.
  function tintedLogo(name, tint) {
    const key = name + '|' + tint;
    if (LOGO_IMG[key] !== undefined) return LOGO_IMG[key];
    const base = logo(name);
    if (!base || !base.width) return null;      // not loaded yet: ask again next frame
    const c = document.createElement('canvas');
    c.width = base.width; c.height = base.height;
    const g = c.getContext('2d');
    g.drawImage(base, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = tint;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(base, 0, 0);
    LOGO_IMG[key] = c;
    return c;
  }

  // A photograph the page carries as a hidden <img>, once it has decoded.
  function photo(id) {
    if (typeof document === 'undefined') return null;
    const el = document.getElementById(id);
    return el && el.complete && el.naturalWidth ? el : null;
  }
  // The acrylic grain of a hard court: a sheet of fine, faint speckle with a
  // few soft worn patches where players stand, drawn once and laid over the
  // flat paint in perspective. Alpha only, so the paint underneath keeps its
  // colour; the speckle just breaks the flatness the way a real surface does.
  let GRAIN = null;
  function grain() {
    if (GRAIN || typeof document === 'undefined') return GRAIN;
    const w = 512, h = 1024;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const d = img.data;
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < d.length; i += 4) {
      const v = rnd();
      const light = v > 0.5;
      d[i] = d[i + 1] = d[i + 2] = light ? 255 : 0;
      d[i + 3] = Math.floor(Math.abs(v - 0.5) * 2 * 46);
    }
    g.putImageData(img, 0, 0);
    // worn patches: lighter, where feet scuff the paint by the kitchen line
    // and the baseline on both halves
    for (const [fx, fy, rx, ry] of [[0.3, 0.34, 0.26, 0.05], [0.7, 0.34, 0.26, 0.05], [0.3, 0.66, 0.26, 0.05], [0.7, 0.66, 0.26, 0.05],
                                    [0.5, 0.06, 0.4, 0.04], [0.5, 0.94, 0.4, 0.04]]) {
      const rg = g.createRadialGradient(fx * w, fy * h, 0, fx * w, fy * h, rx * w);
      rg.addColorStop(0, 'rgba(255,255,255,0.09)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.save();
      g.translate(fx * w, fy * h);
      g.scale(1, ry / rx);
      g.translate(-fx * w, -fy * h);
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
      g.restore();
    }
    GRAIN = c;
    return c;
  }

  // `edge(t)` gives the world points of the artwork's left and right edge,
  // t = 0 at the bottom of the image, 1 at the top.
  function drawPlaneImage(ctx, cam, img, edge, alpha) {
    if (!img || !img.width) return;
    const a = edge(0), b = edge(1);
    const pa = cam.proj(a.l[0], a.l[1], a.l[2]);
    const pb = cam.proj(b.l[0], b.l[1], b.l[2]);
    if (pa.cz <= 1 || pb.cz <= 1) return;
    const hpx = Math.abs(pb.y - pa.y);
    if (hpx < 2) return;
    // One band every four screen pixels: past that the extra bands cost
    // frame time and change nothing anyone can see.
    const n = Math.max(3, Math.min(22, Math.round(hpx / 4)));
    // Band edges are computed once and shared, so neighbours meet exactly.
    // Overlapping them instead would double-paint every seam, which shows up
    // as bright stripes the moment the artwork is drawn under 1.
    const L = [], R = [], Y = [];
    for (let i = 0; i <= n; i++) {
      const e = edge(i / n);
      const pl = cam.proj(e.l[0], e.l[1], e.l[2]);
      const pr = cam.proj(e.r[0], e.r[1], e.r[2]);
      L.push(pl.x); R.push(pr.x); Y.push(Math.round(pl.y));
    }
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    for (let i = 0; i < n; i++) {
      const xL = (L[i] + L[i + 1]) / 2, xR = (R[i] + R[i + 1]) / 2;
      const yB = Y[i], yT = Y[i + 1];
      const dw = xR - xL, dh = yB - yT;
      if (!(dw > 0.3) || !(Math.abs(dh) >= 1)) continue;
      ctx.drawImage(img, 0, img.height * (1 - (i + 1) / n), img.width, img.height / n,
                    xL, Math.min(yT, yB), dw, Math.abs(dh));
    }
    ctx.restore();
  }

  // Flat on the ground, reading upright from behind the near baseline.
  function groundLogo(ctx, cam, name, cx, cz, w, alpha, tint) {
    const img = logo(name, tint);
    if (!img || !img.width) return;
    const d = w * img.height / img.width;
    const z0 = cz - d / 2;
    drawPlaneImage(ctx, cam, img, t => ({
      l: [cx - w / 2, 0.004, z0 + d * t],
      r: [cx + w / 2, 0.004, z0 + d * t],
    }), alpha);
  }

  // Upright on a board at the far end.
  function wallLogo(ctx, cam, name, cx, y0, z, h, alpha) {
    const img = logo(name);
    if (!img || !img.width) return;
    const w = h * img.width / img.height;
    drawPlaneImage(ctx, cam, img, t => ({
      l: [cx - w / 2, y0 + h * t, z],
      r: [cx + w / 2, y0 + h * t, z],
    }), alpha);
  }

  // The hoarding behind the far baseline: a blue board with the sponsor marks
  // on it, standing in front of the grandstand as it does at a real venue.
  // the near kitchen's mark: a darker red than the band it sits on
  const KITCHEN_LOGO = '#6e1f12', KITCHEN_LOGO_ALPHA = 0.82;

  const WALL_BOARDS = [
    { name: '3emp', x: -13.0, h: 2.9 },
    { name: '3emp', x: 13.0, h: 2.9 },
  ];

  // ── the umpire ───────────────────────────────────────────────────────────
  // Stands beside the net post, off court, at the net line. The head follows
  // the ball the whole rally, and before each serve an arm goes up: that raised
  // arm is the signal that the point may start, and it drops the moment the
  // serve is struck. Drawn with its own small rig rather than the player one:
  // no paddle, no run cycle, and a head that turns much further.
  const UMP = {
    x: C.HALF_W + 3.2, z: 0,
    kit: '#1d2b3a', trim: '#d9ff3d', skin: '#c68642', cap: '#16212d',
    ankle: 0.30, hip: 2.72, shoulder: 4.62, head: 5.26, headR: 0.38,
  };

  // Which filmed signal answers which call, how tall she stands, and how long
  // a signal takes: the arm up, the hold, the arm down, and the dissolve
  // between one take and the next.
  const UMP_SIGNAL = { point: 'point', net: 'point', out: 'out', second: 'second', sideout: 'sideout' };
  const UMP_FT = 5.6;
  const UMP_UP = 0.34, UMP_HOLD = 0.95, UMP_DOWN = 0.38, UMP_BLEND = 0.14;

  function umpState(r, m, dt) {
    let u = r.ump;
    if (!u || u.match !== m) u = r.ump = { turn: 0, sig: 0, match: m };
    const b = m.ball;
    // What to watch: the ball while it is alive, otherwise whoever is serving.
    let tx = b.x, tz = b.z;
    if (!b.live && m.players[m.serverIdx]) { tx = m.players[m.serverIdx].x; tz = m.players[m.serverIdx].z; }
    // The umpire faces the court, so the court's length is their left-to-right.
    const want = Math.atan2(tz - UMP.z, Math.max(0.5, UMP.x - tx));
    const k = Math.min(1, dt * 7.5);
    u.turn += (Math.max(-1.25, Math.min(1.25, want)) - u.turn) * k;
    // The arm is up while the point is being set up, and drops once it is away.
    const wantSig = m.state === 'ready' && m.stateT > 0.35 ? 1 : 0;
    u.sig += (wantSig - u.sig) * Math.min(1, dt * (wantSig ? 6 : 9));
    return u;
  }

  // test hook: build the near-side camera for an arbitrary rect so a check can
  // ask where a world point actually lands on screen
  function probeCam(rect) { return new Cam(rect, 0, 0); }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.trail = [];
      this.dpr = 1;
      this.shake = 0;
    }

    __probeCam(rect) { return probeCam(rect); }

    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.w = w; this.h = h; this.dpr = dpr;
    }

    viewports() {
      return [{ side: 0, rect: { x: 0, y: 0, w: this.w, h: this.h }, slot: 'p1' }];
    }

    // Layers that do not change from frame to frame are painted once into an
    // offscreen canvas the size of the viewport and stamped each frame: the
    // grandstand photograph (per orientation, per bob of a cheer), the sun's
    // wash on the ground and the vignette. The camera's slight follow of the
    // player is left out of them: at that distance it is under a pixel.
    layer(name, key, vp, paint) {
      const L = this._layers || (this._layers = {});
      const dpr = this.dpr || 1;
      const w = Math.round(vp.w * dpr), h = Math.round(vp.h * dpr);
      let l = L[name];
      if (!l) l = L[name] = { key: null, canvas: document.createElement('canvas') };
      if (l.key !== key || l.canvas.width !== w || l.canvas.height !== h) {
        l.canvas.width = w; l.canvas.height = h;
        const c = l.canvas.getContext('2d');
        c.setTransform(dpr, 0, 0, dpr, -vp.x * dpr, -vp.y * dpr);
        c.clearRect(vp.x, vp.y, vp.w, vp.h);
        paint(c);
        l.key = key;
      }
      return l.canvas;
    }

    // ── frame ──────────────────────────────────────────────────────────────
    draw(m, input) {
      const ctx = this.ctx;
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
      this.dt = this.lastDraw ? Math.min(0.05, now - this.lastDraw) : 1 / 60;
      this.lastDraw = now;
      this.match = m;
      ctx.clearRect(0, 0, this.w, this.h);
      const views = this.viewports();

      // ball trail
      if (m.ball.live) {
        this.trail.push({ x: m.ball.x, y: m.ball.y, z: m.ball.z });
        if (this.trail.length > 12) this.trail.shift();
      } else if (this.trail.length) this.trail.length = 0;

      for (const v of views) {
        const me = m.players[m.humanIdx] || m.players[0];
        const cam = new Cam(v.rect, v.side, me ? me.x : 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(v.rect.x, v.rect.y, v.rect.w, v.rect.h);
        ctx.clip();
        this.drawWorld(ctx, m, cam, me);
        this.drawViewHud(ctx, m, v, me);
        ctx.restore();
      }
      if (input && input.enabled && input.zoneRect) this.drawZone(ctx, input, m);
      if (input) this.drawTouch(ctx, input);
    }

    // The strike zone: a faint wash of dark glass, no edge, with a label and
    // a small paddle, so the eye finds where to strike and the court shows
    // through almost untouched.
    drawZone(ctx, input, m) {
      const z = input.zoneRect();
      ctx.save();
      this.roundRect(ctx, z.x, z.y, z.w, z.h, 14);
      ctx.fillStyle = 'rgba(8,16,26,0.13)';
      ctx.fill();
      ctx.fillStyle = 'rgba(159,228,255,0.80)';
      ctx.font = '800 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
      ctx.fillText(T('hud.strike'), z.x + 12, z.y + 17);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      // the paddle glyph, under the label and flush left with it
      ctx.translate(z.x + 20, z.y + 40);
      ctx.rotate(-0.5);
      ctx.fillStyle = 'rgba(159,228,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, -6, 6, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-1.5, 2, 3, 10);
      ctx.restore();
    }

    drawWorld(ctx, m, cam, me) {
      const vp = cam.vp;
      // a summer sky: deep blue overhead, paler toward the roof line
      const g = ctx.createLinearGradient(0, vp.y, 0, vp.y + vp.h * 0.45);
      g.addColorStop(0, COL.skyTop);
      g.addColorStop(0.7, COL.skyMid);
      g.addColorStop(1, '#d9e9f5');
      ctx.fillStyle = g;
      ctx.fillRect(vp.x, vp.y, vp.w, vp.h);

      this.drawStands(ctx, cam);
      // ground plane, out to the foot of the stand (mirrored for the far camera)
      const F = cam.side === 1 ? -1 : 1;
      this.quad(ctx, cam, [[-200, -60 * F], [200, -60 * F], [200, WALL_Z * F], [-200, WALL_Z * F]], COL.surround);
      this.drawSponsorWall(ctx, cam);
      this.drawFloorLogos(ctx, cam, false);
      this.drawCourt(ctx, cam);
      this.drawLight(ctx, cam);

      if (m.state === 'ready') {
        this.highlightBox(ctx, cam, 1 - m.servingTeam, -m.serveXSign, 0.9);
      }

      const far = m.players.filter(p => p.team === 1);
      const near = m.players.filter(p => p.team === 0);
      const order = cam.side === 0 ? [far, near] : [near, far];

      this.drawShadows(ctx, cam, m);
      // The ball is depth-sorted with the players on its side of the net, so a
      // ball behind a player is hidden by that player instead of painted over
      // them. The near server's held ball is the everyday case.
      // Order comes from position along the court, not camera depth: a held
      // ball is higher than the feet, which the steep camera would read as
      // nearer, when it is in fact a step in front of the player.
      const ballTeam = C.sideOf(m.ball.z);
      const deep = z => cam.side === 1 ? -z : z;        // bigger = further from the camera
      const drawGroup = (list) => {
        const items = list.map(p => ({ cz: deep(p.z), p }));
        if (list.length && list[0].team === ballTeam) items.push({ cz: deep(m.ball.z), ball: true });
        items.sort((a, b) => b.cz - a.cz);
        for (const it of items) {
          if (it.ball) this.drawBall(ctx, cam, m);
          else this.drawPlayer(ctx, cam, it.p, m, me);
        }
      };
      drawGroup(order[0]);
      this.drawUmpire(ctx, cam, m, this.dt);
      this.drawNet(ctx, cam);
      drawGroup(order[1]);
      this.drawVignette(ctx, cam);
    }

    // Sunlight on the ground: a wash that brightens toward the sun's side of
    // the frame and falls off to the far corner, over everything below the
    // hoarding, with a breath of haze where the court meets the stand. That
    // haze is what makes the far end read as far.
    drawLight(ctx, cam) {
      if (!Renderer.FLAGS.light) return;
      const vp = cam.vp;
      const F = cam.side === 1 ? -1 : 1;
      const key = [vp.w, vp.h, cam.side, this.dpr].join(':');
      const sheet = this.layer('light', key, vp, c => {
        const near = cam.proj(0, 0, -60 * F), far = cam.proj(0, 0, WALL_Z * F);
        c.save();
        c.beginPath();
        c.rect(vp.x, far.y, vp.w, Math.max(0, near.y - far.y + 40));
        c.clip();
        const g = c.createLinearGradient(vp.x, far.y, vp.x + vp.w, near.y);
        g.addColorStop(0, 'rgba(255,238,205,0.13)');
        g.addColorStop(0.5, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(0,12,32,0.16)');
        c.fillStyle = g;
        c.fillRect(vp.x, vp.y, vp.w, vp.h);
        const hz = c.createLinearGradient(0, far.y - vp.h * 0.02, 0, far.y + vp.h * 0.16);
        hz.addColorStop(0, 'rgba(214,228,242,0.22)');
        hz.addColorStop(1, 'rgba(214,228,242,0)');
        c.fillStyle = hz;
        c.fillRect(vp.x, vp.y, vp.w, vp.h);
        c.restore();
      });
      ctx.drawImage(sheet, vp.x, vp.y, vp.w, vp.h);
    }

    // A vignette: the corners fall off a little, which pulls the eye to the
    // court and hides how flat a painted frame is at its edges.
    drawVignette(ctx, cam) {
      if (!Renderer.FLAGS.vignette) return;
      const vp = cam.vp;
      const key = [vp.w, vp.h, this.dpr].join(':');
      const sheet = this.layer('vignette', key, vp, c => {
        const r = Math.max(vp.w, vp.h);
        const g = c.createRadialGradient(vp.x + vp.w / 2, vp.y + vp.h * 0.48, r * 0.42, vp.x + vp.w / 2, vp.y + vp.h * 0.48, r * 0.95);
        g.addColorStop(0, 'rgba(4,9,16,0)');
        g.addColorStop(1, 'rgba(4,9,16,0.46)');
        c.fillStyle = g;
        c.fillRect(vp.x, vp.y, vp.w, vp.h);
      });
      ctx.drawImage(sheet, vp.x, vp.y, vp.w, vp.h);
    }







    // Where the rows are: fixed in the world, front row at the top of the wall.
    standGeometry(cam) {
      const F = cam.side === 1 ? -1 : 1;
      const rows = [];
      for (let i = 0; i < ROWS; i++) rows.push({ y: ROW0_Y + i * RAKE_Y, z: (ROW0_Z + i * RAKE_Z) * F });
      return { F, rows, below: cam.y < ROOF_Y };
    }

    // The far end in three sheets: what stands behind the people (trees, the
    // terrace and its seats), the people, and what stands in front of them
    // (the canopy, its poles, the rail). The first and last are painted once
    // per orientation; the people every fourth frame while they only watch
    // and every other frame while they applaud. The camera's follow of the player
    // is left out of all three: at that distance it is under a pixel.
    drawStands(ctx, cam) {
      const vp = cam.vp;
      const fixed = Object.create(cam);
      fixed.x = 0;
      const G = this.standGeometry(fixed);
      const skey = [vp.w, vp.h, cam.side, this.dpr].join(':');
      // Only the rows above the top of the wall are stamped: the ground and
      // the wall are painted over everything below it straight afterwards.
      const cut = Math.max(1, Math.min(vp.h, Math.ceil(fixed.proj(0, WALL_H, WALL_Z * G.F).y - vp.y) + 2));
      const stamp = (l) => {
        const k = l.height / vp.h, sh = Math.min(l.height, Math.round(cut * k));
        ctx.drawImage(l, 0, 0, l.width, sh, vp.x, vp.y, vp.w, sh / k);
      };
      // repainted once more when the treeline's picture arrives
      stamp(this.layer('stand', skey + (photo('img-trees') ? ':t' : ''), vp, c => this.paintStand(c, fixed, G)));
      const img = photo('img-crowd');
      if (Renderer.FLAGS.crowd && img && PB.CROWD && PB.CROWD.people) {
        const R = this.reaction(performance.now() / 1000);
        this._crowdTick = (this._crowdTick || 0) + 1;
        // watching, they barely move: fifteen pictures a second; applauding, thirty
        const tick = R ? (this._crowdTick >> 1) : (this._crowdTick >> 2);
        stamp(this.layer('crowd', skey + ':' + tick, vp, c => this.paintCrowd(c, fixed, G, img, R)));
      }
      stamp(this.layer('canopy', skey, vp, c => this.paintCanopy(c, fixed, G)));
    }

    poly(c, cam, pts, fill) {
      c.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = cam.proj(pts[i][0], pts[i][1], pts[i][2]);
        if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y);
      }
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    }

    paintStand(c, cam, G) {
      const X = STAND_HALF, F = G.F, vp = cam.vp;
      const last = G.rows[ROWS - 1];
      // a paler band of haze low in the sky
      const hzTop = cam.proj(0, ROOF_Y + 14, last.z).y, hzBot = cam.proj(0, WALL_H, WALL_Z * F).y;
      const hz = c.createLinearGradient(0, hzTop, 0, hzBot);
      hz.addColorStop(0, 'rgba(255,255,255,0)');
      hz.addColorStop(1, 'rgba(232,240,248,0.60)');
      c.fillStyle = hz;
      c.fillRect(vp.x, vp.y, vp.w, Math.max(0, hzBot - vp.y));
      // Trees behind the stand and past both ends of it: a strip of crowns a
      // hundred feet back, laid side by side, every other one mirrored so the
      // joins do not repeat. Until the picture has loaded, clumps of foliage
      // are painted in its place.
      const crowns = photo('img-trees');
      if (crowns) {
        // two rows: the farther one stands higher, paler and half a strip
        // along, so the crowns of one fall between the crowns of the other
        const tall = 24, tw = tall * crowns.naturalWidth / crowns.naturalHeight;
        for (const row of [{ z: 112, y0: WALL_H + 9, shift: 0.5, alpha: 0.86 }, { z: 98, y0: WALL_H - 2, shift: 0, alpha: 1 }]) {
          const tz = row.z * F;
          c.globalAlpha = row.alpha;
          for (let i = -6; i < 6; i++) {
            const a = cam.proj((i + row.shift) * tw, row.y0 + tall, tz), b = cam.proj((i + 1 + row.shift) * tw, row.y0, tz);
            const xl = Math.min(a.x, b.x), w = Math.abs(b.x - a.x) + 1, h = b.y - a.y;
            if (xl > vp.x + vp.w || xl + w < vp.x) continue;
            if (i & 1) {
              c.save(); c.translate(xl + w, a.y); c.scale(-1, 1); c.drawImage(crowns, 0, 0, w, h); c.restore();
            } else {
              c.drawImage(crowns, xl, a.y, w, h);
            }
          }
        }
        c.globalAlpha = 1;
      }
      let seed = 11;
      const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      const trees = [];
      for (const side of [-1, 1]) for (let i = 0; i < 6; i++) trees.push({ x: side * (38 + i * 13 + rnd() * 6), z: 62 + rnd() * 22, h: 34 + rnd() * 14, r: 11 + rnd() * 5 });
      for (let i = -9; i <= 9; i++) trees.push({ x: i * 15 + rnd() * 8 - 4, z: 96 + rnd() * 26, h: 50 + rnd() * 20, r: 13 + rnd() * 6 });
      trees.sort((a, b) => b.z - a.z);
      if (crowns) trees.length = 0;
      for (const t of trees) {
        const base = cam.proj(t.x, t.h - t.r, t.z * F);
        const R = t.r * base.s;
        if (base.x < vp.x - 2 * R || base.x > vp.x + vp.w + 2 * R) { for (let k = 0; k < 66; k++) rnd(); continue; }
        // the trunk, down to where the wall or the stand hides it
        c.fillStyle = '#3d3226';
        const foot = cam.proj(t.x, 0, t.z * F);
        c.fillRect(base.x - R * 0.07, base.y, R * 0.14, foot.y - base.y);
        for (const [col, n, lift] of [['#234a26', 9, 0], ['#2f6a2e', 8, 0.18], ['#4b8d3c', 5, 0.42]]) {
          c.fillStyle = col;
          for (let k = 0; k < n; k++) {
            const a = rnd() * 6.283, d = Math.sqrt(rnd()) * (1 - lift * 0.8);
            const bx = base.x + Math.cos(a) * d * R * 1.05 - lift * R * 0.35;
            const by = base.y + Math.sin(a) * d * R * 0.8 - lift * R * 0.45;
            c.beginPath();
            c.ellipse(bx, by, R * (0.42 - lift * 0.22), R * (0.36 - lift * 0.2), 0, 0, 6.283);
            c.fill();
          }
        }
      }
      // the stand's back wall, from the top row up to the canopy: in shade
      {
        const zb = ROOF_Z1 * F;
        const pa = cam.proj(0, ROOF_Y, zb), pb = cam.proj(0, last.y, zb);
        const bw = c.createLinearGradient(0, pa.y, 0, pb.y);
        bw.addColorStop(0, '#12233f');
        bw.addColorStop(1, '#1b3560');
        this.poly(c, cam, [[-X, last.y, zb], [X, last.y, zb], [X, ROOF_Y, zb], [-X, ROOF_Y, zb]], bw);
      }
      // the terrace: concrete under the seats, and the seats themselves, a
      // row of dark blue backs with a lit top edge
      this.poly(c, cam, [[-X, ROW0_Y - 0.4, G.rows[0].z], [X, ROW0_Y - 0.4, G.rows[0].z], [X, last.y + 2.6, last.z + 1.2 * F], [-X, last.y + 2.6, last.z + 1.2 * F]], '#5d6b7a');
      for (let i = ROWS - 1; i >= 0; i--) {
        const r = G.rows[i];
        this.poly(c, cam, [[-X, r.y, r.z], [X, r.y, r.z], [X, r.y + 2.7, r.z + 0.5 * F], [-X, r.y + 2.7, r.z + 0.5 * F]], i % 2 ? '#22406f' : '#27487b');
        this.poly(c, cam, [[-X, r.y + 2.55, r.z + 0.5 * F], [X, r.y + 2.55, r.z + 0.5 * F], [X, r.y + 2.75, r.z + 0.5 * F], [-X, r.y + 2.75, r.z + 0.5 * F]], 'rgba(170,200,240,0.35)');
      }
      // the stairs
      for (const ax of AISLES) {
        for (let i = ROWS - 1; i >= 0; i--) {
          const r = G.rows[i];
          this.poly(c, cam, [[ax - 1.1, r.y, r.z], [ax + 1.1, r.y, r.z], [ax + 1.1, r.y + RAKE_Y, r.z + RAKE_Z * F], [ax - 1.1, r.y + RAKE_Y, r.z + RAKE_Z * F]], i % 2 ? '#8e9aa6' : '#a3adb8');
        }
      }
      // the poles at the back of the canopy
      c.strokeStyle = '#b9c2cb';
      c.lineWidth = Math.max(1, cam.proj(0, 0, last.z).s * 0.22);
      c.beginPath();
      for (let x = -X; x <= X + 0.1; x += BAY) {
        const a = cam.proj(x, last.y, ROOF_Z1 * F), b = cam.proj(x, ROOF_Y, ROOF_Z1 * F);
        c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
      }
      c.stroke();
    }

    // In front of the people: the canopy, seen from underneath by a camera
    // below it and from on top by one above, its front poles, and the rail
    // along the top of the wall.
    paintCanopy(c, cam, G) {
      const X = STAND_HALF + 1.5, F = G.F;
      const z0 = ROOF_Z0 * F, z1 = ROOF_Z1 * F;
      // the canopy's shade: deep on the top rows, gone by the front one
      {
        const top = G.rows[ROWS - 1], low = G.rows[0];
        const pa = cam.proj(0, top.y + SEATED_H + 1, top.z), pb = cam.proj(0, low.y + 1.5, low.z);
        const sh = c.createLinearGradient(0, pa.y, 0, pb.y);
        sh.addColorStop(0, 'rgba(8,18,40,0.42)');
        sh.addColorStop(0.55, 'rgba(8,18,40,0.20)');
        sh.addColorStop(1, 'rgba(8,18,40,0)');
        this.poly(c, cam, [[-X, low.y + 1.5, low.z], [X, low.y + 1.5, low.z], [X, top.y + SEATED_H + 2.5, top.z + 1.2 * F], [-X, top.y + SEATED_H + 2.5, top.z + 1.2 * F]], sh);
      }
      const a = cam.proj(0, ROOF_Y, z0), b = cam.proj(0, ROOF_Y, z1);
      const g = c.createLinearGradient(0, a.y, 0, b.y);
      if (G.below) { g.addColorStop(0, '#dfe5ec'); g.addColorStop(1, '#aab6c3'); }
      else { g.addColorStop(0, '#f1f4f7'); g.addColorStop(1, '#ffffff'); }
      this.poly(c, cam, [[-X, ROOF_Y, z0], [X, ROOF_Y, z0], [X, ROOF_Y, z1], [-X, ROOF_Y, z1]], g);
      // seams between the bays
      c.strokeStyle = G.below ? 'rgba(90,105,122,0.55)' : 'rgba(150,165,180,0.6)';
      c.lineWidth = 1;
      c.beginPath();
      for (let x = -STAND_HALF; x <= STAND_HALF + 0.1; x += BAY) {
        const p = cam.proj(x, ROOF_Y, z0), q = cam.proj(x, ROOF_Y, z1);
        c.moveTo(p.x, p.y); c.lineTo(q.x, q.y);
      }
      c.stroke();
      // the valance along the front edge, lit, with its own shadow under it
      this.poly(c, cam, [[-X, ROOF_Y - 1.75, z0], [X, ROOF_Y - 1.75, z0], [X, ROOF_Y - 1.35, z0], [-X, ROOF_Y - 1.35, z0]], 'rgba(20,35,55,0.30)');
      this.poly(c, cam, [[-X, ROOF_Y - 1.4, z0], [X, ROOF_Y - 1.4, z0], [X, ROOF_Y + 0.45, z0], [-X, ROOF_Y + 0.45, z0]], '#f7f9fb');
      this.poly(c, cam, [[-X, ROOF_Y + 0.25, z0], [X, ROOF_Y + 0.25, z0], [X, ROOF_Y + 0.45, z0], [-X, ROOF_Y + 0.45, z0]], '#ffffff');
      // the front poles, from the wall to the valance
      const s0 = cam.proj(0, 0, z0).s;
      for (let x = -STAND_HALF; x <= STAND_HALF + 0.1; x += BAY) {
        const p = cam.proj(x, WALL_H, z0), q = cam.proj(x, ROOF_Y - 1.4, z0);
        c.strokeStyle = '#7d8894'; c.lineWidth = Math.max(1.4, s0 * 0.30);
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
        c.strokeStyle = '#e6ebf0'; c.lineWidth = Math.max(0.8, s0 * 0.14);
        c.beginPath(); c.moveTo(p.x - s0 * 0.06, p.y); c.lineTo(q.x - s0 * 0.06, q.y); c.stroke();
      }
      // the rail on top of the wall
      c.strokeStyle = 'rgba(225,232,240,0.9)';
      c.lineWidth = Math.max(1, s0 * 0.10);
      c.beginPath();
      for (const y of [WALL_H + 1.15, WALL_H + 2.3]) {
        const p = cam.proj(-X, y, z0), q = cam.proj(X, y, z0);
        c.moveTo(p.x, p.y); c.lineTo(q.x, q.y);
      }
      for (let x = -STAND_HALF; x <= STAND_HALF + 0.1; x += BAY / 3) {
        const p = cam.proj(x, WALL_H, z0), q = cam.proj(x, WALL_H + 2.3, z0);
        c.moveTo(p.x, p.y); c.lineTo(q.x, q.y);
      }
      c.stroke();
    }

    // The stand's reaction to a point, on a clock of its own. The match only
    // says that a point was won and how good it was; how long each spectator
    // goes on applauding is decided seat by seat and outlasts the match's own
    // timer, the way the sound of the applause does. `hush` is the moment the
    // next serve was struck: whoever is still clapping then stops.
    reaction(now) {
      const m = this.match;
      if (!m) return null;
      if (this._reactFor !== m) { this._reactFor = m; this._react = null; this._cheerSeen = 0; }
      if (m.cheerT > this._cheerSeen + 0.2) {
        const lvl = m.cheerLevel || 1;
        this._react = { at: now - (m.cheerDur - m.cheerT), level: Math.max(0, Math.min(1, (lvl - 0.45) / 0.55)), final: m.cheerDur > 4, hush: 0 };
      }
      this._cheerSeen = Math.max(0, m.cheerT);
      const R = this._react;
      if (!R) return null;
      const age = now - R.at;
      if (age < 0 || age > (R.final ? 10 : 7)) { this._react = null; return null; }
      if (!R.hush && m.state === 'live' && age > 0.6) R.hush = age;
      R.age = age;
      return R;
    }

    // The spectators. Every seat holds one of the filmed people, flipped or
    // not, on a clock of its own. While the ball is in play they watch, each
    // somewhere else in the same slow loop. After a point each one decides for
    // itself: whether to join in, a beat after its neighbours or before them,
    // with applause or with both arms up first, and for how long. The hands
    // come up out of the lap and go back down into it on filmed frames, so
    // nobody snaps from one pose to another. Back rows are painted first.
    paintCrowd(c, cam, G, img, R) {
      const A = PB.CROWD, P = A.people;
      const vp = cam.vp;
      const t = performance.now() / 1000;
      const rand = i => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
      // a stretch [first, cells, seconds] played forward and back, u seconds in
      const swing = (a, u) => {
        const w = (u / a[2]) % 2, pos = w < 1 ? w : 2 - w;
        return a[0] + Math.round(pos * (a[1] - 1));
      };
      // One spell of applause or cheering from s to e seconds: the hands come
      // up, the loop runs, the hands go down. Null outside it.
      const spell = (who, name, a, s, e, ph) => {
        const loop = who[name], rise = who[name === 'clap' ? 'toClap' : 'toCheer'];
        const rd = rise ? rise[2] : 0;
        if (a < s || a >= e + rd) return -1;
        if (rise && a < s + rd) return rise[0] + Math.min(rise[1] - 1, Math.floor(((a - s) / rd) * rise[1]));
        if (a < e) return swing(loop, a - s - rd + ph);
        return rise[0] + Math.max(0, rise[1] - 1 - Math.floor(((a - e) / rd) * rise[1]));
      };
      const half = Math.floor(STAND_HALF / SEAT_W);
      for (let ri = G.rows.length - 1; ri >= 0; ri--) {
        const row = G.rows[ri];
        const off = (ri % 2) * SEAT_W / 2;
        for (let i = -half; i <= half; i++) {
          const k = ri * 211 + i + 1000;
          if (rand(k * 3.1) < 0.07) continue;                 // an empty seat now and then
          const x = i * SEAT_W + off + (rand(k) - 0.5) * 0.3;
          if (Math.abs(Math.abs(x) - AISLES[1]) < 1.7 || Math.abs(x) > STAND_HALF - 0.8) continue;     // the stairs, and the ends
          const base = cam.proj(x, row.y, row.z);
          if (base.x < vp.x - 40 || base.x > vp.x + vp.w + 40) continue;
          if (base.y < vp.y - 10 || base.y > vp.y + vp.h + 140) continue;
          const who = P[Math.floor(rand(k * 1.7) * P.length) % P.length];
          const flip = rand(k * 2.3) < 0.5;
          const ph = rand(k * 5.9);
          let cell = -1;
          if (R && (R.final || rand(k * 7.7) < 0.28 + 0.72 * R.level)) {
            const a = R.age;
            const r1 = rand(k * 9.1), r2 = rand(k * 3.3);
            // the reaction starts in the middle of the stand and spreads, raggedly
            const s = 0.04 + r1 * 0.42 + (Math.abs(x) / STAND_HALF) * 0.22;
            let e = s + (0.7 + 1.5 * R.level + (R.final ? 2.2 : 0)) * (0.55 + 0.9 * r2);
            if (R.hush) e = Math.min(e, R.hush + r1 * 0.5);
            const up = R.final ? rand(k * 4.4) < 0.85 : rand(k * 4.4) < (R.level < 0.3 ? 0.03 : 0.08 + 0.6 * R.level);
            if (up && who.cheer) {
              // both arms up first, then down into applause
              const ce = Math.min(e, s + 0.7 + 0.9 * r2 + (R.final ? 1.4 : 0));
              cell = spell(who, 'cheer', a, s, ce, ph * 3);
              if (cell < 0) cell = spell(who, 'clap', a, ce + (who.toCheer ? who.toCheer[2] : 0), Math.max(e, ce + 0.5), ph * 3);
            } else {
              cell = spell(who, 'clap', a, s, e, ph * 3);
            }
          }
          if (cell < 0) cell = swing(who.idle, t * 0.8 + ph * 40);
          const kpx = (SEATED_H * base.s) / A.seated;
          const sx = (cell % A.cols) * A.cw, sy = Math.floor(cell / A.cols) * A.ch;
          const w = A.cw * kpx, h = A.ch * kpx;
          if (flip) {
            c.save();
            c.translate(base.x, 0);
            c.scale(-1, 1);
            c.drawImage(img, sx, sy, A.cw, A.ch, -A.ox * kpx, base.y - A.oy * kpx, w, h);
            c.restore();
          } else {
            c.drawImage(img, sx, sy, A.cw, A.ch, base.x - A.ox * kpx, base.y - A.oy * kpx, w, h);
          }
        }
      }
    }

    quad(ctx, cam, pts, fill) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = cam.proj(pts[i][0], 0, pts[i][1]);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }

    line(ctx, cam, x1, z1, x2, z2, w) {
      const hw = (w || C.LINE_W) / 2;
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * hw, nz = (dx / len) * hw;
      this.quad(ctx, cam, [
        [x1 + nx, z1 + nz], [x2 + nx, z2 + nz], [x2 - nx, z2 - nz], [x1 - nx, z1 - nz],
      ], COL.line);
    }

    drawCourt(ctx, cam) {
      const W = C.HALF_W, L = C.HALF_L, K = C.KITCHEN;
      const F = cam.side === 1 ? -1 : 1;
      this.quad(ctx, cam, [[-W, -L], [W, -L], [W, L], [-W, L]], COL.court);
      this.quad(ctx, cam, [[-W, -K], [W, -K], [W, 0], [-W, 0]], COL.kitchen);
      this.quad(ctx, cam, [[-W, 0], [W, 0], [W, K], [-W, K]], COL.kitchen);
      // the acrylic grain, over the whole court and a step of the surround
      const gr = Renderer.FLAGS.grain ? grain() : null;
      if (gr) {
        const E = 3;
        drawPlaneImage(ctx, cam, gr, t => ({
          l: [-W - E, 0.002, -L - E + (2 * L + 2 * E) * t],
          r: [W + E, 0.002, -L - E + (2 * L + 2 * E) * t],
        }), 0.75);
      }
      this.drawFloorLogos(ctx, cam, true);
      // the net's shadow, thrown toward the camera and to the right by the sun
      const N = C.NET_HALF_W, NH = 2.9;
      ctx.save();
      ctx.globalAlpha = 0.20;
      this.quad(ctx, cam, [[-N, 0], [N, 0], [N + SUN_DX * NH * F, -SUN_DZ * NH * F], [-N + SUN_DX * NH * F, -SUN_DZ * NH * F]], '#000');
      ctx.restore();
      // lines
      this.line(ctx, cam, -W, -L, W, -L);
      this.line(ctx, cam, -W, L, W, L);
      this.line(ctx, cam, -W, -L, -W, L);
      this.line(ctx, cam, W, -L, W, L);
      this.line(ctx, cam, -W, -K, W, -K);
      this.line(ctx, cam, -W, K, W, K);
      this.line(ctx, cam, 0, -L, 0, -K);
      this.line(ctx, cam, 0, K, 0, L);
    }

    highlightBox(ctx, cam, team, xSign, alpha) {
      const s = C.teamSign(team);
      const x0 = xSign > 0 ? 0 : -C.HALF_W, x1 = xSign > 0 ? C.HALF_W : 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      this.quad(ctx, cam, [
        [x0, s * C.KITCHEN], [x1, s * C.KITCHEN], [x1, s * C.HALF_L], [x0, s * C.HALF_L],
      ], 'rgba(255,255,255,0.18)');
      ctx.restore();
    }

    drawNet(ctx, cam) {
      const N = C.NET_HALF_W;
      const steps = 28;
      // net cloth
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const x = -N + (2 * N * i) / steps;
        const p = cam.up(x, C.netHeightAt(x), 0);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      for (let i = steps; i >= 0; i--) {
        const x = -N + (2 * N * i) / steps;
        const p = cam.proj(x, 0, 0);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(11,18,28,0.72)';
      ctx.fill();

      // mesh
      ctx.strokeStyle = 'rgba(255,255,255,0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= 22; i++) {
        const x = -N + (2 * N * i) / 22;
        const a = cam.up(x, C.netHeightAt(x), 0), b = cam.proj(x, 0, 0);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      for (let k = 1; k <= 5; k++) {
        for (let i = 0; i <= steps; i++) {
          const x = -N + (2 * N * i) / steps;
          const p = cam.up(x, (C.netHeightAt(x) * k) / 6, 0);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
      }
      ctx.stroke();

      // centre strap, pulling the tape down to 34 in
      {
        const s0 = cam.proj(0, 0, 0), s1 = cam.up(0, C.netHeightAt(0), 0);
        ctx.strokeStyle = '#eef3f7';
        ctx.lineWidth = Math.max(1.5, s0.s * 0.16);
        ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.lineTo(s1.x, s1.y); ctx.stroke();
      }
      // tape: a shaded band, lit along its top edge
      const tw = Math.max(2, cam.proj(0, 0, 0).s * 0.12);
      for (const [col, lw, dy] of [['#b9c3cc', tw, tw * 0.35], [COL.tape, tw, 0], ['rgba(255,255,255,0.85)', tw * 0.35, -tw * 0.3]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const x = -N + (2 * N * i) / steps;
          const p = cam.up(x, C.netHeightAt(x), 0);
          if (i === 0) ctx.moveTo(p.x, p.y + dy); else ctx.lineTo(p.x, p.y + dy);
        }
        ctx.stroke();
      }
      // posts: round, capped, a touch taller than the net
      for (const px of [-N, N]) {
        const b = cam.proj(px, 0, 0), t = cam.up(px, C.netHeightAt(px) + 0.25, 0);
        const w = Math.max(2.5, b.s * 0.22);
        const pg = ctx.createLinearGradient(b.x - w / 2, 0, b.x + w / 2, 0);
        pg.addColorStop(0, '#3a4652'); pg.addColorStop(0.45, '#161e27'); pg.addColorStop(1, '#0b1016');
        ctx.strokeStyle = pg;
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y); ctx.stroke();
        ctx.fillStyle = '#2b3642';
        ctx.beginPath(); ctx.ellipse(t.x, t.y, w * 0.55, w * 0.28, 0, 0, Math.PI * 2); ctx.fill();
      }

      // posts
      for (const px of [-N, N]) {
        const a = cam.proj(px, 0, 0), b = cam.up(px, C.NET_H_POST + 0.15, 0);
        ctx.strokeStyle = '#20303f';
        ctx.lineWidth = Math.max(2, a.s * 0.22);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }

    drawShadows(ctx, cam, m) {
      const F = cam.side === 1 ? -1 : 1;
      for (const p of m.players.concat(UMP)) {
        if (!Renderer.FLAGS.sunShadows) break;
        // the sun shadow: the figure's height laid along the ground away from
        // the sun, drawn as a ground ellipse in perspective, softer at its end
        const h = 5.4 - (p.crouch || 0) * 0.8;
        const dx = SUN_DX * h * F, dz = -SUN_DZ * h * F;
        const len = Math.hypot(dx, dz);
        const ux = dx / len, uz = dz / len;
        for (const [k, a] of [[1.0, 0.16], [0.72, 0.12]]) {
          ctx.beginPath();
          for (let i = 0; i <= 18; i++) {
            const t = (i / 18) * Math.PI * 2;
            const along = (len / 2) * k * (1 + Math.cos(t)) * 0.5 * 2;    // 0..len*k
            const across = Math.sin(t) * 0.62 * k;
            const wx = p.x + ux * along - uz * across, wz = p.z + uz * along + ux * across;
            const q = cam.proj(wx, 0, wz);
            if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
          }
          ctx.closePath();
          ctx.fillStyle = `rgba(0,6,16,${a})`;
          ctx.fill();
        }
      }
      for (const p of m.players) {
        // contact: the dark right under the feet
        const q = cam.proj(p.x, 0, p.z);
        ctx.save();
        ctx.globalAlpha = 0.30;
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, q.s * 0.95, q.s * 0.30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // The predicted ring is MARK_R across; the landed disc is exactly the
      // ball's drawn radius, so a ball on the line reads as on the line and a
      // mark never claims more ground than the ball covered. Both are flattened
      // by the camera's own foreshortening.
      const MARK_R = 0.42, MARK_FLAT = 0.353;

      // where the ball actually landed: a solid white disc the size of the
      // ball that fades out over two seconds, so the mark you see is the bounce
      // that already happened, never the one still coming
      if (m.marks && m.marks.length) {
        ctx.save();
        ctx.fillStyle = '#fff';
        for (const k of m.marks) {
          const q = cam.proj(k.x, 0.015, k.z);
          if (q.s <= 0 || q.cz <= 1) continue;
          // solid white for a beat so the bounce reads, then a clean fade out
          ctx.globalAlpha = k.t > 1.75 ? 1 : k.t / 1.75;
          const r = ballRadius(q.s);
          ctx.beginPath();
          ctx.ellipse(q.x, q.y, r, r * MARK_FLAT, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // predicted bounce marker
      const pr = m.pred && m.pred.landing;
      if (pr && m.ball.live) {
        const q = cam.proj(pr.x, 0.02, pr.z);
        const inb = C.inBounds(pr.x, pr.z);
        ctx.save();
        ctx.strokeStyle = inb ? 'rgba(255,255,255,0.75)' : 'rgba(255,120,110,0.85)';
        ctx.lineWidth = Math.max(1.2, q.s * 0.045);
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, q.s * MARK_R, q.s * MARK_R * MARK_FLAT, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawPlayer(ctx, cam, p, m, me) {
      const base = cam.proj(p.x, 0, p.z);
      const s = base.s;
      if (s <= 0 || base.cz <= 1) return;
      const sprites = Sprite.set(p);
      if (sprites) Sprite.draw(ctx, cam, p, base, s, p === me, sprites);
      else Char.draw(ctx, cam, p, base, s, p === me);
    }

    drawBall(ctx, cam, m) {
      const b = m.ball;
      // the sun shadow slides away from the ball as it rises; the drop line
      // below still points at the ground right under it
      const F = cam.side === 1 ? -1 : 1;
      const sh = cam.proj(b.x, 0.01, b.z);
      const ss = cam.proj(b.x + SUN_DX * b.y * F, 0.01, b.z - SUN_DZ * b.y * F);
      ctx.save();
      ctx.globalAlpha = Math.max(0.08, 0.34 - b.y * 0.03);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(ss.x, ss.y, ss.s * 0.30 * (1 + b.y * 0.04), ss.s * 0.12 * (1 + b.y * 0.04), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // faint drop line: the single cheapest depth cue in a perspective view
      if (b.live && b.y > 0.6) {
        const top = cam.up(b.x, b.y, b.z);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(sh.x, sh.y);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < this.trail.length; i++) {
        const t = this.trail[i];
        const q = cam.up(t.x, t.y, t.z);
        ctx.save();
        // the streak thickens toward the ball, so the colour reads even on a
        // short flight instead of being a row of faint specks
        const f = (i + 1) / this.trail.length;
        ctx.globalAlpha = f * 0.6;
        ctx.fillStyle = shotColor(b);
        ctx.beginPath();
        ctx.arc(q.x, q.y, ballRadius(q.s) * (0.35 + 0.6 * f), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const q = cam.up(b.x, b.y, b.z);
      const r = ballRadius(q.s);
      const g = ctx.createRadialGradient(q.x - r * 0.35, q.y - r * 0.4, r * 0.1, q.x, q.y, r);
      g.addColorStop(0, '#f4ffb0');
      g.addColorStop(1, COL.ball);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // The sponsor hoarding, drawn after the fence so it stands in front of it.
    drawSponsorWall(ctx, cam) {
      const F = cam.side === 1 ? -1 : 1;
      const z = WALL_Z * F;
      const X = 90;
      const corners = [[-X, 0, z], [-X, WALL_H, z], [X, WALL_H, z], [X, 0, z]];
      ctx.beginPath();
      for (let i = 0; i < corners.length; i++) {
        const p = cam.proj(corners[i][0], corners[i][1], corners[i][2]);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      const top = cam.proj(0, WALL_H, z), bot = cam.proj(0, 0, z);
      const g = ctx.createLinearGradient(0, top.y, 0, bot.y);
      g.addColorStop(0, '#2b62c4');
      g.addColorStop(0.6, '#2253b0');
      g.addColorStop(1, '#1a4496');
      ctx.fillStyle = g;
      ctx.fill();
      // the hoarding's own shadow on the ground in front of it
      const sh0 = cam.proj(-X, 0, z), sh1 = cam.proj(X, 0, z);
      const sh2 = cam.proj(X + SUN_DX * WALL_H * F, 0, z - SUN_DZ * WALL_H * F * 0.35);
      const sh3 = cam.proj(-X + SUN_DX * WALL_H * F, 0, z - SUN_DZ * WALL_H * F * 0.35);
      ctx.beginPath();
      ctx.moveTo(sh0.x, sh0.y); ctx.lineTo(sh1.x, sh1.y); ctx.lineTo(sh2.x, sh2.y); ctx.lineTo(sh3.x, sh3.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0,8,20,0.22)';
      ctx.fill();
      // a lit rail along the top, which is what reads as a barrier
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(1, (bot.y - top.y) * 0.035);
      ctx.beginPath();
      const tl = cam.proj(-X, WALL_H, z), tr = cam.proj(X, WALL_H, z);
      ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y);
      ctx.stroke();
      for (const b of WALL_BOARDS) {
        wallLogo(ctx, cam, b.name, b.x * F, WALL_H * 0.5 - b.h / 2, z, b.h, 0.95);
      }
    }

    // Court decals. Inside the lines they are held back so they never read as
    // a ball or a line; out in the surround they are full strength.
    drawFloorLogos(ctx, cam, onCourt) {
      const F = cam.side === 1 ? -1 : 1;
      if (onCourt) {
        // One logo on the court, in the near kitchen, offset toward the right
        // as seen from the camera (F keeps that true from either side). It is
        // a darker red than the band, not white: a white mark hid the white
        // bounce mark, so a ball landing on it could not be seen to bounce.
        // The far kitchen carries nothing.
        groundLogo(ctx, cam, '3emp', 4.0 * F, -3.5 * F, 8.0, KITCHEN_LOGO_ALPHA, KITCHEN_LOGO);
        return;
      }
      // Out in the surround, where nothing is at stake, one mark at full
      // strength behind the near baseline, the spot the camera always shows.
      groundLogo(ctx, cam, '3emp', 0, -24.6 * F, 7.0, 0.85);
    }

    // A call for the umpire to signal: 'point', 'out', 'net', 'second' or
    // 'sideout', as the match announces it.
    umpCall(call) {
      const take = UMP_SIGNAL[call];
      if (take && this.ump) this.ump.call = { take, at: performance.now() / 1000 };
    }

    // Beside the net post: the referee, filmed. What she does, in order of
    // precedence: signals the call that has just been made (the arm goes up,
    // holds, comes down); holds an arm straight up while the point is being
    // set up and drops it as the serve is struck; turns her head and shoulders
    // to follow the ball into the far court or the near one, frame by frame
    // with how deep it is; and otherwise stands watching. One take gives way
    // to the next through a short dissolve.
    drawUmpire(ctx, cam, m, dt) {
      const u = umpState(this, m, dt);
      const U = PB.UMPIRE, img = Renderer.FLAGS.sprites && U ? photo('img-umpire') : null;
      if (!img) return this.drawUmpireRig(ctx, cam, m, u);
      const base = cam.proj(UMP.x, 0, UMP.z);
      const s = base.s;
      if (s <= 0 || base.cz <= 1) return;
      const now = performance.now() / 1000;
      const T = U.takes;
      const at = (part, f) => part[0] + Math.max(0, Math.min(part[1] - 1, Math.round(f * (part[1] - 1))));
      const swing = (part, secs, v) => { const w = (v / secs) % 2; return at(part, w < 1 ? w : 2 - w); };
      let take = 'idle', cell = swing(T.idle.loop, 3.75, now);
      // the call
      const c = u.call;
      const age = c ? now - c.at : -1;
      const sig = T[c ? c.take : 'ready'];
      const calling = c && age >= 0 && age < UMP_UP + UMP_HOLD + UMP_DOWN;
      if (!calling) u.call = null;
      // the arm before the serve only goes up once a call has finished
      u.arm = (u.arm || 0) + ((calling ? 0 : u.sig) - (u.arm || 0)) * Math.min(1, (dt || 0.016) * 7);
      if (calling) {
        take = c.take;
        cell = age < UMP_UP ? at(sig.up, age / UMP_UP)
             : age < UMP_UP + UMP_HOLD ? (c.take === 'sideout' ? at(sig.hold, (age - UMP_UP) / UMP_HOLD) : swing(sig.hold, 0.7, age - UMP_UP))
             : at(sig.down, (age - UMP_UP - UMP_HOLD) / UMP_DOWN);
      } else if (u.arm > 0.04) {
        take = 'ready';
        cell = u.arm > 0.97 ? swing(T.ready.hold, 1.1, now) : at(T.ready.up, u.arm / 0.97);
      } else {
        // far is away from the camera, whichever end it is looking from
        const turn = cam.side === 1 ? -u.turn : u.turn;
        const far = (turn - 0.22) / 0.72, near = (-turn - 0.22) / 0.72;
        if (far > 0.06) { take = 'lookfar'; cell = at(T.lookfar.turn, far); }
        else if (near > 0.06) { take = 'looknear'; cell = at(T.looknear.turn, near); }
      }
      // her shadow: the dark under the feet, and the long one the sun throws
      ctx.save();
      ctx.globalAlpha = 0.30;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(base.x, base.y, s * 0.62, s * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const k = (UMP_FT * s) / U.body;
      const flip = cam.side === 1;
      const blit = (ci, alpha) => {
        const sx = (ci % U.cols) * U.cw, sy = Math.floor(ci / U.cols) * U.ch;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(base.x, base.y);
        if (flip) ctx.scale(-1, 1);
        ctx.drawImage(img, sx, sy, U.cw, U.ch, -U.ox * k, -U.oy * k, U.cw * k, U.ch * k);
        ctx.restore();
      };
      if (take !== u.take) { u.from = u.cell; u.since = now; u.take = take; }
      const mix = u.from === undefined ? 1 : (now - u.since) / UMP_BLEND;
      blit(cell, 1);
      if (mix >= 0 && mix < 1) blit(u.from, 1 - mix);
      u.cell = cell;
    }

    drawUmpireRig(ctx, cam, m, u) {
      const base = cam.proj(UMP.x, 0, UMP.z);
      const s = base.s;
      if (s <= 0 || base.cz <= 1) return;
      // The umpire stands square to the net, which from behind the baseline is
      // a profile facing across the court: toward -x, that is toward the left
      // of the screen. Everything below is drawn in that profile, and the head
      // turns out of it to follow the ball.
      const X = v => base.x + v * s, Y = v => base.y - v * s;
      const lw = Math.max(1, s * 0.055);
      const back = tint(UMP.kit, -0.22);          // the far side of the body

      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(base.x, base.y, s * 0.36, s * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const limb = (ax, ay, bx, by, w, col) => {
        ctx.beginPath();
        ctx.moveTo(X(ax), Y(ay));
        ctx.lineTo(X(bx), Y(by));
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(1.4, s * w);
        ctx.strokeStyle = col;
        ctx.stroke();
      };
      const shoe = (fx, col) => {
        ctx.beginPath();
        ctx.ellipse(X(fx - 0.10), Y(UMP.ankle - 0.22), s * 0.23, s * 0.085, 0, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
      };

      // legs: one behind the other, the far one darker so the depth reads
      limb(0.17, UMP.hip, 0.15, UMP.ankle, 0.34, '#1b2531');
      shoe(0.17, '#0b1119');
      limb(-0.04, UMP.hip, -0.06, UMP.ankle, 0.38, '#25313f');
      shoe(-0.04, '#0f1620');

      // the far arm hangs behind the body
      const armFar = (ex, ey, hx, hy) => {
        limb(0.10, UMP.shoulder - 0.18, ex, ey, 0.19, back);
        limb(ex, ey, hx, hy, 0.135, tint(UMP.skin, -0.22));
      };
      armFar(0.22, UMP.shoulder - 0.95, 0.20, UMP.shoulder - 1.70);

      // torso in profile: chest to the left, back straight on the right
      const torso = new Path2D();
      torso.moveTo(X(-0.28), Y(UMP.hip - 0.10));
      torso.quadraticCurveTo(X(-0.42), Y(UMP.shoulder - 1.10), X(-0.38), Y(UMP.shoulder - 0.26));
      torso.quadraticCurveTo(X(-0.24), Y(UMP.shoulder + 0.14), X(0.04), Y(UMP.shoulder + 0.12));
      torso.quadraticCurveTo(X(0.32), Y(UMP.shoulder + 0.04), X(0.34), Y(UMP.shoulder - 0.38));
      torso.quadraticCurveTo(X(0.38), Y(UMP.hip + 0.30), X(0.30), Y(UMP.hip - 0.10));
      torso.closePath();
      const g = ctx.createLinearGradient(X(-0.42), 0, X(0.38), 0);
      g.addColorStop(0, tint(UMP.kit, 0.18));
      g.addColorStop(0.55, UMP.kit);
      g.addColorStop(1, tint(UMP.kit, -0.28));
      ctx.fillStyle = g;
      ctx.fill(torso);
      ctx.strokeStyle = 'rgba(8,14,22,0.55)';
      ctx.lineWidth = lw;
      ctx.stroke(torso);
      // the green band wraps the chest, so in profile only its front shows
      ctx.fillStyle = UMP.trim;
      ctx.fillRect(X(-0.39), Y(UMP.shoulder - 0.44), s * 0.46, Math.max(1, s * 0.11));

      // the near arm rests, or rises to signal the start of the point
      // Raised, it goes up and out over the court, where the head cannot hide
      // it: an arm plainly in the air is the whole point of the signal.
      const up = u.sig;
      const ex = -0.08 - 0.28 * up;
      const ey = UMP.shoulder - 0.95 + 0.90 * up;
      const hx = -0.10 - 0.62 * up;
      const hy = UMP.shoulder - 1.70 + 2.55 * up;
      limb(-0.04, UMP.shoulder - 0.20, ex, ey, 0.22, UMP.kit);
      limb(ex, ey, hx, hy, 0.145, UMP.skin);
      ctx.beginPath();
      ctx.arc(X(hx), Y(hy), s * 0.115, 0, Math.PI * 2);
      ctx.fillStyle = UMP.skin;
      ctx.fill();

      // ── head ───────────────────────────────────────────────────────────
      // `turn` is measured from the body's own forward, which points across the
      // court: 0 is looking straight at the net, positive is looking away down
      // the far court, negative is looking back toward the near baseline. The
      // face normal therefore sweeps from screen-left through the camera.
      const R = UMP.headR;
      const t = u.turn;
      const cx = -0.04 + Math.sin(t) * R * 0.10;
      const cy = UMP.head;
      limb(0.0, UMP.shoulder - 0.02, cx, cy - R * 0.80, 0.17, tint(UMP.skin, -0.2));
      ctx.beginPath();
      ctx.ellipse(X(cx), Y(cy), s * R * 0.94, s * R * 1.04, 0, 0, Math.PI * 2);
      const hg = ctx.createLinearGradient(X(cx - R), 0, X(cx + R), 0);
      hg.addColorStop(0, tint(UMP.skin, 0.16));
      hg.addColorStop(0.55, UMP.skin);
      hg.addColorStop(1, tint(UMP.skin, -0.26));
      ctx.fillStyle = hg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(8,14,22,0.45)';
      ctx.lineWidth = lw;
      ctx.stroke();

      // nose: the tip of the profile, which is what says where he is looking
      const fwd = -Math.cos(t);                   // -1 looking at the net
      const seen = -Math.sin(t);                  // +1 looking at the camera
      if (Math.abs(fwd) > 0.2) {
        ctx.beginPath();
        ctx.ellipse(X(cx + fwd * R * 0.92), Y(cy + R * 0.04), s * R * 0.20 * Math.abs(fwd), s * R * 0.16, 0, 0, Math.PI * 2);
        ctx.fillStyle = tint(UMP.skin, -0.10);
        ctx.fill();
      }

      // cap: dome, then a peak that swings round with the look
      ctx.beginPath();
      ctx.ellipse(X(cx), Y(cy + R * 0.50), s * R * 0.98, s * R * 0.70, 0, Math.PI, 0);
      ctx.fillStyle = UMP.cap;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(X(cx + fwd * R * 0.90), Y(cy + R * 0.44),
                  s * R * (0.24 + 0.40 * Math.abs(fwd)), s * R * 0.20, fwd * -0.28, 0, Math.PI * 2);
      ctx.fillStyle = tint(UMP.cap, 0.12);
      ctx.fill();

      // eyes ride round with the face: two of them once he looks this way, one
      // in plain profile, none at all once the head is turned away
      const vis = (1 - Math.sin(t)) / 2;
      if (vis > 0.18) {
        ctx.globalAlpha = Math.min(1, (vis - 0.18) / 0.3);
        ctx.fillStyle = '#12202c';
        const eyes = seen > 0.45 ? [-0.30, 0.26] : [0];
        for (const d of eyes) {
          const ox = fwd * R * 0.52 + d * R * Math.max(0, seen);
          ctx.beginPath();
          ctx.ellipse(X(cx + ox), Y(cy - R * 0.02), s * R * 0.12, s * R * 0.17, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    // ── overlays ───────────────────────────────────────────────────────────
    drawViewHud(ctx, m, v, me) {
      const r = v.rect;
      this.drawScoreboard(ctx, m, r);
      if (m.banner) this.drawBanner(ctx, m, r);
      if (m.hint) {
        ctx.save();
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,225,120,0.95)';
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 6;
        ctx.fillText(m.hint, r.x + r.w / 2, r.y + r.h - 18);
        ctx.restore();
      }
      const prompt = (label, sub) => {
        const cx = r.x + r.w / 2, cy = r.y + r.h * 0.56;
        ctx.save();
        ctx.font = `700 15px system-ui, sans-serif`;
        const wpx = Math.max(ctx.measureText(label).width, sub ? 210 : 0) + 28;
        ctx.fillStyle = 'rgba(8,14,22,0.62)';
        this.roundRect(ctx, cx - wpx / 2, cy - 17, wpx, sub ? 44 : 28, 8);
        ctx.fill();
        ctx.restore();
        this.centerText(ctx, r, label, cy, 15, 'rgba(255,255,255,0.95)');
        if (sub) this.centerText(ctx, r, sub, cy + 18, 11, 'rgba(255,255,255,0.65)');
      };
      if (m.state === 'ready' && me && m.players[m.serverIdx] === me) {
        prompt(T('prompt.serve'), T('prompt.serve.sub'));
      } else if (m.state === 'ready' && me && m.players[m.receiverIdx] === me) {
        prompt(T('prompt.letbounce'), null);
      }
    }

    centerText(ctx, r, text, y, size, color) {
      ctx.save();
      ctx.font = `700 ${size}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 6;
      ctx.fillText(text, r.x + r.w / 2, y);
      ctx.restore();
    }

    // Broadcast-style panel: title strip and one row per team with its score
    // box. The serve shows as balls beside the server's name, so the panel
    // carries no score call line. Drawn per viewport.
    drawScoreboard(ctx, m, rect) {
      const k = hudScale(rect);
      const pad = 10 * k;
      // finished sets stay on the board, one narrow column each, and the set
      // in play opens to their right in the coloured box
      const done = m.cfg.sets >= 3 ? m.history : [];
      const col = 27 * k;
      const box = 40 * k;
      const w = Math.min(rect.w - pad * 2, 330 * k + done.length * col);
      const head = 20 * k, row = 30 * k;
      const x = rect.x + pad;
      const y = rect.y + pad;
      const h = head + row * 2;
      const colX = i => x + w - box - (done.length - i) * col;   // left edge of set i

      ctx.save();
      ctx.textBaseline = 'middle';

      // title strip
      ctx.fillStyle = 'rgba(6,12,20,0.90)';
      ctx.fillRect(x, y, w, head);
      ctx.fillStyle = COL.ball;
      ctx.fillRect(x, y, w, Math.max(1, 1.5 * k));
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = `700 ${10.5 * k}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      const title = T('hud.title', { n: m.cfg.targetPoints });
      ctx.fillText(spaced(title), x + 8 * k, y + head / 2);
      // set numbers over the columns; the one in play lit
      if (m.cfg.sets >= 3) {
        ctx.font = `800 ${9 * k}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        for (let i = 0; i <= done.length; i++) {
          const cx = i < done.length ? colX(i) + col / 2 : x + w - box / 2;
          ctx.fillStyle = i < done.length ? 'rgba(255,255,255,0.5)' : COL.ball;
          ctx.fillText('S' + (i + 1), cx, y + head / 2);
        }
        ctx.textAlign = 'left';
      }

      // one row per team
      for (let t = 0; t < 2; t++) {
        const ry = y + head + row * t;
        ctx.fillStyle = t === 0 ? 'rgba(10,18,28,0.86)' : 'rgba(14,24,36,0.86)';
        ctx.fillRect(x, ry, w, row);
        ctx.fillStyle = COL.team[t].shirt;
        ctx.fillRect(x, ry, 3.5 * k, row);

        // Names, with whoever is actually holding the ball picked out in the
        // serve colour. A joined string cannot say which partner is serving.
        const server = m.players[m.serverIdx];
        const mates = m.mates(t);
        ctx.font = `700 ${13 * k}px system-ui, sans-serif`;
        ctx.textAlign = 'left';
        let nx = x + 12 * k;
        mates.forEach((p, i) => {
          if (i) {
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.fillText(' / ', nx, ry + row / 2);
            nx += ctx.measureText(' / ').width;
          }
          const serving = m.servingTeam === t && p.id === server.id;
          ctx.fillStyle = serving ? COL.ball : '#eef4f9';
          ctx.fillText(p.name, nx, ry + row / 2);
          nx += ctx.measureText(p.name).width;
        });

        // Serve badge: one ball for the first server, two for the second. A
        // count reads faster than a digit, and it is the same ball they are
        // about to hit. Singles has no second server, so it always shows one.
        if (m.servingTeam === t) {
          const n = m.isDoubles() ? m.serverNumber : 1;
          const r = 7 * k, gap = 5.5 * k;
          const right = x + w - box - done.length * col - 11 * k;
          const cy = ry + row / 2;
          for (let i = 0; i < n; i++) {
            const cx = right - r - i * (r * 2 + gap);
            const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r);
            g.addColorStop(0, '#f4ffb0');
            g.addColorStop(1, COL.ball);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.35)';
            ctx.lineWidth = Math.max(1, k);
            ctx.stroke();
          }
        }

        // finished sets: the winner's number bright, the loser's dimmed
        done.forEach((g, i) => {
          ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.09)';
          ctx.fillRect(colX(i), ry + 1, col, row - 2);
          const won = g[t] > g[1 - t];
          ctx.fillStyle = won ? '#ffffff' : 'rgba(255,255,255,0.42)';
          ctx.font = `${won ? 800 : 600} ${15 * k}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(String(g[t]), colX(i) + col / 2, ry + row / 2);
        });

        // score box
        ctx.fillStyle = t === 0 ? '#1b3552' : '#b4303f';
        ctx.fillRect(x + w - box, ry + 1, box, row - 2);
        ctx.fillStyle = '#fff';
        ctx.font = `800 ${19 * k}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(String(m.score[t]), x + w - box / 2, ry + row / 2);
      }

      ctx.restore();
      return h;
    }

    drawBanner(ctx, m, rect) {
      const t = m.banner;
      const bw = Math.min(236, rect.w - 24), bh = 62;
      const bx = rect.x + rect.w / 2 - bw / 2;
      const by = rect.y + rect.h * 0.42 - bh / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(8,14,22,0.86)';
      this.roundRect(ctx, bx, by, bw, bh, 12);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = COL.team[t.team].shirt;
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText(t.label, bx + bw / 2, by + 26);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(t.sub || (t.sideOut ? T('banner.sideout') : T('banner.point', { team: T(t.team === 0 ? 'team.1' : 'team.2') })),
        bx + bw / 2, by + 46);
      ctx.restore();
    }

    // The stroke is the only gauge the player gets: while the thumb is down the
    // path is drawn in the colour its own length has earned, so you watch the
    // shot get stronger under your finger and stop before it sails.
    strokePath(ctx, pts, power, alpha, slice) {
      if (!pts || pts.length < 2) return;
      const S = PB.Stroke;
      // a slice has no force to show: it always goes short, so it is drawn in
      // the soft colour from end to end
      const colour = f => slice ? S.SLICE_COLOR : S.colorAt(power * f);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // walk the path once, colouring each piece by how much of the pull it is
      let run = 0;
      const total = pts.reduce((acc, q, i) =>
        i ? acc + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : 0, 0) || 1;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        run += Math.hypot(b.x - a.x, b.y - a.y);
        const f = run / total;
        ctx.strokeStyle = colour(f);
        ctx.globalAlpha = alpha * (0.45 + 0.55 * f);
        ctx.lineWidth = 4 + 6 * f;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      // the head of the stroke carries the colour the shot will actually get
      const tip = pts[pts.length - 1];
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colour(1);
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawTouch(ctx, input) {
      for (const k in input.pointers) {
        const p = input.pointers[k];
        if (!p.active || p.path) continue;         // striking fingers draw a path
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      // live strokes, then the ghost of the one just released
      if (input.strokes && input.strokes.p1) {
        const st = input.strokes.p1;
        this.strokePath(ctx, st.pts, st.power, 1, st.slice);
      }
      for (const s of input.swipeFx) {
        this.strokePath(ctx, s.pts, s.power, Math.max(0, s.life) * 0.8, s.slice);
      }
    }

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  // Every effect of the remaster can be switched off, for profiling and as a
  // way out on a phone that cannot keep up.
  Renderer.FLAGS = { crowd: true, grain: true, light: true, vignette: true, sunShadows: true, sprites: true };
  Renderer.COL = COL;
  Renderer.Cam = Cam;
  Renderer.Char = Char;
  Renderer.Sprite = Sprite;
  Renderer.Kit = Kit;
  return Renderer;
})();
