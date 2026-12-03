const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const packRoot = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(packRoot, rel), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

function hexToRgb(hex) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex) {
  const channels = hexToRgb(hex).map((v) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('manifest, tokens, and 3D clay icon assets define all 7 weather emotion codes at v5.0.0', () => {
  const manifest = readJson('manifest.json');
  const tokens = readJson('tokens.json');
  const expectedCodes = [
    'SUNNY',
    'PARTLY_CLOUDY',
    'CLOUDY',
    'RAINY',
    'STORMY',
    'TYPHOON',
    'CUSTOM',
  ];

  assert.equal(manifest.id, 'mood-aura-ui');
  assert.equal(manifest.version, '5.0.0');
  assert.equal(tokens.version, '5.0.0');
  assert.deepEqual(manifest.weatherEmotionCodes, expectedCodes);
  assert.deepEqual(Object.keys(tokens.emotions), expectedCodes);
  assert.ok(
    fs.existsSync(path.join(packRoot, 'assets', 'cloud-sky-bg.jpg')),
    'Missing cloud sky backdrop: assets/cloud-sky-bg.jpg',
  );
  assert.ok(
    fs.existsSync(path.join(packRoot, 'assets', 'mood-cute-display.woff')),
    'Missing cute display font: assets/mood-cute-display.woff',
  );
  assert.ok(
    fs.existsSync(path.join(packRoot, 'assets', 'mood-cute-body.woff')),
    'Missing cute body font: assets/mood-cute-body.woff',
  );

  for (const rel of Object.values(manifest.files)) {
    assert.ok(fs.existsSync(path.join(packRoot, rel)), `Missing pack file: ${rel}`);
  }
  for (const code of expectedCodes) {
    assert.ok(
      fs.existsSync(path.join(packRoot, 'assets', `${code}.png`)),
      `Missing 3D clay icon asset: assets/${code}.png`,
    );
  }
});

test('web CSS and WeChat WXSS preserve parity with tokens.json', () => {
  const tokens = readJson('tokens.json');
  const css = readText('styles/mood-aura.css');
  const wxss = readText('styles/mood-aura.wxss');

  assert.match(css, new RegExp(tokens.colors.skyTop, 'i'));
  assert.match(css, new RegExp(tokens.colors.ctaStart, 'i'));
  assert.match(css, new RegExp(tokens.colors.textPrimary, 'i'));

  assert.match(wxss, new RegExp(tokens.colors.skyTop, 'i'));
  assert.match(wxss, new RegExp(tokens.colors.ctaStart, 'i'));
  assert.match(wxss, new RegExp(tokens.colors.textPrimary, 'i'));

  for (const code of Object.keys(tokens.emotions)) {
    const emotion = tokens.emotions[code];
    assert.match(css, new RegExp(emotion.bg, 'i'), `CSS missing ${code} bg`);
    assert.match(wxss, new RegExp(emotion.bg, 'i'), `WXSS missing ${code} bg`);
    assert.match(wxss, new RegExp(emotion.ink, 'i'), `WXSS missing ${code} ink`);
  }
});

test('all core text, violet CTA, sky header, and emotion pairs pass WCAG AA contrast (>= 4.5:1)', () => {
  const { colors, emotions } = readJson('tokens.json');
  const pairs = [
    ['textPrimary on surface', colors.textPrimary, colors.surface],
    ['textPrimary on canvas', colors.textPrimary, colors.canvas],
    ['textSecondary on surface', colors.textSecondary, colors.surface],
    ['ctaInk on ctaStart', colors.ctaInk, colors.ctaStart],
    ['dockActiveInk on dockActiveStart', colors.dockActiveInk, colors.dockActiveStart],
    ['skyText on skyTop', colors.skyText, colors.skyTop],
    ['brandInk on brandSoft', colors.brandInk, colors.brandSoft],
    ['danger on dangerSoft', colors.danger, colors.dangerSoft],
  ];

  for (const [label, fg, bg] of pairs) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `${label} contrast ${ratio.toFixed(2)} < 4.5`);
  }

  for (const [code, emotion] of Object.entries(emotions)) {
    const ratio = contrastRatio(emotion.ink, emotion.bg);
    assert.ok(ratio >= 4.5, `Emotion ${code} contrast ${ratio.toFixed(2)} < 4.5`);
  }
});

test('WXSS file uses safe Mini Program selectors and rpx sizing', () => {
  const wxss = readText('styles/mood-aura.wxss');
  assert.match(wxss, /^\/\*[\s\S]*page\s*\{/m);
  assert.doesNotMatch(wxss, /:root\s*\{/);
  assert.doesNotMatch(wxss, /\*\s*\{/);
  assert.doesNotMatch(wxss, /font-size:\s*\d+px/);
});

test('local HTML preview loads mood-aura.css and uses custom 3D PNG assets', () => {
  const html = readText('preview/index.html');
  assert.match(html, /\.\.\/styles\/mood-aura\.css/);
  assert.match(html, /\.\.\/assets\//);
  assert.match(html, /今天/);
  assert.match(html, /校园/);
  assert.match(html, /回顾/);
  assert.match(html, /我的/);
  assert.match(html, /天气卡/);
});
