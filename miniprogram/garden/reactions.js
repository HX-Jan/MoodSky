// Each short line is paired with a face and a movement played by the whole dressed doll.
const replies = {
  wardrobe: [
    ['领子平了吗？', 'wink', 'tilt'],
    ['我转过去，你帮我瞧瞧。', 'laugh', 'sway'],
  ],
  shop: [
    ['这儿还能坐一只我。', 'wink', 'peek'],
    ['摆好啦？我瞧瞧。', 'listen', 'tilt'],
  ],
  friends: [
    ['嗯？你的手好暖。', 'wink', 'nuzzle'],
    ['这边也摸摸。', 'laugh', 'tilt'],
  ],
  water: [
    ['唔，鼻尖也湿了。', 'wink', 'tuck'],
    ['还有一滴，给小芽。', 'listen', 'tilt'],
  ],
  wind: [
    ['哎，头顶吹歪了。', 'wink', 'sway'],
    ['呼，又站稳了。', 'laugh', 'settle'],
  ],
  star: [
    ['接住啦。你看！', 'laugh', 'hop'],
    ['藏在手心啦。', 'wink', 'tuck'],
  ],
  umbrella: [
    ['来，伞给你半边。', 'wink', 'shelter'],
    ['嗒。雨落在这边。', 'listen', 'tilt'],
  ],
  flower: [
    ['小芽也想躲雨呀。', 'listen', 'tilt'],
    ['再给它让一点。', 'wink', 'shelter'],
  ],
  window: [
    ['听，雨敲窗了。', 'listen', 'tilt'],
    ['咚。又一滴。', 'wink', 'shelter'],
  ],
  music: [
    ['嘘，风铃还在响。', 'listen', 'tilt'],
    ['叮。像不像？', 'laugh', 'bob'],
  ],
  melody: [
    ['刚才那声，我听见啦。', 'listen', 'tilt'],
    ['下一拍轮到我？', 'wink', 'bob'],
  ],
  hide: [
    ['你怎么找到我的？', 'wink', 'peek'],
    ['嘘，下回别说。', 'laugh', 'tuck'],
  ],
  clay: [
    ['哎哟，软的。', 'wink', 'squish'],
    ['看，又圆回来了。', 'laugh', 'settle'],
  ],
  bunny: [
    ['耳朵尖儿怕痒。', 'wink', 'squish'],
    ['这只是不是歪啦？', 'listen', 'tilt'],
  ],
  bread: [
    ['轻点，我要扁啦。', 'wink', 'squish'],
    ['嘿，又弹回来了。', 'laugh', 'settle'],
  ],
  photo: [
    ['拍这边，好看。', 'wink', 'pose'],
    ['我这回睁着眼。', 'laugh', 'tilt'],
  ],
  island: [
    ['过来坐，草软软的。', 'wink', 'settle'],
    ['有风。你也晃一下？', 'laugh', 'sway'],
  ],
  result: [
    ['拼上啦，击掌！', 'laugh', 'hop'],
    ['啪。再来一下。', 'wink', 'bob'],
  ],
  breeze: [
    ['风通啦！', 'laugh', 'sway'],
    ['我都被吹起来了。', 'wink', 'hop'],
  ],
};

function reactionFor(data, turn) {
  let scene = data.screen;
  if (scene === 'island') {
    scene = ['closet', 'music', 'photo', 'island'][data.roomIndex];
  }
  if (scene === 'closet') {
    const first = data.save.wear.head === 'boat' ? '我的小船歪了吗？' : '摸摸这边的云。';
    return { line: turn ? '嘿，另一边也要。' : first, pose: turn ? 'laugh' : 'wink', motion: '' };
  }
  if (data.screen === 'friends') {
    scene = data.careTakes?.[0]?.action || scene;
  } else if (data.screen === 'umbrella') {
    scene = ['flower', 'umbrella', 'window'][data.rainPos] || scene;
  } else if (data.screen === 'music' && (data.notes?.length || data.playing)) {
    scene = 'melody';
  } else if (data.screen === 'clay' && data.clayShape !== 'round') {
    scene = data.clayShape;
  } else if (data.screen === 'result' && data.result?.kind === 'wind') {
    scene = 'breeze';
  }
  const beat = replies[scene]?.[turn];
  if (beat) {
    const [line, pose, motion] = beat;
    return { line, pose, motion };
  }
  return null;
}
module.exports = { reactionFor };
