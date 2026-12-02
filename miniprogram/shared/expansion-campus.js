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

module.exports = { TEMPLATES };
