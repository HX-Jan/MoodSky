// Orthographic ray/ellipsoid intersections. The same renderer bakes the transparent
// costume sprites and draws the model from any azimuth in the fitting room.
function render(
  pieces,
  width,
  height,
  {
    angle = 0,
    scale = height / 3.16,
    centerY = 1.45,
    centerX = 0,
    only = '',
    bread = false,
    hitMap,
    pixels = new Uint8ClampedArray(width * height * 4),
    depth = new Float32Array(width * height),
    headDepth = new Float32Array(width * height),
  } = {},
) {
  pixels.fill(0);
  depth.fill(-100);
  headDepth.fill(-100);
  const ca = Math.cos(angle),
    sa = Math.sin(angle),
    pitch = 0.092,
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const sx = bread ? 1.17 : 1,
    sy = bread ? 0.87 : 1;
  function rotate([x, y, z]) {
    const side = x * sx * ca + z * sa,
      front = z * ca - x * sx * sa;
    return [side, y * sy * cp - front * sp, front * cp + y * sy * sp];
  }
  hitMap?.fill(0);
  for (const p of pieces) {
    if (p.vertices) {
      const points = p.vertices
        .map(rotate)
        .map(([x, y, z]) => [
          width / 2 + (x - centerX) * scale,
          height / 2 - (y - centerY) * scale,
          z,
        ]);
      const [a, b, c] = points;
      const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(det) < 0.001) {
        continue;
      }
      const rgb = [0, 2, 4].map((i) => parseInt(p.color.slice(i, i + 2), 16));
      for (
        let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
        y < Math.min(height, Math.ceil(Math.max(a[1], b[1], c[1])));
        y++
      ) {
        for (
          let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
          x < Math.min(width, Math.ceil(Math.max(a[0], b[0], c[0])));
          x++
        ) {
          const u = ((b[1] - c[1]) * (x + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / det;
          const v = ((c[1] - a[1]) * (x + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / det,
            w = 1 - u - v;
          if (Math.min(u, v, w) < 0) {
            continue;
          }
          const z = u * a[2] + v * b[2] + w * c[2],
            i = y * width + x;
          if (z <= depth[i]) {
            continue;
          }
          depth[i] = z;
          if (hitMap) {
            hitMap[i] = p.touchId || 0;
          }
          const offset = 4 * i;
          pixels[offset] = rgb[0];
          pixels[offset + 1] = rgb[1];
          pixels[offset + 2] = rgb[2];
          pixels[offset + 3] = !only || only === p.part ? 255 : 0;
        }
      }
      continue;
    }
    const [cx, cy, cz] = rotate(p.center);
    const axes = p.axes.map(rotate);
    const reachX = Math.hypot(...axes.map((a) => a[0])),
      reachY = Math.hypot(...axes.map((a) => a[1]));
    // Inverse basis by cross products also handles the nonuniform bread shape.
    const [a, b, c] = axes;
    const cross = (u, v) => [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const basis = [cross(b, c), cross(c, a), cross(a, b)];
    const det = basis[0].reduce((sum, v, i) => sum + v * a[i], 0);
    const gram = (i, j) => basis.reduce((sum, v) => sum + v[i] * v[j], 0) / (det * det);
    const xx = gram(0, 0),
      yy = gram(1, 1),
      zz = gram(2, 2),
      xy = gram(0, 1),
      xz = gram(0, 2),
      yz = gram(1, 2);
    const ox = width / 2 + (cx - centerX) * scale,
      oy = height / 2 - (cy - centerY) * scale;
    const left = Math.max(0, Math.floor(ox - reachX * scale)),
      right = Math.min(width, Math.ceil(ox + reachX * scale));
    const top = Math.max(0, Math.floor(oy - reachY * scale)),
      bottom = Math.min(height, Math.ceil(oy + reachY * scale));
    const rgb = [0, 2, 4].map((i) => parseInt(p.color.slice(i, i + 2), 16));
    const visible = !only || only === p.part;
    for (let y = top; y < bottom; y++) {
      const dy = (oy - y - 0.5) / scale;
      for (let x = left; x < right; x++) {
        const dx = (x + 0.5 - ox) / scale;
        const lin = xz * dx + yz * dy,
          disc = lin * lin - zz * (xx * dx * dx + 2 * xy * dx * dy + yy * dy * dy - 1);
        if (disc <= 0) {
          continue;
        }
        const root = Math.sqrt(disc),
          dz = (root - lin) / zz,
          z = cz + dz,
          i = y * width + x;
        const blendHead = p.part === 'head' && headDepth[i] === depth[i] && depth[i] > -99;
        const difference = z - depth[i],
          seam = 0.15;
        if (z <= depth[i] && (!blendHead || difference <= -seam)) {
          continue;
        }
        const mix = blendHead ? Math.max(0, Math.min(1, 0.5 + difference / (2 * seam))) : 1;
        const fused = blendHead
          ? Math.max(z, depth[i]) +
            Math.pow(Math.max(seam - Math.abs(difference), 0), 2) / (4 * seam)
          : z;
        depth[i] = fused;
        if (hitMap) {
          hitMap[i] = p.touchId || 0;
        }
        if (p.part === 'head') {
          headDepth[i] = fused;
        }
        const k = i * 4;
        if (!visible) {
          pixels[k + 3] = 0;
          continue;
        }
        const nx = xx * dx + xy * dy + xz * dz,
          ny = xy * dx + yy * dy + yz * dz;
        const len = 1 / Math.sqrt(nx * nx + ny * ny + root * root);
        const light = Math.max(0, (-0.47 * nx + 0.66 * ny + 0.586 * root) * len);
        const wrap = 0.77 + 0.23 * light + 0.044 * ny * len;
        const highlight =
          7 * Math.pow(Math.max(0, (-0.246 * nx + 0.348 * ny + 0.905 * root) * len), 10);
        pixels[k] = pixels[k] * (1 - mix) + (rgb[0] * wrap + highlight) * mix;
        pixels[k + 1] = pixels[k + 1] * (1 - mix) + (rgb[1] * wrap + highlight) * mix;
        pixels[k + 2] =
          pixels[k + 2] * (1 - mix) + (rgb[2] * wrap + highlight + 3 * (1 - light)) * mix;
        pixels[k + 3] = 255;
      }
    }
  }
  return pixels;
}
module.exports = { render };
