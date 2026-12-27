'use strict';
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
PB.CROWD = {"cw":60,"ch":120,"cols":32,"seated":80,"ox":30,"oy":118,"people":[{"idle":[0,10,2.5],"clap":[10,14,0.833],"toClap":[24,5,0.417],"cheer":[29,12,0.5],"toCheer":[41,5,0.417]},{"idle":[46,10,2.458],"clap":[56,14,0.875],"toClap":[70,5,0.417],"cheer":[75,14,0.917],"toCheer":[89,5,0.417]},{"idle":[94,10,2.5],"clap":[104,14,0.708],"toClap":[118,5,0.417],"cheer":[123,12,0.5],"toCheer":[135,5,0.417]},{"idle":[140,10,2.5],"clap":[150,14,0.875],"toClap":[164,5,0.417],"cheer":[169,14,0.833],"toCheer":[183,5,0.375]},{"idle":[188,10,1.875],"clap":[198,14,0.75],"toClap":[212,5,0.417],"cheer":[217,12,0.5],"toCheer":[229,5,0.417]},{"idle":[234,10,1.708],"clap":[244,14,0.833],"toClap":[258,5,0.417],"cheer":[263,14,0.833],"toCheer":[277,5,0.417]},{"idle":[282,10,2.125],"clap":[292,14,0.917],"toClap":[306,5,0.417],"cheer":[311,12,0.5],"toCheer":[323,5,0.417]},{"idle":[328,10,2.417],"clap":[338,14,0.917],"toClap":[352,5,0.375],"cheer":[357,14,0.917],"toCheer":[371,5,0.417]}]};
