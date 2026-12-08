// Run with Node and a Python interpreter with Pillow. Writes only garden artwork.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { model, sculpt, weather } = require('../../miniprogram/garden/clay/model');
const { render } = require('../../miniprogram/garden/clay/render');
const { clothes, faces, looks } = require('../../miniprogram/garden/studio');
const { items, stamps } = require('../../miniprogram/garden/catalogue');
const { object } = require('./clay-objects.cjs');
const assets = path.resolve(__dirname, '../../miniprogram/garden/assets');
// Optional asset names rebuild only the selected clay layers and inventory cards.
const selected = new Set(process.argv.slice(2));
const buffers = [],
  manifest = [];
function queue(name, w, h, pixels, background = null, split = false) {
  manifest.push({ name, w, h, background, split });
  buffers.push(Buffer.from(pixels));
}
function picture(name, p, w = 208, h = 208, options = {}, background = null, split = false) {
  if (selected.size && !selected.has(name)) {
    return;
  }
  queue(name, w, h, render(p, w, h, options), background, split);
}
function place(pieces, x, y, z, s) {
  return pieces.map((p) => ({
    ...p,
    center: p.center.map((v, i) => v * s + [x, y, z][i]),
    ...(p.vertices
      ? { vertices: p.vertices.map((v) => v.map((n, i) => n * s + [x, y, z][i])) }
      : { axes: p.axes.map((a) => a.map((v) => v * s)) }),
  }));
}
const portrait = { scale: 104, centerY: 1.41 };
const full = (options) => model(options);
for (const scene of Object.keys(weather)) {
  picture('pet-' + scene, full({ scene }), 300, 326, portrait);
  for (const face of ['doze', 'wink', 'puff', 'laugh', 'listen']) {
    picture('studio/' + face + '-' + scene, full({ scene, wear: { face } }), 300, 326, portrait);
  }
}
for (const { id, slot } of clothes) {
  const parts = full({ wear: { [slot]: id } });
  picture('studio/' + id, parts, 300, 326, { ...portrait, only: id });
  const isolated = parts.filter((p) => p.part === id);
  const ys = isolated.map((p) => p.center[1]),
    xs = isolated.map((p) => p.center[0]);
  const mid = (values) => (Math.min(...values) + Math.max(...values)) / 2;
  const zoom = { head: 151, body: 138, neck: 146, side: id === 'bag' ? 117 : 173 }[slot];
  picture('studio/card-' + id, isolated, 192, 170, {
    scale: id === 'boat' ? 130 : zoom,
    centerY: mid(ys),
    centerX: mid(xs),
    angle: -0.14,
  });
}
for (const look of looks) {
  picture('studio/look-' + look.id, full({ wear: look.wear }), 186, 186, {
    scale: 64,
    centerY: 1.24,
    angle: -0.12,
  });
}
picture('studio/ears', full({ shape: 'bunny' }), 300, 326, { ...portrait, only: 'ears' });
for (const { id } of faces) {
  const bust = full({ wear: { face: id } }).filter((p) => ['head', 'face'].includes(p.part));
  picture('studio/face-' + id, bust, 184, 144, { scale: 72, centerY: 1.88 });
}
const iconIds = [
  ...items.map((i) => i.id).filter((id) => id !== 'chime'),
  'pot',
  'clay',
  'camera',
  'watering-can',
  'breeze',
  'starlight',
  'tuft',
  'tree',
  'curtain',
  'hanger',
  'dew',
  'sun',
  'cloud',
  'rain',
  'dusk',
  'night',
];
for (const id of iconIds) {
  const parts = object(id);
  picture('studio/' + id, parts, 168, 180, { scale: 105, centerY: 0.012, angle: -0.11 });
}
function scenery(scene) {
  const lake = {
    sun: ['b9c5e6', 'f7dad6'],
    cloud: ['849fb4', 'c4e1db'],
    rain: ['618598', 'a9c2d1'],
    dusk: ['977997', 'f6b592'],
    night: ['343c68', '797ea7'],
  }[scene];
  const art = sculpt(),
    { oval: o, rod: r, line: l } = art;
  o(0, -0.62, -0.01, 2.38, 0.44, 0.72, 'bcacc9');
  o(-0.02, -0.4, -0.02, 2.42, 0.38, 0.8, 'a7c7b6');
  o(-0.07, -0.3, 0.03, 2.32, 0.29, 0.76, 'b9d5bb');
  // A glazed conservatory, arched roof, separate door and panes.
  o(1.04, 0.02, -0.14, 0.59, 0.51, 0.36, 'b8d3cf');
  o(1.04, -0.14, 0.19, 0.59, 0.12, 0.18, '93b9ad');
  for (const x of [0.59, 0.85, 1.11, 1.38]) {
    r([x, -0.18, 0.2], [x, 0.32 - Math.abs(x - 1.01) * 0.45, 0.2], 0.022, 'ivory');
  }
  l(
    [
      [0.5, 0.02, 0.17],
      [0.62, 0.29, 0.115],
      [0.84, 0.47, 0.076],
      [1.06, 0.52, 0.06],
      [1.31, 0.43, 0.07],
      [1.57, 0.06, 0.14],
    ],
    0.043,
    'ivory',
  );
  r([0.53, 0.075, 0.22], [1.54, 0.075, 0.22], 0.02, 'ivory');
  o(1.05, -0.04, 0.26, 0.136, 0.212, 0.041, 'teal');
  o(1.12, -0.065, 0.3, 0.023, 0.023, 0.015, 'gold');
  for (const [x, y, k] of [
    [-1.57, -0.1, 0.8],
    [-1.89, -0.2, 0.53],
    [1.88, -0.21, 0.5],
  ]) {
    art.pieces.push(...place(object('tree'), x, y, 0.04, k));
  }
  for (const [x, y, k] of [
    [-1.45, -0.38, 0.19],
    [-1.22, -0.42, 0.16],
    [0.34, -0.46, 0.19],
    [0.53, -0.41, 0.13],
    [1.36, -0.42, 0.17],
  ]) {
    art.daisy(x, y, 0.56, k);
  }
  for (const [x, y, k] of [
    [-0.66, -0.39, 0.22],
    [-0.42, -0.47, 0.18],
    [-0.15, -0.52, 0.17],
  ]) {
    o(x, y, 0.61, k, 0.043, 0.083, 'ivory', 0.1);
  }
  const sky =
    scene === 'rain'
      ? 'rain'
      : scene === 'night'
        ? 'star'
        : scene === 'cloud'
          ? 'cloud'
          : scene === 'dusk'
            ? 'dusk'
            : 'sun';
  art.pieces.push(
    ...place(object(sky), 1.63, 0.99, -0.55, 0.44),
    ...place(object('cloud'), -1.73, 0.87, -0.75, 0.52),
    ...place(object('cloud'), -0.82, 1.24, -0.84, 0.26),
  );
  if (scene === 'night') {
    for (const [x, y, k] of [
      [-2, 0.83, 0.046],
      [-1.35, 1.18, 0.065],
      [-0.78, 1.24, 0.04],
      [0.56, 0.94, 0.055],
      [1.12, 1.14, 0.035],
      [1.97, 0.55, 0.05],
    ]) {
      o(x, y, -0.83, k * 0.3, k, 0.015, 'butter');
      o(x, y, -0.83, k, k * 0.3, 0.015, 'butter');
    }
  }
  return { pieces: art.pieces, background: lake };
}
for (const id of Object.keys(weather)) {
  const s = scenery(id);
  picture('scene-' + id, s.pieces, 620, 336, { scale: 111, centerY: 0.24 }, s.background);
  if (id === 'sun') {
    const cover = [
      ...s.pieces,
      ...place(full({ wear: { body: 'sailor', side: 'bag' } }), -0.56, -0.32, 0.7, 0.49),
    ];
    picture(
      '../../assets/garden-preview',
      cover,
      570,
      298,
      { scale: 103, centerY: 0.24 },
      s.background,
    );
  }
}
for (const [i, stamp] of stamps.entries()) {
  const art = sculpt(),
    base = ['f1c4af', 'c9dbef', 'b7d6d4', 'b9afd6', 'ebc6d4', 'c4cddc'][i];
  art.oval(-0.61, -0.7, -0.36, 0.91, 0.33, 0.32, 'mint', 0.14);
  art.oval(0.64, -0.74, -0.28, 0.89, 0.36, 0.29, 'leaf', -0.12);
  art.pieces.push(...place(object(stamp.id), 0, 0.1, 0, 1.02));
  art.pieces.push(
    ...place(object('cloud'), -0.7, 0.65, -0.52, 0.3),
    ...place(object('cloud'), 0.68, 0.58, -0.52, 0.34),
  );
  art.daisy(-0.55, -0.56, 0.05, 0.12);
  art.daisy(0.65, -0.56, 0.045, 0.15);
  picture(stamp.id, art.pieces, 308, 308, { scale: 147, centerY: 0.02 }, [base, 'f7e3d6'], true);
}
for (const mask of [0, 3, 5, 6, 9, 10, 12]) {
  const art = sculpt();
  if (mask === 0) {
    art.oval(-0.14, -0.09, 0, 0.34, 0.22, 0.18, 'b9b2c7', -0.08);
    art.oval(0.2, -0.13, -0.04, 0.2, 0.13, 0.14, 'd4cada', 0.22);
  } else {
    const dirs = [
      [0, 0.83, 0],
      [0.83, 0, 0],
      [0, -0.83, 0],
      [-0.83, 0, 0],
    ];
    const ends = dirs.filter((_v, i) => mask & (1 << i));
    art.line(
      [ends[0], ends[0].map((v) => v * 0.35), [0, 0, 0], ends[1].map((v) => v * 0.35), ends[1]],
      0.124,
      'teal',
    );
    art.oval(0, 0, 0, 0.134, 0.134, 0.13, 'teal');
  }
  picture('studio/pipe-' + mask, art.pieces, 96, 96, { scale: 57, centerY: 0 });
}
const stream = Buffer.concat([Buffer.from(JSON.stringify(manifest) + '\n'), ...buffers]);
const result = spawnSync(
  process.env.PYTHON || 'python3',
  [path.join(__dirname, 'pack-clay.py'), assets, ...(selected.size ? ['--layers-only'] : [])],
  { input: stream, stdio: ['pipe', 'inherit', 'inherit'] },
);
if (result.error) {
  throw result.error;
}
process.exitCode = result.status ?? 1;
