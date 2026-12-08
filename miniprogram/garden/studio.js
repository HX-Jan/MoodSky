const { scenes, items } = require('./catalogue');
const { localDateKey, isDateKey } = require('./game');
const clothes = [
  ['denim', 'body', '口袋背带裤', '小口袋里有颗扣子。'],
  ['slicker', 'body', '柠檬雨衣', '下雨也能出门。'],
  ['sailor', 'body', '海盐水手衫', '领口系好了。'],
  ['berry', 'body', '草莓围裙', '摘草莓去。'],
  ['blossomdress', 'body', '杏桃花瓣裙', '裙边开了一圈花。'],
  ['tidedress', 'body', '海盐百褶裙', '转一下，白边也跟着转。'],
  ['sleepcap', 'head', '月牙睡帽', '绒球垂在耳朵旁。'],
  ['cardigan', 'body', '抹茶开衫', '扣好两颗木扣。'],
  ['stardust', 'body', '晚安星星衫', '兜里缝着一颗星。'],
  ['petalclip', 'head', '杏花发夹', '夹在云卷边上。'],
  ['daisychain', 'neck', '雏菊花领', '花瓣绕了一小圈。'],
  ['filmcase', 'side', '奶油小相机', '咔嚓，拍到你啦。'],
  ['beret', 'head', '栗子贝雷帽', '帽子歪一点。'],
  ['bouquet', 'side', '雏菊花束', '刚从花圃回来。'],
  ['leaf', 'head', '叶子雨帽', '帽檐，抬一点。'],
  ['boat', 'head', '折纸船帽', '让伞沿的水滴到小芽上。'],
  ['scarf', 'neck', '格子方巾', '风来了。'],
  ['bow', 'neck', '风铃领结', '把自己敲的小曲挂在风铃上。'],
  ['bag', 'side', '邮差小挎包', '信装好了。'],
  ['lamp', 'side', '星星灯笼', '拼好「星夜」那幅天空。'],
].map(([id, slot, name, tip]) => ({ id, slot, name, tip }));
const looks = [
  {
    id: 'picnic',
    name: '杏花野餐',
    line: '给你留了一朵。',
    wear: { body: 'blossomdress', head: 'petalclip', neck: 'daisychain', side: 'bouquet' },
  },
  {
    id: 'seaside',
    name: '海边来信',
    line: '等浪过来，帮我拍一张。',
    wear: { body: 'tidedress', head: 'beret', neck: '', side: 'filmcase' },
  },
  {
    id: 'bedtime',
    name: '月亮晚安',
    line: '再陪我数一颗星。',
    wear: { body: 'stardust', head: 'sleepcap', neck: '', side: '' },
  },
];
const faces = [
  ['sit', '微微笑'],
  ['laugh', '笑弯眼'],
  ['wink', '眨眨眼'],
  ['doze', '打瞌睡'],
  ['puff', '鼓鼓脸'],
].map(([id, name]) => ({ id, name }));
const shapes = ['round', 'bread', 'bunny'];
const poses = ['sit', 'listen', 'laugh'];
const places = ['花圃', '树下', '窗边'];
const emptyWear = () => ({ head: '', neck: '', side: '', body: '', face: 'sit' });
function additions() {
  return {
    wear: emptyWear(),
    hangers: [null, null],
    sprouted: false,
    tune: null,
    shape: 'round',
    strip: null,
  };
}
function unlocked(save, id) {
  if (id === 'boat') {
    return save.sprouted;
  }
  if (id === 'bow') {
    return !!save.tune;
  }
  if (id === 'lamp') {
    return save.cleared.includes('star');
  }
  return clothes.some((item) => item.id === id);
}
function validWear(w, save) {
  const slots = ['head', 'neck', 'side'];
  if (save.version === 3) {
    slots.push('body');
    if (!faces.some((f) => f.id === w?.face)) {
      return false;
    }
  }
  return (
    !!w &&
    Object.keys(w).length === slots.length + (save.version === 3 ? 1 : 0) &&
    slots.every(
      (slot) =>
        w[slot] === '' ||
        clothes.some((c) => c.slot === slot && c.id === w[slot] && unlocked(save, c.id)),
    )
  );
}
const validNotes = (notes) =>
  Array.isArray(notes) && notes.length === 3 && notes.every((n) => [0, 1, 2].includes(n));
function answer(notes) {
  if (!validNotes(notes)) {
    throw new Error('先敲满三声。');
  }
  const [a, b, c] = notes;
  if (a < b && b < c) {
    return [c, b, a];
  }
  if (a === b && b === c) {
    return notes.slice();
  }
  return [a, (b + 1) % 3, c];
}
function frame(save, pose, spot, date = localDateKey()) {
  return {
    scene: save.scene,
    shape: save.shape,
    wear: { ...save.wear },
    props: save.slots.slice(),
    pose,
    spot,
    date,
  };
}
function validFrame(f, s) {
  return (
    f &&
    (f.date === undefined || isDateKey(f.date)) &&
    scenes.some((v) => f.scene === v.id) &&
    shapes.includes(f.shape) &&
    validWear(f.wear, s) &&
    poses.includes(f.pose) &&
    [0, 1, 2].includes(f.spot) &&
    Array.isArray(f.props) &&
    f.props.length === 3 &&
    f.props.every((id) => id === null || s.owned.includes(id))
  );
}
function validStudio(s) {
  return (
    s.owned.includes('pinwheel') &&
    typeof s.sprouted === 'boolean' &&
    (s.tune === null || validNotes(s.tune)) &&
    shapes.includes(s.shape) &&
    validWear(s.wear, s) &&
    Array.isArray(s.hangers) &&
    s.hangers.length === 2 &&
    s.hangers.every((w) => w === null || validWear(w, s)) &&
    (s.strip === null ||
      (Array.isArray(s.strip) && s.strip.length === 3 && s.strip.every((f) => validFrame(f, s))))
  );
}
const hideDefaults = [
  ['pot', '花盆', '盆边飞起一只蝴蝶。'],
  ['tree', '树冠', '一片叶子落在你手里。'],
  ['curtain', '窗帘', '风把帘子翻了个面。'],
];
function hidingPlaces(slots) {
  return hideDefaults.map(([key, label, miss], i) => {
    const prop = items.find((item) => item.id === slots[i]);
    return {
      icon: prop?.id || key,
      label: prop?.name || label,
      miss: prop ? '摆件晃了晃，后面只有风。' : miss,
    };
  });
}
function chooseHide(previous, random = Math.random) {
  const choices = [0, 1, 2].filter((i) => i !== previous);
  return choices[Math.floor(random() * choices.length)];
}
function clue(wear) {
  const id = wear.head || wear.neck || wear.side || wear.body;
  return clothes.find((c) => c.id === id) || { id: 'tuft', name: '小云的一角' };
}
module.exports = {
  clothes,
  looks,
  faces,
  shapes,
  poses,
  places,
  additions,
  unlocked,
  validStudio,
  answer,
  frame,
  hidingPlaces,
  chooseHide,
  clue,
};
