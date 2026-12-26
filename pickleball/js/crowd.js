'use strict';
// The spectators: eight people drawn by the vidIQ image model in three poses
// each (sitting, clapping, cheering with both arms up), cut from four sheets
// and packed into img/crowd.webp. Each frame is anchored at the bottom centre
// of its cell; `idleHeight` is the height of a seated figure in the atlas, the
// unit the renderer scales by.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();
PB.CROWD = {"persons":8,"poses":["idle","clap","cheer"],"idleHeight":170,"frames":{"p0_idle":{"x":62,"y":26,"w":108,"h":170},"p0_clap":{"x":296,"y":26,"w":104,"h":170},"p0_cheer":{"x":515,"y":18,"w":130,"h":178},"p1_idle":{"x":762,"y":26,"w":99,"h":170},"p1_clap":{"x":996,"y":26,"w":95,"h":170},"p1_cheer":{"x":1206,"y":14,"w":139,"h":182},"p2_idle":{"x":67,"y":224,"w":98,"h":170},"p2_clap":{"x":300,"y":224,"w":96,"h":170},"p2_cheer":{"x":504,"y":217,"w":151,"h":177},"p3_idle":{"x":749,"y":224,"w":125,"h":170},"p3_clap":{"x":989,"y":224,"w":109,"h":170},"p3_cheer":{"x":1162,"y":218,"w":228,"h":176},"p4_idle":{"x":81,"y":422,"w":70,"h":170},"p4_clap":{"x":313,"y":422,"w":70,"h":170},"p4_cheer":{"x":517,"y":412,"w":125,"h":180},"p5_idle":{"x":770,"y":422,"w":83,"h":170},"p5_clap":{"x":1005,"y":422,"w":77,"h":170},"p5_cheer":{"x":1213,"y":398,"w":125,"h":194},"p6_idle":{"x":55,"y":620,"w":122,"h":170},"p6_clap":{"x":287,"y":617,"w":122,"h":173},"p6_cheer":{"x":490,"y":609,"w":180,"h":181},"p7_idle":{"x":759,"y":620,"w":105,"h":170},"p7_clap":{"x":994,"y":620,"w":100,"h":170},"p7_cheer":{"x":1187,"y":607,"w":177,"h":183}}};
