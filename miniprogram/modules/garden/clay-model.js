// Coordinates are in doll units. +Y points up and +Z points towards its face.
const { wardrobeActions } = require('./wardrobe-actions');
const palette = {
  cream: 'fff0da',
  butter: 'ffcf80',
  toast: 'd99f73',
  pink: 'f2b0b1',
  ink: '503d4a',
  ivory: 'fff4de',
  blue: '87b8d2',
  navy: '587c9d',
  mint: 'a9cfa8',
  leaf: '70a889',
  berry: 'db7b87',
  gold: 'edb969',
  lilac: 'b8a7d2',
  clay: 'ca8a74',
  teal: '80b5ad',
  milk: 'fff6df',
};
const weather = {
  sun: ['fff1dd', 'fff4e4', 'e5b489'],
  cloud: ['e6f4ea', 'e9f5ed', '9ac7bc'],
  rain: ['a0d9e9', 'c3e8ec', '76b3c9'],
  dusk: ['ffc7a9', 'ffe2c4', 'de9a88'],
  night: ['d8c9f3', 'eee0f6', 'ad9cce'],
};
function sculpt() {
  const pieces = [];
  let part = 'base';
  function oval(x, y, z, rx, ry, rz, color, turn = 0) {
    const c = Math.cos(turn),
      s = Math.sin(turn);
    pieces.push({
      center: [x, y, z],
      axes: [
        [rx * c, rx * s, 0],
        [-ry * s, ry * c, 0],
        [0, 0, rz],
      ],
      color: palette[color] || color,
      part,
    });
  }
  function rod(a, b, r, color) {
    const d = b.map((v, i) => v - a[i]),
      length = Math.hypot(...d);
    if (!length) {
      return;
    }
    const n = d.map((v) => v / length);
    const side = Math.hypot(n[0], n[2]);
    const u = side ? [n[2] / side, 0, -n[0] / side] : [1, 0, 0];
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    pieces.push({
      center: a.map((x, i) => (x + b[i]) / 2),
      axes: [u.map((x) => x * r), n.map((x) => x * (length / 2 + r * 0.68)), v.map((x) => x * r)],
      color: palette[color] || color,
      part,
    });
  }
  function line(points, r, color) {
    points.slice(1).forEach((b, i) => rod(points[i], b, r, color));
  }
  function daisy(x, y, z, k) {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      oval(
        x + Math.cos(a) * k * 0.5,
        y + Math.sin(a) * k * 0.5,
        z,
        k * 0.42,
        k * 0.27,
        k * 0.24,
        'milk',
        a,
      );
    }
    oval(x, y, z + k * 0.14, k * 0.29, k * 0.29, k * 0.23, 'butter');
  }
  function triangle(a, b, c, color) {
    const vertices = [a, b, c],
      center = a.map((_n, i) => (a[i] + b[i] + c[i]) / 3);
    pieces.push({ center, vertices, color: palette[color] || color, part });
  }
  return {
    pieces,
    oval,
    rod,
    line,
    daisy,
    triangle,
    group(name) {
      part = name;
    },
  };
}
function model({
  scene = 'sun',
  wear = {},
  shape = 'round',
  pose = 'sit',
  blink = false,
  gesture = '',
  amount = 0,
} = {}) {
  const art = sculpt(),
    { oval, rod, line, daisy, group } = art;
  const lift = gesture === 'blossomdress' && wear.body === gesture ? amount : 0;
  const snap = gesture === 'filmcase' && wear.side === gesture ? amount : 0;
  const sleepy = gesture === 'sleepcap' && wear.head === gesture ? amount : 0;
  const [head, tummy, feet] = weather[scene] || weather.sun;
  for (const s of [-1, 1]) {
    oval(0.244 * s, 0.17, 0.11, 0.203, 0.169, 0.212, feet, s * -0.09);
    const raise = s === 1 ? snap * 0.42 : lift * 0.1;
    oval(
      s * (0.465 + 0.09 * raise),
      0.82 + raise,
      0.11 + raise * 0.67,
      0.177,
      0.24,
      0.195,
      head,
      s * (0.36 - raise),
    );
  }
  oval(0, 0.72, 0, 0.51, 0.6, 0.42, tummy);
  if (wear.body) {
    group(wear.body);
    const coat = {
      sailor: 'blue',
      denim: 'navy',
      slicker: 'butter',
      berry: 'berry',
      blossomdress: 'eaa1a1',
      tidedress: '739ead',
      cardigan: '85ae91',
      stardust: '797fa8',
    }[wear.body];
    oval(0, 0.75, 0, 0.526, 0.51, 0.436, coat);
    if (wear.body === 'sailor') {
      oval(0, 0.97, -0.3, 0.4, 0.22, 0.12, 'ivory');
      line(
        [
          [-0.34, 1.08, 0.29],
          [0, 0.83, 0.435],
          [0.34, 1.08, 0.29],
        ],
        0.055,
        'ivory',
      );
      line(
        [
          [-0.28, 1.03, 0.35],
          [0, 0.82, 0.46],
          [0.28, 1.03, 0.35],
        ],
        0.016,
        'navy',
      );
      oval(0, 0.79, 0.44, 0.043, 0.075, 0.027, 'gold', -0.18);
      rod([-0.26, 0.86, -0.407], [0.26, 0.86, -0.407], 0.018, 'navy');
    } else if (wear.body === 'denim' || wear.body === 'berry') {
      const c = wear.body === 'denim' ? 'blue' : 'pink';
      for (const s of [-1, 1]) {
        line(
          [
            [s * 0.22, 0.86, 0.405],
            [s * 0.29, 1.11, 0.25],
            [s * 0.28, 1.18, 0],
            [-s * 0.22, 0.78, -0.42],
          ],
          0.042,
          c,
        );
        oval(s * 0.22, 0.86, 0.428, 0.032, 0.032, 0.021, 'gold');
      }
      oval(0, 0.61, 0.41, 0.17, 0.11, 0.04, c);
      if (wear.body === 'berry') {
        daisy(0.02, 0.62, 0.459, 0.067);
      }
    } else if (wear.body === 'blossomdress') {
      oval(0, 0.51, 0, 0.635, 0.182, 0.48, 'e7a4a4');
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        oval(
          0.46 * Math.cos(a),
          0.49 + lift * Math.max(0, -Math.cos(a)) * 0.19,
          (0.346 + lift * 0.025) * Math.sin(a),
          0.201,
          0.185,
          0.152,
          i % 2 ? 'f4b6b3' : 'efaaa7',
          (-0.32 + lift * 0.3) * Math.cos(a),
        );
      }
      oval(0, 0.743, 0, 0.543, 0.078, 0.45, 'mint');
      daisy(-0.17, 0.76, 0.437, 0.105);
    } else if (wear.body === 'tidedress') {
      // Alternating the hem radius gives the pleats a silhouette from any angle.
      const point = (i, lower) => {
        const a = (i * Math.PI) / 12,
          inset = lower && i % 2 ? 0.91 : 1;
        return [
          (lower ? 0.645 : 0.48) * inset * Math.cos(a),
          lower ? 0.36 : 0.77,
          (lower ? 0.49 : 0.41) * inset * Math.sin(a),
        ];
      };
      for (let i = 0; i < 24; i++) {
        const a = point(i, false),
          b = point(i + 1, false),
          c = point(i + 1, true),
          d = point(i, true);
        const color = i % 2 ? '82abb9' : '9bbdc6';
        art.triangle(a, b, c, color);
        art.triangle(a, c, d, color);
        rod(d, c, 0.021, 'ivory');
      }
      line(
        [
          [-0.3, 1.02, 0.32],
          [0, 0.8, 0.45],
          [0.3, 1.02, 0.32],
        ],
        0.041,
        'ivory',
      );
      oval(0, 0.8, 0.46, 0.044, 0.048, 0.028, 'clay');
    } else if (wear.body === 'cardigan') {
      line(
        [
          [-0.29, 1.08, 0.28],
          [-0.14, 0.93, 0.42],
          [0.025, 0.83, 0.439],
          [0.025, 0.53, 0.404],
        ],
        0.036,
        'cream',
      );
      line(
        [
          [0.29, 1.08, 0.28],
          [0.14, 0.93, 0.42],
          [0.025, 0.83, 0.439],
        ],
        0.036,
        'cream',
      );
      for (const y of [0.74, 0.61]) {
        oval(0.055, y, 0.453, 0.038, 0.038, 0.019, 'toast');
      }
      for (const side of [-1, 1]) {
        oval(side * 0.28, 0.6, 0.343, 0.091, 0.08, 0.037, 'a9cfa8', side * 0.26);
      }
    } else if (wear.body === 'stardust') {
      oval(-0.18, 0.68, 0.406, 0.156, 0.13, 0.046, '9ba4c7', -0.08);
      const middle = [-0.17, 0.74, 0.463];
      const edge = Array.from({ length: 10 }, (_, i) => {
        const angle = Math.PI / 2 + (i * Math.PI) / 5,
          radius = i % 2 ? 0.054 : 0.119;
        return [middle[0] + radius * Math.cos(angle), middle[1] + radius * Math.sin(angle), 0.454];
      });
      edge.forEach((point, i) =>
        art.triangle(middle, point, edge[(i + 1) % 10], i % 2 ? 'butter' : 'cream'),
      );
      for (const [x, y, z] of [
        [0.18, 0.86, 0.408],
        [0.22, 0.63, 0.389],
        [-0.2, 0.77, -0.406],
      ]) {
        oval(x, y, z, 0.031, 0.031, 0.025, 'ivory');
      }
    } else {
      oval(0, 1.03, -0.27, 0.37, 0.27, 0.19, 'gold');
      for (const y of [0.6, 0.76, 0.92]) {
        oval(0.06, y, 0.43, 0.025, 0.027, 0.018, 'toast');
      }
    }
  }
  if (wear.neck) {
    group(wear.neck);
    oval(
      0,
      1.045,
      0,
      0.496,
      0.142,
      0.407,
      wear.neck === 'daisychain' ? 'leaf' : wear.neck === 'bow' ? 'mint' : 'butter',
    );
    if (wear.neck === 'daisychain') {
      for (const [x, y, z] of [
        [-0.29, 1.02, 0.32],
        [0, 0.96, 0.415],
        [0.29, 1.02, 0.32],
      ]) {
        daisy(x, y, z + 0.025, 0.13);
      }
    } else if (wear.neck === 'bow') {
      for (const s of [-1, 1]) {
        oval(s * 0.11, 0.99, 0.397, 0.133, 0.079, 0.051, 'leaf', s * 0.35);
      }
    } else {
      oval(0.17, 0.89, 0.39, 0.085, 0.17, 0.055, 'butter', 0.45);
      oval(0.25, 0.92, 0.33, 0.073, 0.13, 0.056, 'gold', 0.56);
    }
    if (wear.neck !== 'daisychain') {
      oval(0.025, 0.989, 0.429, 0.07, 0.068, 0.04, wear.neck === 'bow' ? 'gold' : 'butter');
    }
  }
  if (wear.side) {
    group(wear.side);
    if (wear.side === 'bag') {
      line(
        [
          [-0.34, 1.1, 0.255],
          [-0.17, 0.97, 0.402],
          [0.09, 0.78, 0.465],
          [0.38, 0.59, 0.35],
          [0.5, 0.56, 0.08],
          [0.42, 0.66, -0.25],
          [0.16, 0.82, -0.432],
          [-0.18, 1.0, -0.36],
          [-0.34, 1.12, -0.18],
          [-0.34, 1.13, 0.1],
          [-0.34, 1.1, 0.255],
        ],
        0.04,
        'toast',
      );
      oval(0.439, 0.55, 0.34, 0.218, 0.158, 0.108, 'clay', 0.055);
      oval(0.437, 0.609, 0.415, 0.211, 0.1, 0.066, 'toast', 0.055);
      oval(0.43, 0.57, 0.478, 0.032, 0.028, 0.016, 'butter');
    } else if (wear.side === 'filmcase') {
      line(
        [
          [0.5, 0.81, 0.22],
          [0.6, 0.89, 0.24],
          [0.68, 0.83, 0.26],
          [0.72, 0.65, 0.27],
        ],
        0.029,
        'toast',
      );
      oval(0.65, 0.58, 0.29, 0.208, 0.145, 0.106, 'butter');
      oval(0.65, 0.57, 0.374, 0.2, 0.101, 0.053, 'mint');
      oval(0.67, 0.58, 0.419, 0.091, 0.09, 0.035, 'ivory');
      oval(0.67, 0.58, 0.452, 0.058, 0.058, 0.028, 'navy');
      oval(0.54, 0.72, 0.29, 0.042, 0.023, 0.034, 'toast');
    } else if (wear.side === 'bouquet') {
      for (const [x, y] of [
        [0.65, 0.88],
        [0.77, 0.95],
        [0.83, 0.81],
      ]) {
        rod([0.59, 0.52, 0.19], [x, y, 0.25], 0.024, 'leaf');
        daisy(x, y, 0.27, 0.12);
      }
    } else {
      line(
        [
          [0.56, 0.83, 0.05],
          [0.7, 0.87, 0.1],
          [0.78, 0.66, 0.15],
        ],
        0.028,
        'navy',
      );
      oval(0.77, 0.52, 0.16, 0.143, 0.161, 0.115, 'butter');
      oval(0.77, 0.68, 0.16, 0.08, 0.034, 0.08, 'toast');
    }
  }
  group('head');
  oval(0, 1.59, 0, 0.99, 0.448, 0.598, head);
  oval(-0.135, 1.93, -0.045, 0.546, 0.622, 0.49, head);
  oval(-0.55, 1.78, -0.035, 0.424, 0.426, 0.408, head);
  oval(-0.812, 1.56, -0.04, 0.345, 0.334, 0.337, head);
  oval(0.4, 1.91, -0.058, 0.447, 0.449, 0.415, head);
  oval(0.761, 1.59, -0.05, 0.39, 0.371, 0.353, head);
  group('weather');
  // Weather ornaments sit at the temples, beyond the crown used by hats.
  if (scene === 'sun') {
    const x = 0.63,
      y = 2.27;
    for (let i = 0; i < 7; i++) {
      const a = ((i * 34 - 30) * Math.PI) / 180;
      rod(
        [x + Math.cos(a) * 0.188, y + Math.sin(a) * 0.188, 0.07],
        [x + Math.cos(a) * 0.277, y + Math.sin(a) * 0.277, 0.07],
        0.031,
        'gold',
      );
    }
    oval(x, y, 0.08, 0.203, 0.205, 0.138, 'butter');
  } else if (scene === 'cloud') {
    for (const side of [-1, 1]) {
      const x = side * 0.86;
      line(
        [
          [x - side * 0.14, 1.79, 0.2],
          [x, 1.76, 0.24],
          [x + side * 0.16, 1.8, 0.18],
          [x + side * 0.25, 1.89, 0.11],
          [x + side * 0.2, 1.96, 0.08],
          [x + side * 0.12, 1.95, 0.08],
        ],
        0.038,
        '84b8b0',
      );
    }
    oval(0.65, 2.18, 0.12, 0.18, 0.09, 0.09, 'b3d4cc', 0.18);
  } else if (scene === 'rain') {
    for (const [x, y, k] of [
      [-0.88, 1.17, 1],
      [0.9, 1.24, 0.86],
      [0.76, 1.04, 0.66],
    ]) {
      oval(x, y, 0.14, 0.076 * k, 0.103 * k, 0.065 * k, '61abc9');
      oval(x + 0.012 * k, y + 0.078 * k, 0.14, 0.043 * k, 0.081 * k, 0.042 * k, '78c9df', -0.18);
      oval(x - 0.017 * k, y + 0.013 * k, 0.19, 0.015 * k, 0.032 * k, 0.018 * k, 'c8f2f1');
    }
  } else if (scene === 'dusk') {
    for (const [i, c] of ['berry', 'butter', 'mint'].entries()) {
      const rad = 0.3 - i * 0.055;
      line(
        Array.from({ length: 17 }, (_v, n) => [
          0.67 + rad * Math.cos((Math.PI * n) / 16),
          2.12 + rad * Math.sin((Math.PI * n) / 16),
          0.1 + i * 0.021,
        ]),
        0.038,
        c,
      );
    }
    oval(0.91, 2.12, 0.11, 0.11, 0.061, 0.064, 'milk');
  } else {
    const outer = [],
      inner = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20,
        y = 2.53 - 0.49 * t;
      outer.push([0.84 - 0.38 * Math.sin(Math.PI * t), y, 0.428]);
      inner.push([0.84 - 0.19 * Math.sin(Math.PI * t), y, 0.448]);
      if (i) {
        art.triangle(outer[i - 1], outer[i], inner[i], 'ffdc92');
        art.triangle(outer[i - 1], inner[i], inner[i - 1], 'ffe4a7');
      }
    }
    for (const [x, y, k] of [
      [0.92, 2.33, 0.091],
      [-0.78, 1.87, 0.064],
      [0.98, 2.05, 0.048],
    ]) {
      oval(x, y, 0.185, k * 0.3, k, 0.034, 'butter');
      oval(x, y, 0.185, k, k * 0.29, 0.034, 'butter');
    }
  }
  group('face');
  const face =
    sleepy > 0.1
      ? 'doze'
      : snap > 0.2
        ? 'wink'
        : lift > 0.2
          ? 'laugh'
          : pose === 'laugh' || pose === 'listen'
            ? pose
            : wear.face || 'sit';
  for (const s of [-1, 1]) {
    oval(s * 0.49, 1.57, 0.518, 0.104, 0.045, 0.023, 'pink', s * 0.07);
    if (blink || face === 'doze' || face === 'laugh' || (face === 'wink' && s === 1)) {
      const lift = face === 'laugh' ? 0.035 : -0.014;
      line(
        [
          [s * 0.3 - 0.057, 1.72, 0.546],
          [s * 0.3, 1.72 + lift, 0.561],
          [s * 0.3 + 0.047, 1.72, 0.55],
        ],
        0.014,
        'ink',
      );
    } else {
      oval(s * 0.3, 1.73, 0.54, 0.069, 0.081, 0.058, 'ink');
      oval(s * 0.3 - 0.016, 1.754, 0.596, 0.018, 0.018, 0.011, 'ivory');
    }
  }
  if (face === 'puff' || face === 'listen') {
    oval(0.004, 1.613, 0.595, 0.035, 0.029, 0.014, 'toast');
  } else {
    line(
      [
        [-0.077, 1.63, 0.596],
        [-0.038, 1.602, 0.604],
        [0.003, 1.594, 0.606],
        [0.046, 1.604, 0.603],
        [0.079, 1.63, 0.596],
      ],
      0.014,
      'ink',
    );
  }
  if (shape === 'bunny') {
    group('ears');
    for (const s of [-1, 1]) {
      oval(s * 0.32, 2.48, -0.18, 0.126, 0.404, 0.116, head, s * -0.22);
      oval(s * 0.32, 2.56, -0.072, 0.062, 0.24, 0.041, 'pink', s * -0.22);
    }
  }
  if (wear.head) {
    group(wear.head);
    // The brim follows the curved crown and wraps behind it at every azimuth.
    const ring = (rx, rz, y, offset = 0) =>
      Array.from({ length: 33 }, (_v, i) => {
        const a = (i * Math.PI) / 16;
        return [
          -0.12 + rx * Math.cos(a),
          y - 0.062 * Math.cos(a) + offset * Math.sin(a),
          rz * Math.sin(a) - 0.035,
        ];
      });
    const trim = (points, r, c) => line(points, r, c);
    if (wear.head === 'sleepcap') {
      oval(-0.13, 2.42, -0.03, 0.44, 0.22, 0.366, '888bb6', 0.09);
      oval(-0.39, 2.56, -0.035, 0.3, 0.13, 0.21, '999bc4', -0.1);
      oval(-0.61, 2.49, -0.015, 0.15, 0.09, 0.103, '999bc4', 0.59);
      oval(-0.73, 2.39, 0.015, 0.1, 0.1, 0.1, 'cream');
      trim(ring(0.428, 0.34, 2.397), 0.054, 'ivory');
      oval(-0.28, 2.53, 0.27, 0.072, 0.073, 0.023, 'butter');
      oval(-0.249, 2.554, 0.287, 0.057, 0.058, 0.02, '888bb6');
    } else if (wear.head === 'petalclip') {
      rod([-0.72, 2.05, 0.25], [-0.46, 2.22, 0.31], 0.038, 'gold');
      oval(-0.68, 2.13, 0.3, 0.12, 0.055, 0.058, 'leaf', -0.32);
      daisy(-0.52, 2.2, 0.334, 0.155);
      oval(-0.68, 2.1, 0.363, 0.084, 0.081, 0.052, 'pink');
    } else if (wear.head === 'beret') {
      oval(-0.13, 2.39, -0.035, 0.468, 0.135, 0.39, 'a57061', -0.11);
      oval(-0.16, 2.5, -0.039, 0.527, 0.187, 0.429, 'bb8171', -0.13);
      trim(ring(0.456, 0.362, 2.395), 0.031, 'a87361');
      rod([-0.17, 2.65, -0.025], [-0.225, 2.74, -0.014], 0.039, 'toast');
    } else if (wear.head === 'leaf') {
      oval(-0.1, 2.43, -0.03, 0.55, 0.129, 0.425, '7ead87', -0.1);
      oval(-0.13, 2.53, -0.035, 0.421, 0.198, 0.36, 'a7ca93', -0.11);
      line(
        [
          [-0.57, 2.46, 0.11],
          [-0.37, 2.59, 0.21],
          [-0.13, 2.68, 0.15],
          [0.1, 2.66, 0.08],
          [0.28, 2.59, -0.05],
        ],
        0.022,
        '76a878',
      );
      rod([0.19, 2.57, -0.01], [0.34, 2.75, -0.045], 0.035, 'leaf');
    } else {
      // The hull has raised ends, a recessed opening and an ivory sail folded into it.
      const bow = [-0.77, 2.64, 0.015],
        stern = [0.5, 2.59, -0.014];
      const outerL = [-0.51, 2.355, 0.18],
        outerR = [0.24, 2.324, 0.18],
        keel = [-0.12, 2.307, 0.315];
      const lipL = [-0.41, 2.52, 0.297],
        lipR = [0.14, 2.51, 0.306];
      const rearL = [-0.43, 2.53, -0.286],
        rearR = [0.15, 2.52, -0.29],
        well = [-0.12, 2.425, -0.026];
      const sail = [-0.19, 2.83, 0.005],
        sailL = [-0.47, 2.48, 0.025],
        sailR = [0.16, 2.48, 0.015];
      for (const [a, b, c, color] of [
        [bow, rearL, well, 'a8c7cb'],
        [rearL, rearR, well, '84afb9'],
        [rearR, stern, well, 'accbd1'],
        [bow, outerL, lipL, '9bc8d3'],
        [outerL, keel, lipL, '91bcca'],
        [lipL, keel, lipR, 'b9d8de'],
        [lipR, keel, outerR, 'a6cdd7'],
        [lipR, outerR, stern, '9bc4d1'],
        [bow, lipL, well, 'e5d6bb'],
        [lipL, lipR, well, 'f6dec1'],
        [lipR, stern, well, 'dbccb5'],
        [bow, rearL, outerL, 'a3c8ce'],
        [stern, outerR, rearR, 'a0c0c6'],
        [outerL, keel, outerR, '93b4bd'],
        [sailL, sail, well, 'fff0cf'],
        [well, sail, sailR, 'e8c9a1'],
        [sailL, sailR, sail, 'f6e1bf'],
      ]) {
        art.triangle(a, b, c, color);
      }
      line([bow, lipL, lipR, stern], 0.02, 'f8e8c8');
      line([bow, rearL, rearR, stern], 0.017, 'e8d9b9');
      line([sail, well], 0.012, 'd8b992');
      oval(0.12, 2.46, 0.301, 0.027, 0.027, 0.018, 'berry');
    }
  }
  if (pose === 'listen') {
    const a = 0.095,
      c = Math.cos(a),
      s = Math.sin(a);
    for (const p of art.pieces.filter((v) =>
      ['head', 'face', 'weather', 'ears', wear.head].includes(v.part),
    )) {
      const [x, y, z] = p.center;
      p.center = [x * c - (y - 1.24) * s, 1.24 + x * s + (y - 1.24) * c, z];
      if (p.vertices) {
        p.vertices = p.vertices.map(([u, v, w]) => [
          u * c - (v - 1.24) * s,
          1.24 + u * s + (v - 1.24) * c,
          w,
        ]);
      } else {
        p.axes = p.axes.map(([u, v, w]) => [u * c - v * s, u * s + v * c, w]);
      }
    }
  }
  // Keep the shoulders snug beneath the head. Dress, straps and hands share
  // this lower-body transform so the clasp and the back collar travel with it.
  const upper = new Set(['head', 'face', 'weather', 'ears', wear.head]);
  for (const part of art.pieces) {
    const touchId = wardrobeActions[part.part]?.id;
    if (touchId) {
      part.touchId = touchId;
    }
    if (snap && part.part === 'filmcase') {
      part.center[0] -= 0.13 * snap;
      part.center[1] += 0.52 * snap;
      part.center[2] += 0.22 * snap;
    }
    if (sleepy && part.part === 'sleepcap') {
      // Roll around the crown's center so the front brim travels down its surface.
      const a = 0.24 * sleepy,
        c = Math.cos(a),
        s = Math.sin(a);
      const roll = ([x, y, z]) => [x, y * c - z * s, y * s + z * c];
      const [x, y, z] = part.center;
      const moved = roll([x, y - 1.9, z + 0.035]);
      part.center = [x, moved[1] + 1.9 + 0.025 * sleepy, moved[2] - 0.035 + 0.04 * sleepy];
      part.axes = part.axes.map(roll);
    }
    const isHead = upper.has(part.part);
    const scaleX = isHead ? 1 : 1.12,
      scaleY = isHead ? 1 : 0.83,
      delta = isHead ? -0.201 : 0;
    const point = ([x, y, z]) => [x * scaleX, y * scaleY + delta, z];
    part.center = point(part.center);
    if (part.vertices) {
      part.vertices = part.vertices.map(point);
    } else {
      part.axes = part.axes.map(([x, y, z]) => [x * scaleX, y * scaleY, z]);
    }
  }
  return art.pieces;
}
module.exports = { model, sculpt, weather };
