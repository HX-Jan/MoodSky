const scenes = [
  ['sun', '晴光', '☀'],
  ['cloud', '云海', '☁'],
  ['rain', '细雨', '☂'],
  ['dusk', '晚霞', '◒'],
  ['night', '星夜', '✦'],
].map(([id, name, icon]) => ({ id, name, icon }));

const items = [
  ['pinwheel', '纸风车', '✣', 0],
  ['chime', '铜风铃', '♬', 3],
  ['sprout', '露水芽', '❧', 3],
  ['telescope', '观星镜', '⚲', 5],
  ['prism', '小棱镜', '◇', 4],
  ['lantern', '云灯', '♜', 4],
  ['vane', '风向标', '⚑', 5],
  ['flower', '星瓣花', '✿', 4],
  ['moon', '月牙石', '☾', 5],
].map(([id, name, icon, cost]) => ({ id, name, icon, cost }));

const stamps = [
  ['sun', '晴空', '温室打开天窗，阳光落在第一片叶子上。'],
  ['bridge', '云桥', '两团云之间，架起了一座木桥。'],
  ['rain', '雨滴花', '雨滴滚过叶尖，落进花心。'],
  ['star', '星夜', '四颗星连成了小云的轮廓。'],
  ['rainbow', '彩虹窗', '棱镜把一束光分成几道颜色。'],
  ['bell', '风铃坡', '铃舌碰了碰铜边，风从山坡上经过。'],
].map(([id, name, story]) => ({ id, kind: 'puzzle', name, story }));

// Cell numbers run from 0 to 15 in reading order. Each trail starts at the west
// edge and ends at the east edge. Tiles outside the path are garden rocks.
const winds = [
  ['温室晨风', [4, 5, 6, 7]],
  ['月牙湾', [8, 9, 5, 6, 7]],
  ['叶尖小径', [4, 5, 9, 10, 6, 7]],
  ['山谷回声', [0, 1, 5, 9, 10, 11]],
  ['暮色渡口', [12, 13, 9, 5, 6, 10, 11]],
  ['风铃回廊', [8, 4, 5, 1, 2, 6, 10, 11]],
  ['溪畔折径', [0, 4, 8, 9, 5, 6, 2, 3]],
  ['去往云顶', [12, 8, 4, 5, 9, 13, 14, 10, 6, 7]],
].map(([name, path], i) => ({
  id: 'wind' + (i + 1),
  kind: 'wind',
  name,
  path,
  story: '风沿着「' + name + '」的路线抵达了温室。',
}));
const levels = [...stamps, ...winds];
const getLevel = (id) => levels.find((level) => level.id === id);
module.exports = { scenes, items, stamps, winds, levels, getLevel };
