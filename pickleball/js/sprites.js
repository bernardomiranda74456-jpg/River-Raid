'use strict';
// The players as sprites: every movement is a short clip made with vidIQ's
// video model from one still of the athlete, cut out frame by frame, anchored
// at the feet and packed into one atlas per animation (img/spr/). `bodyH` is
// the height in atlas pixels of the athlete standing ready; (ox, oy) is where
// the point between the feet sits in each cell. Loops carry their own frame
// rate; strokes carry the index of the top of the backswing (iB) and of
// contact (iC). Built by the sprite pipeline, never by hand.
var PB = (function () {
  var g = typeof window !== 'undefined' ? window : globalThis;
  return g.PB || (g.PB = {});
})();
PB.SPRITES = {"homem":{"view":"back","bodyH":240,"anims":{"idle":{"img":"spr-homem-idle","n":16,"cols":5,"cw":157,"ch":250,"ox":82,"oy":246,"loop":true,"fps":6.19,"src":[42,104],"match":0.0064},"lateral":{"img":"spr-homem-lateral","n":12,"cols":5,"cw":136,"ch":255,"ox":80,"oy":252,"loop":true,"fps":24.0,"src":[69,81],"match":0.0063,"dir":1},"forward":{"img":"spr-homem-forward","n":16,"cols":6,"cw":99,"ch":261,"ox":52,"oy":257,"loop":true,"fps":22.59,"src":[54,71],"match":0.0147},"back":{"img":"spr-homem-back","n":16,"cols":5,"cw":148,"ch":257,"ox":62,"oy":255,"loop":true,"fps":14.22,"src":[30,57],"match":0.0168},"forehand":{"img":"spr-homem-forehand","n":22,"cols":5,"cw":244,"ch":280,"ox":123,"oy":276,"iB":6,"iC":10},"backhand":{"img":"spr-homem-backhand","n":22,"cols":5,"cw":219,"ch":247,"ox":138,"oy":243,"iB":6,"iC":10},"smash":{"img":"spr-homem-smash","n":22,"cols":6,"cw":201,"ch":355,"ox":98,"oy":347,"iB":6,"iC":10},"dinkfh":{"img":"spr-homem-dinkfh","n":22,"cols":5,"cw":197,"ch":233,"ox":71,"oy":229,"iB":6,"iC":10},"dinkbh":{"img":"spr-homem-dinkbh","n":22,"cols":5,"cw":197,"ch":241,"ox":75,"oy":237,"iB":6,"iC":10,"mirror":true},"serve":{"img":"spr-homem-serve","n":9,"cols":4,"cw":181,"ch":256,"ox":71,"oy":252,"iC":2}}}};
