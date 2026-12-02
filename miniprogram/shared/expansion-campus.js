const { PLACES } = require('./campus-checkins');

const TEMPLATES = [
  ['walk', '课间散步', 15, [2]],
  ['read', '安静阅读', 15, [1]],
  ['rest', '户外短休', 10, [3]],
  ['route', '校园漫步路线', 25, [3, 2, 0]],
  ['rain', '找个地方坐坐', 15, [4]],
].map(([id, title, duration, indexes]) => ({
  id,
  title,
  duration,
  nodes: indexes.map((index) => {
    const { placeId, ...details } = PLACES[index];
    return { id: placeId, ...details };
  }),
}));

const CAMPUS_DURATION_RANGES = Object.freeze([
  { label: '全部时长' },
  { label: '5–15 分钟', min: 5, max: 15 },
  { label: '15–30 分钟', min: 16, max: 30 },
  { label: '30–45 分钟', min: 31, max: 45 },
  { label: '45–60 分钟', min: 46, max: 60 },
  { label: '超过 1 小时', min: 61, max: Infinity },
]);

function filterCampusCatalogue(routes, publications, query, rangeIndex) {
  const keywords = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const range = CAMPUS_DURATION_RANGES[rangeIndex] || CAMPUS_DURATION_RANGES[0];
  function matches(duration, fields) {
    if (range.min !== undefined && !(duration >= range.min && duration <= range.max)) {
      return false;
    }
    const searchable = fields.filter(Boolean).join(' ').toLowerCase();
    return keywords.every((word) => searchable.includes(word));
  }
  return {
    routes: routes.filter(({ title, duration, nodes }) =>
      matches(duration, [
        title,
        ...nodes.flatMap(({ name, tag, description, directions, visitNote }) => [
          name,
          tag,
          description,
          directions,
          visitNote,
        ]),
      ]),
    ),
    publications: publications.filter(({ place, tags, description, tip, duration }) =>
      matches(duration, [place, ...tags, description, tip]),
    ),
  };
}

module.exports = { TEMPLATES, CAMPUS_DURATION_RANGES, filterCampusCatalogue };
