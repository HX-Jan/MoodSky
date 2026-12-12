const layers = [
  ['floor-left', '46.875% 50%'],
  ['floor-right', '46.875% 50%'],
  ['wall-left', '46.875% 50%'],
  ['wall-right', '46.875% 50%'],
  ['furniture-left', '29% 69%'],
  ['furniture-right', '77% 64%'],
  ['plant', '70% 83%'],
];
const clamp = (v) => Math.max(0, Math.min(1, v));
function foldFrame(turn, direction = 1) {
  const incoming = turn > 0.5;
  const amount = incoming ? (1 - turn) * 2 : turn * 2;
  const a = Math.sin((clamp(amount) * Math.PI) / 2);
  const lift = clamp(a * 1.25);
  const fold = 88 * a,
    sign = direction < 0 ? -1 : 1;
  const shadow = (0.09 + 0.43 * a).toFixed(3);
  const outer =
    'perspective(800px) rotateY(' + ((incoming ? -1 : 1) * sign * 15 * a).toFixed(2) + 'deg)';
  const layerStyle = layers.map(([key, pivot], i) => {
    let pose;
    if (i < 2) {
      pose = 'rotate3d(.247,1,0,' + ((i === 0 ? -1 : 1) * fold).toFixed(2) + 'deg)';
    } else if (i < 4) {
      pose = 'rotateY(' + ((i === 2 ? -1 : 1) * fold).toFixed(2) + 'deg)';
    } else {
      const side = i === 4 ? -1 : 1;
      pose =
        'translateX(' +
        ((i === 4 ? 18 : -27) * a).toFixed(2) +
        '%) rotateY(' +
        (side * fold).toFixed(2) +
        'deg) rotateX(' +
        (-74 * lift).toFixed(2) +
        'deg)';
    }
    return {
      key,
      style:
        'transform-origin:' +
        pivot +
        ';transform:' +
        pose +
        ';opacity:' +
        Math.max(0.18, 1 - a * (i < 4 ? 0.17 : 0.59)).toFixed(3),
    };
  });
  return {
    incoming,
    layerStyle,
    outer,
    shadow,
    actorStyle:
      'opacity:' +
      Math.max(0, 1 - lift * 1.6).toFixed(3) +
      ';transform:scaleY(' +
      (1 - 0.35 * lift).toFixed(3) +
      ')',
    creaseStyle: 'opacity:' + (a * 0.72).toFixed(3) + ';width:' + (2 + 18 * a).toFixed(1) + '%',
  };
}
function animateFold(onFrame, done, direction) {
  const duration = 860;
  const started = Date.now();
  let cancelled = false;
  let timer = setTimeout(update, 28);
  function update() {
    const t = clamp((Date.now() - started) / duration);
    onFrame(foldFrame(0.5 - 0.5 * Math.cos(Math.PI * t), direction));
    if (cancelled) {
      return;
    }
    if (t === 1) {
      done();
    } else {
      timer = setTimeout(update, Math.min(28, duration * (1 - t)));
    }
  }
  return {
    kill() {
      cancelled = true;
      clearTimeout(timer);
    },
  };
}
module.exports = { foldFrame, animateFold };
