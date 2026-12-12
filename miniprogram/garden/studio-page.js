const { vibrateLight } = require('../modules/system/haptics');
const { syncLeaveGuard } = require('../modules/system/leave-guard');
const { items } = require('./catalogue');
const { buy, place } = require('./store');
const {
  clothes,
  looks,
  faces,
  unlocked,
  frame,
  answer,
  chooseHide,
  hidingPlaces,
  clue,
  shapes,
  poses,
  places,
} = require('./studio');
const photoTickMs = 950;
const shutterMs = 240;
function showStudioNotice(title, content) {
  const fallback = () => wx.showToast?.({ title, icon: 'none' });
  if (typeof wx.showModal === 'function') {
    wx.showModal({ title, content, showCancel: false, confirmText: '知道了', fail: fallback });
  } else {
    fallback();
  }
}
function propShortfall(prop, dew) {
  return `兑换「${prop.name}」需要 ${prop.cost} 颗露珠，当前有 ${dew} 颗，还差 ${prop.cost - dew} 颗。`;
}
const pitchNames = ['低', '中', '高'];
const labelNotes = (notes) => notes.map((n) => pitchNames[n]).join(' · ');
const features = [
  ['umbrella', '一起撑伞', 'umbrella'],
  ['music', '敲风铃', 'chime'],
  ['hide', '躲猫猫', 'pot'],
  ['clay', '捏小云', 'clay'],
  ['photo', '拍大头贴', 'camera'],
].map(([screen, name, icon]) => ({ screen, name, icon }));
const closetTabs = [
  ['looks', '搭一身'],
  ['body', '衣裙'],
  ['head', '头饰'],
  ['neck', '领饰'],
  ['side', '随身'],
  ['face', '表情'],
].map(([id, name]) => ({ id, name }));
const initialView = {
  closetTab: 'looks',
  careTakes: [{ id: 0, action: '' }],
  fitting: null,
  changedWear: false,
  draftSlots: [],
  pick: '',
  dest: -1,
  shopTab: 'owned',
  selectedProp: null,
  selectedOwned: false,
  canRemove: false,
  skyMenu: false,
  closetExit: false,
  hangerMode: false,
  rainCursor: 0,
  drops: 0,
  activePitch: -1,
  rainPos: 1,
  notes: [],
  playedNotes: [],
  replyNotes: [],
  bellStroke: [0],
  beat: -1,
  playing: false,
  replacing: false,
  hideAt: -1,
  found: false,
  searched: [],
  clayShape: 'round',
  pulls: 0,
  photoSpot: 1,
  photoPose: 'sit',
  frames: [],
  shooting: false,
  countdown: 0,
  shutterFlash: false,
  previewPhoto: null,
  wallShortcut: false,
};
function options(save) {
  return {
    faces,
    looks,
    closetTabs,
    closet: clothes.map((c) => ({ ...c, ready: unlocked(save, c.id) })),
    hiding: hidingPlaces(save.slots),
    hideClue: clue(save.wear),
    hasBell: save.slots.includes('chime'),
    ownsBell: save.owned.includes('chime'),
    savedScore: save.tune ? labelNotes(save.tune) : '',
    features,
    places,
    pitchNames,
    beats: [0, 1, 2],
  };
}
function previewPlacement(save, pick, dest) {
  const slots = save.slots.slice();
  if (pick && dest >= 0) {
    const old = slots.indexOf(pick);
    if (old >= 0) {
      slots[old] = null;
    }
    slots[dest] = pick;
  }
  return slots;
}
const methods = {
  greetInStudio() {
    const { screen, found, shooting } = this.data;
    if (!this.current() || this._studioDragged || shooting || (screen === 'hide' && !found)) {
      return;
    }
    this.showCloudGreeting();
  },
  syncPhotoLeaveGuard() {
    const unmounted =
      this.data.screen === 'photo' && this.data.frames.length === 3 && !this.data.shooting;
    if (typeof wx !== 'undefined') {
      syncLeaveGuard(this, wx, unmounted ? '这组三张照片还没挂上墙，确定离开吗？' : '');
    }
  },
  stopStudio() {
    if (this._leaveGuardMessage && typeof wx !== 'undefined') {
      syncLeaveGuard(this, wx, '');
    }
    this._greetingTurn = 0;
    this._studioDragged = false;
    this.closeFold?.();
    this._visit = (this._visit || 0) + 1;
    clearTimeout(this._dripTimer);
    clearTimeout(this._photoTimer);
    clearTimeout(this._beatTimer);
    this._beatTimer = null;
    clearTimeout(this._tapTimer);
    this._studioAudio?.forEach((audio) => audio?.destroy());
    this._studioAudio = null;
    this._photoExit = null;
    this._clayTouch = null;
    this._rainTouch = null;
    this.stopGardenFeedback();
    this.setData({
      countdown: 0,
      shutterFlash: false,
      previewPhoto: null,
      shooting: false,
      playing: false,
      beat: -1,
      activePitch: -1,
    });
  },
  openStudio(screen) {
    if (!this.current() || this.data.folding) {
      return;
    }
    this.stopStudio();
    const save = this.data.save;
    const prior = this.data.hideAt;
    this.setData({
      ...initialView,
      screen,
      notice: '',
      effect: '',
      fitting: { ...save.wear },
      draftSlots: save.slots.slice(),
      clayShape: save.shape,
      hideAt: screen === 'hide' ? chooseHide(prior) : -1,
    });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  studioNav(e) {
    this.openStudio(e.currentTarget.dataset.screen);
  },
  gardenHome() {
    if (!this.current()) {
      return;
    }
    if (this.data.screen === 'wardrobe' && this.data.changedWear) {
      this.setData({ closetExit: true });
      return;
    }
    if (this.data.screen === 'photo' && this.data.frames.length === 3 && !this.data.shooting) {
      if (this._photoExit) {
        return;
      }
      const confirmation = {};
      this._photoExit = confirmation;
      const release = () => {
        if (this._photoExit === confirmation) {
          this._photoExit = null;
        }
      };
      try {
        wx.showModal({
          title: '照片还没挂上墙',
          content: '现在返回，这组三张照片就会丢失。',
          cancelText: '继续留在这',
          confirmText: '返回',
          success: ({ confirm }) => {
            if (confirm && this._photoExit === confirmation) {
              this.exitStudio();
            }
            release();
          },
          fail: release,
          complete: release,
        });
      } catch (_error) {
        release();
      }
      return;
    }
    this.exitStudio();
  },
  exitStudio() {
    if (this._fromRack && this.data.screen === 'wardrobe') {
      this.leave();
      return;
    }
    this.openStudio('island');
  },
  toggleSky() {
    if (this.current()) {
      this.setData({ skyMenu: !this.data.skyMenu });
    }
  },

  closetSection(e) {
    const id = e.currentTarget.dataset.id;
    if (this.current() && closetTabs.some((tab) => tab.id === id)) {
      this.setData({ closetTab: id, notice: '' });
    }
  },
  tryLook(e) {
    const look = looks.find((item) => item.id === e.currentTarget.dataset.id);
    if (!this.current() || this.data.screen !== 'wardrobe' || !look) {
      return;
    }
    const locked = clothes.filter(
      ({ id }) => Object.values(look.wear).includes(id) && !unlocked(this.data.save, id),
    );
    if (locked.length) {
      this.setData({
        notice:
          '这套还差' +
          locked.map(({ name }) => '「' + name + '」').join('、') +
          '。到对应衣柜分类查看解锁条件。',
      });
      return;
    }
    this.previewWear({ ...this.data.fitting, ...look.wear }, '小云说：“' + look.line + '”');
  },
  tryFace(e) {
    const face = e.currentTarget.dataset.id;
    if (this.current() && faces.some((item) => item.id === face)) {
      this.previewWear({ ...this.data.fitting, face });
    }
  },
  previewWear(fitting, notice = '') {
    this.clearCloudGreeting();
    this.setData({
      fitting,
      changedWear: Object.keys(fitting).some((k) => fitting[k] !== this.data.save.wear[k]),
      notice,
    });
  },
  wearItem(e) {
    if (!this.current()) {
      return;
    }
    const c = clothes.find((x) => x.id === e.currentTarget.dataset.id);
    if (!c) {
      return;
    }
    if (!unlocked(this.data.save, c.id)) {
      this.setData({ notice: c.tip });
      showStudioNotice('还没解锁', c.tip);
      return;
    }
    const next = { ...this.data.fitting, [c.slot]: this.data.fitting[c.slot] === c.id ? '' : c.id };
    this.previewWear(next, next[c.slot] ? '' : '放回衣架了。');
  },
  restoreWear() {
    if (this.current()) {
      this.setData({ fitting: { ...this.data.save.wear }, changedWear: false, notice: '' });
    }
  },
  saveWear() {
    if (
      this.change((s) => {
        s.wear = { ...this.data.fitting };
      })
    ) {
      this.exitStudio();
    }
  },
  toggleHangers() {
    if (this.current()) {
      this.setData({ hangerMode: !this.data.hangerMode, notice: '' });
    }
  },
  hanger(e) {
    if (!this.current()) {
      return;
    }
    const i = Number(e.currentTarget.dataset.i);
    if (this.data.hangerMode) {
      this.change(
        (s) => {
          s.hangers[i] = { ...this.data.fitting };
        },
        { hangerMode: false, notice: '这身挂好了。' },
      );
    } else if (this.data.save.hangers[i]) {
      this.previewWear({ ...this.data.save.hangers[i] }, '要穿这身出门吗？');
    }
  },
  shopSection(e) {
    if (this.current()) {
      this.setData({
        shopTab: e.currentTarget.dataset.tab,
        pick: '',
        selectedProp: null,
        dest: -1,
        draftSlots: this.data.save.slots.slice(),
        notice: '',
      });
    }
  },
  pickProp(e) {
    if (!this.current()) {
      return;
    }
    const pick = e.currentTarget.dataset.id,
      selectedProp = items.find((v) => v.id === pick);
    if (!selectedProp) {
      return;
    }
    const { save } = this.data;
    const selectedOwned = save.owned.includes(pick);
    this.setData({
      pick,
      selectedProp,
      selectedOwned,
      canRemove: this.data.save.slots.includes(pick),
      dest: -1,
      draftSlots: this.data.save.slots.slice(),
      notice:
        !selectedOwned && save.dew < selectedProp.cost
          ? propShortfall(selectedProp, save.dew)
          : '点个位置，看看放这儿好不好。',
    });
  },
  spot(e) {
    if (!this.current()) {
      return;
    }
    const dest = Number(e.currentTarget.dataset.i),
      s = this.data.save;
    if (!this.data.pick) {
      const id = s.slots[dest];
      if (id) {
        this.pickProp({ currentTarget: { dataset: { id } } });
      }
      return;
    }
    const other = items.find((v) => v.id === s.slots[dest] && v.id !== this.data.pick);
    this.setData({
      dest,
      draftSlots: previewPlacement(s, this.data.pick, dest),
      notice: other ? other.name + '会回到箱子里。' : '试摆中，喜欢就放这儿。',
    });
  },
  commitProp() {
    const { pick, dest, save, selectedProp } = this.data;
    if (!this.current() || !selectedProp) {
      return;
    }
    if (!save.owned.includes(pick) && save.dew < selectedProp.cost) {
      const notice = propShortfall(selectedProp, save.dew);
      this.setData({ notice });
      showStudioNotice('露珠不够', notice + '去每日签到或通关小游戏可以收集露珠。');
      return;
    }
    if (dest < 0) {
      const notice = '先选一个摆放位置。';
      this.setData({ notice });
      wx.showToast?.({ title: notice, icon: 'none' });
      return;
    }
    const slots = previewPlacement(save, pick, dest);
    this.change(
      (s) => {
        if (!s.owned.includes(pick)) {
          buy(s, pick);
        }
        place(s, pick, dest);
      },
      {
        pick: '',
        selectedProp: null,
        dest: -1,
        shopTab: 'owned',
        draftSlots: slots,
        notice: '就放这儿了。',
      },
    );
  },
  removeProp() {
    const { save, pick } = this.data;
    if (!this.current() || !pick || !save.slots.includes(pick)) {
      return;
    }
    const slots = save.slots.map((id) => (id === pick ? null : id));
    this.change(
      (s) => {
        s.slots = slots;
      },
      { draftSlots: slots, selectedProp: null, pick: '', dest: -1, notice: '收好啦。' },
    );
  },
  quickBell() {
    if (this.current() && !this.data.folding) {
      this.openStudio('shop');
      this.setData({ shopTab: this.data.ownsBell ? 'owned' : 'market' });
      this.pickProp({ currentTarget: { dataset: { id: 'chime' } } });
    }
  },
  useProp(e) {
    if (!this.current() || this.data.folding) {
      return;
    }
    const id = e.currentTarget.dataset.id;
    if (id === 'chime' || id === 'pinwheel') {
      this.openStudio(id === 'chime' ? 'music' : 'umbrella');
      if (id === 'chime' && this.data.save.tune) {
        this.replayTune();
      }
    } else {
      this.openStudio('shop');
      this.pickProp(e);
    }
  },
  moveUmbrella(e) {
    if (!this.current() || this.data.screen !== 'umbrella') {
      return;
    }
    clearTimeout(this._dripTimer);
    const pos = Number(e.currentTarget.dataset.i);
    const view = {
      rainPos: pos,
      notice: ['它也喝到了。', '借我半边。', '窗上多了个小圆圈。'][pos],
    };
    if (pos === 0 && !this.data.save.sprouted) {
      this.change(
        (s) => {
          s.sprouted = true;
        },
        { ...view, notice: '小芽抬头了。窗台上多了一顶折纸船帽。' },
      );
    } else {
      this.setData(view);
    }
    if (pos === 2 && this.data.hasBell && this.data.save.tune) {
      const visit = this._visit;
      const drip = (count) => {
        if (visit !== this._visit || !this.current() || this.data.rainPos !== 2) {
          return;
        }
        this.setData({ drops: count });
        if (count === 3) {
          this.replayTune();
        } else {
          this._dripTimer = setTimeout(() => drip(count + 1), 380);
        }
      };
      drip(1);
    }
  },
  rainStart(e) {
    if (!this.current()) {
      return;
    }
    this._studioDragged = false;
    const touch = { rect: null, startX: e.touches[0]?.clientX };
    this._rainTouch = touch;
    wx.createSelectorQuery()
      .in(this)
      .select('#rain-stage')
      .boundingClientRect((rect) => {
        if (this._rainTouch === touch) {
          touch.rect = rect;
        }
      })
      .exec();
  },
  rainMove(e) {
    const rect = this._rainTouch?.rect;
    const x = e.touches?.[0]?.clientX;
    if (Math.abs(x - this._rainTouch?.startX) >= 6) {
      this._studioDragged = true;
    }
    if (this._studioDragged && rect?.width && Number.isFinite(x) && this.current()) {
      this.setData({
        rainCursor: Math.max(17, Math.min(83, (100 * (x - rect.left)) / rect.width)),
      });
    }
  },
  rainCancel() {
    this._studioDragged = true;
    this._rainTouch = null;
    this.setData({ rainCursor: 0 });
  },
  rainDrag(e) {
    if (!this._rainTouch || !this.current()) {
      return;
    }
    const x = e.changedTouches?.[0]?.clientX;
    this._studioDragged = this._studioDragged || Math.abs(x - this._rainTouch.startX) >= 6;
    this._rainTouch = null;
    this.setData({ rainCursor: 0 });
    if (!this._studioDragged || !Number.isFinite(x)) {
      return;
    }
    const visit = this._visit;
    wx.createSelectorQuery()
      .in(this)
      .select('#rain-stage')
      .boundingClientRect((r) => {
        if (r && this._visit === visit && this.current() && this.data.screen === 'umbrella') {
          const i = Math.max(0, Math.min(2, Math.floor((3 * (x - r.left)) / r.width)));
          this.moveUmbrella({ currentTarget: { dataset: { i } } });
        }
      })
      .exec();
  },
  tone(n) {
    if (
      !this.data.save.sound ||
      !Number.isInteger(n) ||
      n < 0 ||
      n >= pitchNames.length ||
      typeof wx.createInnerAudioContext !== 'function'
    ) {
      return;
    }
    const pool = this._studioAudio || (this._studioAudio = []);
    if (pool[n]) {
      pool[n].seek(0);
    } else {
      const audio = wx.createInnerAudioContext();
      pool[n] = audio;
      audio.onError(() => {
        if (this._studioAudio === pool && this.current() && this.data.screen === 'music') {
          this.setData({ notice: '声音没响，跟着亮起的音符也能玩。' });
        }
      });
      audio.src = '/garden/assets/studio/note-' + n + '.wav';
    }
    pool[n].play();
  },
  strikeBell(n, view) {
    this.tone(n);
    vibrateLight(typeof wx === 'undefined' ? null : wx, {
      quiet: Boolean(this.data.save?.quiet),
    });
    this.setData({ ...view, activePitch: n, bellStroke: [this.data.bellStroke[0] + 1] });
  },
  tapNote(e) {
    if (!this.current() || this.data.playing || this.data.notes.length === 3) {
      return;
    }
    const n = Number(e.currentTarget.dataset.i),
      notes = [...this.data.notes, n];
    clearTimeout(this._tapTimer);
    this.strikeBell(n, {
      notes,
      playedNotes: [],
      replyNotes: [],
      notice: '',
      replacing: false,
    });
    this._tapTimer = setTimeout(() => this.setData({ activePitch: -1 }), 480);
  },
  undoNote(e) {
    if (!this.current() || this.data.playing) {
      return;
    }
    const notes = e.currentTarget.dataset.all ? [] : this.data.notes.slice(0, -1);
    this.setData({
      notes,
      playedNotes: [],
      replyNotes: [],
      activePitch: -1,
      replacing: false,
      notice: '',
    });
  },
  playPhrase(notes) {
    if (!this.current() || !notes || this.data.playing) {
      return;
    }
    const showScore = this.data.screen === 'music';
    if (!showScore && !this.data.save.sound) {
      return;
    }
    const reply = answer(notes),
      sequence = [...notes, ...reply];
    clearTimeout(this._tapTimer);
    if (showScore) {
      this.setData({ playedNotes: notes.slice(), replyNotes: reply, playing: true, notice: '' });
    } else if (this._beatTimer) {
      return;
    }
    const visit = this._visit;
    const play = (i) => {
      if (visit !== this._visit || !this.current()) {
        return;
      }
      if (i === 6) {
        this._beatTimer = null;
        if (showScore) {
          this.setData({ playing: false, beat: -1, activePitch: -1 });
        }
        return;
      }
      if (showScore) {
        this.strikeBell(sequence[i], { beat: i });
      } else {
        this.tone(sequence[i]);
      }
      const sustain = i === 5 && new Set(notes).size === 1;
      this._beatTimer = setTimeout(() => play(i + 1), i === 2 || sustain ? 640 : 380);
    };
    play(0);
  },
  echoNotes() {
    if (this.data.notes.length === 3) {
      this.playPhrase(this.data.notes);
    }
  },
  replayTune() {
    this.playPhrase(this.data.save.tune);
  },
  keepTune() {
    const { notes, save, hasBell, replacing } = this.data;
    if (!this.current() || !hasBell || notes.length !== 3) {
      return;
    }
    if (save.tune && !replacing && save.tune.some((n, i) => n !== notes[i])) {
      this.setData({ replacing: true, notice: '换掉风铃上的旧曲子吗？' });
      return;
    }
    this.change(
      (s) => {
        s.tune = notes.slice();
      },
      { replacing: false, notice: save.tune ? '风铃记住了。' : '风铃领结已放进衣柜。' },
    );
  },
  keepOld() {
    if (this.current()) {
      this.setData({ replacing: false, notice: '旧曲子还挂着。' });
    }
  },
  findCloud(e) {
    if (!this.current()) {
      return;
    }
    const i = Number(e.currentTarget.dataset.i);
    if (this.data.found) {
      if (i === this.data.hideAt) {
        this.greetInStudio();
      }
      return;
    }
    if (i === this.data.hideAt) {
      this.setData({
        found: true,
        notice: this.data.save.wear.head ? '下回摘帽子再藏。' : '怎么连这儿都找得到？',
      });
      return;
    }
    this.setData({
      searched: [...new Set([...this.data.searched, i])],
      notice: this.data.hiding[i].miss,
    });
  },
  shapePick(e) {
    if (this.current() && shapes.includes(e.currentTarget.dataset.shape)) {
      this.setData({ clayShape: e.currentTarget.dataset.shape, pulls: 0, notice: '' });
    }
  },
  clayStart(e) {
    if (!this.current()) {
      return;
    }
    const t = e.touches || [];
    this._studioDragged = t.length > 1;
    if (t.length) {
      this._clayTouch = {
        x: t[0].clientX,
        y: t[0].clientY,
        span: t.length > 1 ? Math.abs(t[1].clientX - t[0].clientX) : 0,
      };
    }
  },
  clayMove(e) {
    const g = this._clayTouch,
      t = e.touches || [];
    if (!g || !this.current()) {
      return;
    }
    if (t.length > 1 || (t[0] && Math.hypot(t[0].clientX - g.x, t[0].clientY - g.y) >= 6)) {
      this._studioDragged = true;
    }
    if (t.length > 1 && Math.abs(t[1].clientX - t[0].clientX) > g.span + 14) {
      this.setData({ clayShape: 'bread', pulls: 0, notice: '再拉，就要变法棍啦。' });
      this._clayTouch = null;
    }
  },
  clayEnd(e) {
    const g = this._clayTouch,
      t = e.changedTouches?.[0];
    this._clayTouch = null;
    if (g && t && Math.hypot(t.clientX - g.x, t.clientY - g.y) >= 6) {
      this._studioDragged = true;
    }
    if (!g || !t || !this.current() || g.y - t.clientY < 15) {
      return;
    }
    const pulls = this.data.pulls + 1;
    this.setData({
      clayShape: pulls >= 2 ? 'bunny' : this.data.clayShape,
      pulls: pulls >= 2 ? 0 : pulls,
      notice: pulls >= 2 ? '有一只耳朵歪了。' : '还有一边，再揪一下。',
    });
  },
  clayCancel() {
    this._studioDragged = true;
    this._clayTouch = null;
  },
  keepShape() {
    if (
      this.change((s) => {
        s.shape = this.data.clayShape;
      })
    ) {
      this.openStudio('island');
    }
  },
  photoPosition(e) {
    if (this.current() && !this.data.shooting) {
      this.setData({ photoSpot: Number(e.currentTarget.dataset.i) });
    }
  },
  pose(e) {
    if (this.current() && poses.includes(e.currentTarget.dataset.pose)) {
      this.clearCloudGreeting();
      this.setData({ photoPose: e.currentTarget.dataset.pose });
    }
  },
  startPhoto() {
    if (!this.current() || this.data.screen !== 'photo' || this.data.shooting) {
      return;
    }
    this.clearCloudGreeting();
    this.setData({
      frames: [],
      shooting: true,
      previewPhoto: null,
      replacing: false,
      notice: '倒数时可以随时换动作。',
    });
    this.syncPhotoLeaveGuard();
    const visit = this._visit;
    const schedule = (callback, delay) => {
      this._photoTimer = setTimeout(() => {
        if (visit === this._visit && this.current() && this.data.screen === 'photo') {
          callback();
        }
      }, delay);
    };
    const count = (remaining) => {
      this.setData({ countdown: remaining, shutterFlash: false });
      schedule(() => (remaining > 1 ? count(remaining - 1) : snap()), photoTickMs);
    };
    const snap = () => {
      const { save, photoPose, photoSpot, frames } = this.data;
      const nextFrames = [...frames, frame(save, photoPose, photoSpot)];
      this.setData({ frames: nextFrames, countdown: 0, shutterFlash: true });
      vibrateLight(typeof wx === 'undefined' ? null : wx, { quiet: Boolean(save.quiet) });
      schedule(
        () => {
          if (nextFrames.length < 3) {
            count(3);
          } else {
            this.setData({
              shooting: false,
              shutterFlash: false,
              notice: '拍好了。点任意照片可放大查看。',
            });
            this.syncPhotoLeaveGuard();
          }
        },
        nextFrames.length < 3 && !save.quiet ? 1000 : shutterMs,
      );
    };
    count(3);
  },
  mountPhoto() {
    if (!this.current() || this.data.shooting || this.data.frames.length !== 3) {
      return;
    }
    if (this.data.save.strip && !this.data.replacing) {
      this.setData({ replacing: true, notice: '把墙上的旧照片换下来？' });
      return;
    }
    if (
      this.change((s) => {
        s.strip = this.data.frames.slice();
      })
    ) {
      this.openStudio('island');
      this.setData({ wallShortcut: true });
    }
  },
  keepOldPhoto() {
    if (this.current()) {
      this.setData({ replacing: false, notice: '原来的还挂在墙上。' });
    }
  },
  previewStripPhoto(event) {
    if (!this.current() || this.data.shooting) {
      return;
    }
    const { screen, frames, save } = this.data;
    const photos = screen === 'wall' ? save.strip : screen === 'photo' ? frames : null;
    const index = Number(event.currentTarget.dataset.index);
    if (Number.isInteger(index) && photos?.[index]) {
      this.setData({ previewPhoto: { photo: photos[index], index: index + 1 } });
    }
  },
  closePhotoPreview() {
    this.setData({ previewPhoto: null });
  },
  viewWall() {
    if (this.current()) {
      this.openStudio('wall');
    }
  },
};
module.exports = { methods, initialView, options };
