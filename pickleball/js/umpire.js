'use strict';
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
PB.UMPIRE = {"cw":86,"ch":193,"cols":15,"ox":52,"oy":187,"body":150,"takes":{"idle":{"loop":[0,11]},"lookfar":{"turn":[11,9]},"looknear":{"turn":[20,5]},"ready":{"up":[25,9],"hold":[34,4],"down":[38,9]},"point":{"up":[47,8],"hold":[55,4],"down":[59,8]},"out":{"up":[67,9],"hold":[76,4],"down":[80,8]},"second":{"up":[88,8],"hold":[96,4],"down":[100,8]},"sideout":{"up":[108,8],"hold":[116,8],"down":[124,7]}}};
