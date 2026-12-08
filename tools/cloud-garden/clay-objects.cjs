// Miniatures are sculpted in local coordinates around (0,0,0).
const { sculpt } = require('../../miniprogram/garden/clay/model');
function object(id) {
  const { oval: o, rod: r, line: l, daisy, pieces, triangle } = sculpt();
  const root = [0, -0.7, 0],
    top = [0, 0.4, 0];
  const stick = (end = top) => r(root, end, 0.055, 'toast');
  const leaf = (x, y, z, slant) => o(x, y, z, 0.24, 0.104, 0.08, 'mint', slant);
  function bell(x, y, k, c) {
    o(x, y + 0.12 * k, 0, 0.32 * k, 0.34 * k, 0.26 * k, c);
    o(x, y - 0.04 * k, 0.018, 0.38 * k, 0.1 * k, 0.28 * k, c);
    o(x, y - 0.14 * k, 0.02, 0.09 * k, 0.1 * k, 0.087 * k, 'gold');
  }
  function star(x, y, z, k, c) {
    const rim = Array.from({ length: 10 }, (_v, i) => {
      const rad = (i % 2 ? 0.33 : 0.73) * k,
        t = Math.PI / 2 + (i * Math.PI) / 5;
      return [x + rad * Math.cos(t), y + rad * Math.sin(t), z];
    });
    for (let i = 0; i < 10; i++) {
      triangle(rim[i], rim[(i + 1) % 10], [x, y, z + 0.18 * k], i % 2 ? c : 'ffe2a5');
      r(rim[i], rim[(i + 1) % 10], k * 0.045, c);
    }
  }
  function drop(x, y, k, c) {
    o(x, y, 0, k * 0.34, k * 0.43, k * 0.32, c);
    o(x + 0.03 * k, y + 0.24 * k, 0, k * 0.2, k * 0.36, k * 0.2, c, -0.19);
  }
  function cloud(x, y, k, c) {
    o(x, y, 0, k * 0.59, k * 0.29, k * 0.28, c);
    o(x - 0.12 * k, y + 0.17 * k, -0.02, k * 0.3, k * 0.35, k * 0.24, c);
    o(x + 0.25 * k, y + 0.12 * k, -0.025, k * 0.25, k * 0.25, k * 0.21, c);
  }
  function rainbow() {
    for (const [i, c] of ['berry', 'butter', 'mint', 'blue'].entries()) {
      const rad = 0.72 - i * 0.11;
      l(
        Array.from({ length: 19 }, (_v, j) => [
          Math.cos((j * Math.PI) / 18) * rad,
          -0.26 + Math.sin((j * Math.PI) / 18) * rad,
          0.04 * i,
        ]),
        0.079,
        c,
      );
    }
    cloud(-0.57, -0.26, 0.4, 'ivory');
    cloud(0.57, -0.26, 0.4, 'ivory');
  }
  switch (id) {
    case 'pinwheel': {
      stick();
      ['pink', 'blue', 'butter', 'mint'].forEach((c, i) => {
        const t = (i * Math.PI) / 2 + 0.33;
        o(0.25 * Math.cos(t), 0.34 + 0.25 * Math.sin(t), 0.08, 0.37, 0.15, 0.075, c, t + 0.4);
      });
      o(0, 0.34, 0.18, 0.095, 0.095, 0.062, 'gold');
      break;
    }
    case 'bell': {
      const c = 'blue';
      r([0, 0.71, 0], [0, 0.32, 0], 0.024, 'toast');
      bell(0, 0.1, 1.35, c);
      l(
        [
          [0, -0.09, 0],
          [0.025, -0.32, 0],
          [0.07, -0.51, 0],
        ],
        0.02,
        'toast',
      );
      o(0.08, -0.53, 0, 0.082, 0.161, 0.045, c, -0.25);
      break;
    }
    case 'tree':
    case 'sprout':
    case 'flower':
    case 'pot': {
      if (id === 'tree') {
        stick([0, 0.21, 0]);
        o(0, 0.24, -0.06, 0.53, 0.52, 0.4, 'leaf');
        o(-0.31, 0.13, 0, 0.27, 0.28, 0.26, 'mint');
        break;
      }
      o(0, -0.36, 0, 0.39, 0.27, 0.34, 'clay');
      o(0, -0.16, 0.025, 0.437, 0.09, 0.36, 'toast');
      r([0, -0.16, 0], [0.04, 0.4, 0], 0.04, 'leaf');
      leaf(-0.19, 0.06, 0.0, -0.44);
      leaf(0.215, 0.2, 0.0, 0.54);
      if (id === 'flower') {
        daisy(0.03, 0.44, 0.06, 0.31);
      }
      break;
    }
    case 'telescope':
    case 'vane': {
      stick();
      if (id === 'vane') {
        r([-0.6, 0.25, 0], [0.58, 0.25, 0], 0.07, 'teal');
        l(
          [
            [0.3, 0.48, 0],
            [0.63, 0.25, 0],
            [0.3, 0.04, 0],
          ],
          0.085,
          'mint',
        );
        o(-0.4, 0.32, 0, 0.24, 0.1, 0.055, 'pink', -0.37);
      } else {
        r([-0.43, 0.46, 0], [0.47, 0.18, 0], 0.155, 'blue');
        r([-0.5, 0.48, 0], [-0.36, 0.43, 0], 0.197, 'navy');
        r([0, -0.12, 0], [-0.31, -0.69, 0], 0.052, 'toast');
        r([0, -0.12, 0], [0.31, -0.69, 0], 0.052, 'toast');
      }
      break;
    }
    case 'prism': {
      for (const [i, c] of ['lilac', 'blue', 'mint'].entries()) {
        o((i - 1) * 0.22, -0.013 + (i === 1 ? 0.18 : 0), 0, 0.165, 0.5, 0.17, c, (1 - i) * -0.22);
      }
      break;
    }
    case 'lamp':
    case 'lantern': {
      l(
        [
          [-0.24, 0.25, 0],
          [-0.21, 0.53, 0],
          [0, 0.63, 0],
          [0.21, 0.53, 0],
          [0.24, 0.25, 0],
        ],
        0.049,
        'toast',
      );
      o(0, -0.025, 0, 0.36, 0.36, 0.3, 'butter');
      o(0, 0.28, 0, 0.32, 0.072, 0.25, 'clay');
      o(0, -0.34, 0, 0.27, 0.07, 0.22, 'clay');
      break;
    }
    case 'moon': {
      for (let i = 0; i < 13; i++) {
        const t = 1.35 + i * 0.247,
          k = 0.13 + 0.14 * Math.sin((i * Math.PI) / 12);
        o(0.22 + 0.49 * Math.cos(t), 0.49 * Math.sin(t), 0, k, k, 0.14, 'butter');
      }
      star(0.35, 0.22, 0, 0.19, 'gold');
      break;
    }
    case 'hanger': {
      l(
        [
          [-0.05, 0.29, 0],
          [-0.05, 0.46, 0],
          [0.09, 0.55, 0],
          [0.1, 0.66, 0],
          [0.015, 0.71, 0],
          [-0.105, 0.66, 0],
        ],
        0.054,
        'gold',
      );
      l(
        [
          [-0.055, 0.29, 0],
          [-0.66, -0.12, 0],
          [-0.63, -0.23, 0],
          [0.62, -0.23, 0],
          [0.68, -0.13, 0],
          [-0.055, 0.29, 0],
        ],
        0.08,
        'toast',
      );
      break;
    }
    case 'camera': {
      o(0, -0.04, 0, 0.62, 0.38, 0.19, 'pink');
      o(-0.27, 0.28, 0, 0.17, 0.091, 0.11, 'lilac');
      o(0.08, -0.04, 0.19, 0.24, 0.24, 0.12, 'milk');
      o(0.08, -0.04, 0.281, 0.161, 0.161, 0.067, 'navy');
      o(0.048, 0.008, 0.34, 0.042, 0.046, 0.018, 'blue');
      o(-0.37, 0.095, 0.14, 0.075, 0.054, 0.045, 'butter');
      break;
    }
    case 'watering-can': {
      o(0, -0.14, 0, 0.41, 0.37, 0.3, 'mint');
      l(
        [
          [0.27, 0.12, 0],
          [0.49, 0.23, 0],
          [0.62, 0.13, 0],
          [0.62, -0.11, 0],
          [0.34, -0.25, 0],
        ],
        0.062,
        'leaf',
      );
      r([-0.29, -0.12, 0], [-0.63, 0.18, 0], 0.096, 'teal');
      o(-0.63, 0.21, 0, 0.14, 0.059, 0.1, 'mint', -0.8);
      break;
    }
    case 'breeze':
      for (let i = 0; i < 3; i++) {
        l(
          [
            [-0.58 + i * 0.09, 0.3 - i * 0.26, 0],
            [-0.14, 0.24 - i * 0.26, 0],
            [0.27, 0.31 - i * 0.26, 0],
            [0.47 - i * 0.05, 0.49 - i * 0.26, 0],
          ],
          0.05,
          'blue',
        );
      }
      break;
    case 'sun':
      o(0, 0, 0, 0.355, 0.355, 0.22, 'butter');
      for (let i = 0; i < 8; i++) {
        const t = (i * Math.PI) / 4;
        r(
          [0.46 * Math.cos(t), 0.46 * Math.sin(t), 0],
          [0.63 * Math.cos(t), 0.63 * Math.sin(t), 0],
          0.061,
          'gold',
        );
      }
      break;
    case 'dew':
      drop(0, 0, 1.1, 'blue');
      break;
    case 'rain':
      cloud(-0.1, 0.22, 0.97, 'blue');
      for (const x of [-0.38, 0.035, 0.39]) {
        drop(x, -0.36, 0.34, 'teal');
      }
      break;
    case 'night':
    case 'starlight':
    case 'star':
      star(0, 0, 0, 0.83, 'butter');
      star(0.47, 0.37, -0.06, 0.2, 'pink');
      break;
    case 'bridge':
      l(
        [
          [-0.71, -0.31, 0],
          [-0.5, 0.03, 0],
          [-0.26, 0.22, 0],
          [0.0, 0.27, 0],
          [0.26, 0.22, 0],
          [0.5, 0.03, 0],
          [0.71, -0.31, 0],
        ],
        0.12,
        'toast',
      );
      cloud(-0.56, -0.32, 0.45, 'ivory');
      cloud(0.56, -0.32, 0.45, 'ivory');
      break;
    case 'rainbow':
      rainbow();
      break;
    case 'curtain':
      for (let i = 0; i < 4; i++) {
        o(-0.48 + i * 0.3, 0, 0, 0.21, 0.65, 0.12, i % 2 ? 'lilac' : 'pink');
      }
      break;
    case 'clay':
    case 'tuft':
    case 'cloud':
    case 'dusk':
      cloud(0, -0.03, 1.04, id === 'dusk' ? 'pink' : 'ivory');
      break;
    default:
      throw Error('Unknown miniature ' + id);
  }
  return pieces;
}
module.exports = { object };
