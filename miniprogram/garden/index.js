const config = require('../config/environment.local');
const { getWorkspace } = require('../modules/expansion/workspace-client');
const { cloudSessionState } = require('../services/session-state');
const { activeGardenKey } = require('../modules/garden/storage-key');
const { vibrateLight } = require('../modules/system/haptics');
const { isTimelinePreview } = require('../modules/share/app-share');
const { scenes, items, levels, getLevel } = require('./catalogue');
const {
  start,
  move,
  nextHint,
  windCells,
  careActions,
  checkInDew,
  dailyCareLimit,
  localDateKey,
  getGrowthStage,
  currentStreak,
  dailyCheckIn,
  nurtureCloud,
} = require('./game');
const studio = require('./studio-page');
const fold = require('./fold-rooms');
const cloudDragThreshold = 9;
const cloudDragInterval = 24;
const { initial, createStore, settle } = require('./store');

const corners = ['左上', '右上', '左下', '右下'];
const slots = ['花圃', '树下', '窗边'];
function storageKey(platform) {
  const workspace = getWorkspace(config, platform);
  return activeGardenKey(config, workspace, cloudSessionState);
}
function nurtureView(save, today = localDateKey()) {
  const { nurture } = save;
  return {
    growthStage: getGrowthStage(nurture.exp),
    streak: currentStreak(nurture, today),
    checkedIn: nurture.lastCheckInDate === today,
    carePills: careActions.map(({ id, name, icon }) => ({
      id,
      name,
      icon,
      done: nurture.careLog.date === today && nurture.careLog[id] >= dailyCareLimit,
    })),
  };
}
function present(save) {
  const level = getLevel(save.round?.id);
  const pieces =
    level?.kind === 'puzzle'
      ? [2, 0, 3, 1].map((i) => ({ i, used: save.round.tiles[i], label: corners[i] }))
      : [];
  const levelProgress = { puzzle: { cleared: 0, total: 0 }, wind: { cleared: 0, total: 0 } };
  const book = levels.map((level) => {
    const found = save.cleared.includes(level.id);
    levelProgress[level.kind].total += 1;
    levelProgress[level.kind].cleared += Number(found);
    return { ...level, found };
  });
  return {
    save,
    ...studio.options(save),
    ...nurtureView(save),
    level: level || null,
    pieces,
    wind: level?.kind === 'wind' ? windCells(save.round) : [],
    sky: scenes.find((s) => s.id === save.scene),
    shop: items.map((item) => ({ ...item, owned: save.owned.includes(item.id) })),
    spots: save.slots.map((id, i) => ({
      i,
      label: slots[i],
      item: items.find((item) => item.id === id) || null,
    })),
    book,
    levelProgress,
  };
}
const freshView = {
  ...studio.initialView,
  screen: 'island',
  ...fold.initialRoom,
  selected: -1,
  hint: -1,
  result: null,
  pick: '',
  notice: '',
  nurtureNotice: '',
  effect: '',
  broken: false,
  drag: null,
  resetOpen: false,
};
Page({
  ...studio.methods,
  ...fold.methods,
  data: {
    ...freshView,
    ...present(initial()),
    checkInDew,
    scenes,
    corners,
    busyError: '',
    visible: false,
    kind: 'puzzle',
  },
  onLoad(options = {}) {
    this._fromRack = options.from === 'sill' && options.room === 'wardrobe';
    this._openedFromRack = this._fromRack;
  },
  onShow() {
    if (isTimelinePreview(wx)) {
      this.setData({ preview: true });
      return;
    }
    this.setData({ preview: false });
    this._visible = true;
    this._unsubscribe?.();
    this._unsubscribe = cloudSessionState.subscribe(() => this.read());
    this.read();
    if (this._openedFromRack && !this.data.busyError && !this.data.save.welcome) {
      this._openedFromRack = false;
      this.openStudio('wardrobe');
    }
    this.scheduleGardenDay();
    this.syncPhotoLeaveGuard();
  },
  onHide() {
    this.release();
  },
  onUnload() {
    this.release();
  },
  release() {
    this.closeFold();
    this._grip = null;
    this._carried = false;
    this._unsubscribe?.();
    this._unsubscribe = null;
    this.stopStudio();
    this._visible = false;
    clearTimeout(this._gardenDayTimer);
    this.setData({
      visible: false,
      effect: '',
      nurtureNotice: '',
      drag: null,
      resetOpen: false,
    });
  },
  stopGardenFeedback() {
    this._gesture = null;
    clearTimeout(this._timer);
    this._audio?.destroy();
    this._audio = null;
  },
  scheduleGardenDay() {
    clearTimeout(this._gardenDayTimer);
    const now = new Date();
    const nextDay = Date.parse(localDateKey(now) + 'T00:00:00+08:00') + 24 * 60 * 60 * 1000;
    this._gardenDayTimer = setTimeout(
      () => {
        if (this._visible && this.current()) {
          this.setData({ ...nurtureView(this.data.save), nurtureNotice: '' });
        }
        if (this._visible) {
          this.scheduleGardenDay();
        }
      },
      Math.max(1000, nextDay - now.getTime()),
    );
  },
  read() {
    const key = storageKey(wx),
      changed = this._key !== key;
    if (changed) {
      this.stopStudio();
    }
    this._key = key;
    this._store = createStore(wx, key);
    try {
      const save = this._store.load();
      this.setData({
        ...(changed || (this.data.screen === 'game' && save.round?.id !== this.data.level?.id)
          ? freshView
          : {}),
        ...present(save),
        busyError: '',
        visible: true,
      });
    } catch (error) {
      this.setData({
        ...(changed ? { ...freshView, ...present(initial()) } : {}),
        visible: true,
        busyError: error.message || '读取失败，请重试。',
      });
    }
  },
  current() {
    if (!this._visible) {
      return false;
    }
    if (this._key !== storageKey(wx)) {
      this.read();
      return false;
    }
    return true;
  },
  change(fn, view = {}) {
    if (!this.current() || this.data.busyError) {
      return false;
    }
    try {
      const updated = this._store.update(this.data.save.revision, fn);
      this.setData({ ...present(updated), ...view });
      return true;
    } catch (error) {
      this.setData({ busyError: error.message || '本机保存失败，请重新读取后再试。' });
      return false;
    }
  },
  enter() {
    if (
      this.change((s) => {
        s.welcome = false;
      }) &&
      this._openedFromRack
    ) {
      this._openedFromRack = false;
      this.openStudio('wardrobe');
    }
  },
  leave() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/universe/index' }) });
  },
  showScreen(event) {
    if (!this.current() || this.data.folding) {
      return;
    }
    const { screen, kind } = event.currentTarget.dataset;
    this.stopStudio();
    this.setData({
      screen,
      effect: '',
      kind: kind || this.data.kind,
      selected: -1,
      hint: -1,
      notice: '',
      pick: '',
      result: null,
      drag: null,
    });
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 });
  },
  setSky(event) {
    const { id } = event.currentTarget.dataset;
    this.change(
      (s) => {
        s.scene = id;
      },
      { broken: false, notice: '' },
    );
  },
  assetFailed() {
    this.setData({ broken: true });
  },
  tendCloud(event) {
    if (!this.current() || this.data.screen !== 'island' || this.data.busyError) {
      return;
    }
    const { action } = event.currentTarget.dataset;
    const today = localDateKey();
    const save = this.data.save;
    const result =
      action === 'check-in' ? dailyCheckIn(save, today) : nurtureCloud(save, action, today);
    if (result.save === save) {
      this.setData({ ...nurtureView(save, today), nurtureNotice: result.feedback });
      return;
    }
    const nurtureNotice = result.leveledUp
      ? result.feedback + ' 小云长成' + result.stage.name + '啦！'
      : result.feedback;
    if (
      this.change(
        (draft) => {
          draft.dew = result.save.dew;
          draft.nurture = result.save.nurture;
        },
        { nurtureNotice },
      )
    ) {
      vibrateLight(wx, { quiet: Boolean(this.data.save?.quiet) });
      this.showEffect({ effect: action });
    }
  },
  pickUpCloud(event) {
    this._carried = false;
    this._cloudTouchEndedAt = 0;
    if (event.touches.length !== 1 || this.data.folding) {
      this._grip = null;
      return;
    }
    const touch = event.touches[0];
    if (!touch || !this.current()) {
      return;
    }
    const grip = { x: touch.clientX, y: touch.clientY, left: this.data.petX, top: this.data.petY };
    this._grip = grip;
    this.createSelectorQuery()
      .select('.scene')
      .boundingClientRect((rect) => {
        if (this._grip === grip && rect?.width && rect?.height) {
          grip.rect = rect;
        }
      })
      .exec();
  },
  carryCloud(event) {
    const grip = this._grip,
      touch = event.touches[0];
    if (!grip?.rect || !touch || event.touches.length !== 1) {
      return;
    }
    const dx = touch.clientX - grip.x,
      dy = touch.clientY - grip.y;
    if (!this._carried && Math.hypot(dx, dy) < cloudDragThreshold) {
      return;
    }
    if (!this._carried) {
      this.clearCloudGreeting();
      this._carried = true;
    }
    const now = Date.now();
    if (grip.lastMove !== undefined && now - grip.lastMove < cloudDragInterval) {
      return;
    }
    grip.lastMove = now;
    this.setData({
      petX: Math.max(1, Math.min(67, grip.left + (100 * dx) / grip.rect.width)),
      petY: Math.max(0, Math.min(34, grip.top + (100 * dy) / grip.rect.height)),
    });
  },
  putDownCloud(event) {
    const end = event.changedTouches?.[0];
    const grip = this._grip;
    this._cloudTouchEndedAt = Date.now();
    const tapped =
      grip &&
      event.type !== 'touchcancel' &&
      !this._carried &&
      (!end || Math.hypot(end.clientX - grip.x, end.clientY - grip.y) < cloudDragThreshold);
    this._carried = false;
    this._grip = null;
    if (tapped && this.current() && this.data.screen === 'island') {
      this.greetInRoom();
    }
  },
  interact(event) {
    // Some clients also deliver tap after touchend. That gesture has already been handled.
    if (
      event.currentTarget.dataset.action === 'pet' &&
      (this._grip || Date.now() - this._cloudTouchEndedAt < 400)
    ) {
      return;
    }
    if (!this.current()) {
      return;
    }
    const action = event.currentTarget.dataset.action;
    if (action === 'pet' && this.data.screen === 'island') {
      this.greetInRoom();
      return;
    }
    const notes = {
      water: '咕嘟，开花啦！',
      wind: '呼——转了一圈！',
      star: '接到了！星星在手心。',
      pet: '小云朝你眨了眨眼睛。',
    };
    const feedback = { effect: action, notice: notes[action] };
    if (this.data.screen === 'friends') {
      // A fresh key replays even two consecutive taps on the same action.
      feedback.careTakes = [{ id: this.data.careTakes[0].id + 1, action }];
    }
    this.showEffect(feedback);
  },
  showEffect(feedback) {
    this.setData(feedback);
    if (this.data.save.sound) {
      this.ring();
    }
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      if (this._visible) {
        this.setData({ effect: '' });
      }
    }, 1200);
  },
  ring() {
    if (!this._audio) {
      this._audio = wx.createInnerAudioContext();
      this._audio.src = '/garden/assets/chime.wav';
      const audio = this._audio;
      audio.onError(() => {
        if (this._audio === audio && this.current()) {
          this.setData({ notice: '此设备暂时无法播放风铃音。' });
        }
      });
    }
    this._audio.stop();
    this._audio.play();
  },
  toggle(event) {
    const field = event.currentTarget.dataset.field;
    if (
      ['quiet', 'sound'].includes(field) &&
      this.change((s) => {
        s[field] = !s[field];
      }) &&
      field === 'sound'
    ) {
      if (this.data.save.sound) {
        this.ring();
      } else {
        this._audio?.stop?.();
        this._studioAudio?.forEach((audio) => audio?.stop?.());
      }
    }
  },
  play(event) {
    const id = event.currentTarget.dataset.id;
    if (!getLevel(id) || !this.current() || this.data.folding) {
      return;
    }
    const open = () => {
      if (!this.current() || this.data.folding) {
        return;
      }
      this.stopStudio();
      this.change(
        (s) => {
          if (s.round?.id !== id) {
            s.round = start(id);
          }
        },
        { screen: 'game', selected: -1, hint: -1, result: null, notice: '', drag: null },
      );
    };
    if (this.data.save.round && this.data.save.round.id !== id) {
      const key = this._key,
        rev = this.data.save.revision;
      wx.showModal({
        title: '更换关卡？',
        content: '将从新关卡开始。已收藏的图鉴会保留。',
        success: (r) => {
          if (r.confirm && key === this._key && rev === this.data.save.revision) {
            open();
          }
        },
      });
      return;
    }
    open();
  },
  selectPiece(e) {
    if (!this.current()) {
      return;
    }
    const i = Number(e.currentTarget.dataset.i);
    if (this.data.save.round?.tiles[i]) {
      return;
    }
    this.setData({ selected: i, notice: '请选择画框中的位置。' });
  },
  tileAssetFailed() {
    this.setData({ textTiles: true });
  },
  dragStart(e) {
    const t = e.touches?.[0];
    if (!t || !this.current()) {
      return;
    }
    this._gesture = {
      i: Number(e.currentTarget.dataset.i),
      x: t.clientX,
      y: t.clientY,
      id: this.data.level.id,
    };
  },
  dragMove(e) {
    const g = this._gesture,
      t = e.touches?.[0];
    if (!g || !t) {
      return;
    }
    if (Math.abs(t.clientX - g.x) + Math.abs(t.clientY - g.y) > 8) {
      this.setData({ drag: { i: g.i, x: t.clientX, y: t.clientY }, selected: g.i });
    }
  },
  dragCancel() {
    this._gesture = null;
    this.setData({ drag: null });
  },
  dragEnd(e) {
    const t = e.changedTouches?.[0],
      g = this._gesture,
      moved = !!this.data.drag;
    this.dragCancel();
    if (!t || !g || !moved) {
      return;
    }
    const revision = this.data.save.revision;
    wx.createSelectorQuery()
      .in(this)
      .selectAll('.puzzle-slot')
      .boundingClientRect((rects) => {
        if (
          !this.current() ||
          this.data.screen !== 'game' ||
          this.data.level?.id !== g.id ||
          this.data.save.revision !== revision
        ) {
          return;
        }
        const slot = (rects || []).findIndex(
          (r) =>
            t.clientX >= r.left &&
            t.clientX < r.right &&
            t.clientY >= r.top &&
            t.clientY < r.bottom,
        );
        if (slot >= 0) {
          this.useTile(slot, g.i);
        }
      })
      .exec();
  },
  tapTile(e) {
    this.useTile(Number(e.currentTarget.dataset.i), this.data.selected);
  },
  useTile(index, piece) {
    if (!this.current() || this.data.screen !== 'game' || !this.data.save.round) {
      return;
    }
    const old = this.data.save.round,
      next = move(old, index, piece);
    if (next === old) {
      this.setData({
        notice: piece < 0 ? '先点选下方的一块拼片。' : '看看边缘和天空的纹理，再试一个位置。',
      });
      return;
    }
    const level = getLevel(old.id),
      done = nextHint(next) === -1;
    let reward = 0;
    if (
      !this.change(
        (s) => {
          s.round = next;
          if (done) {
            reward = settle(s);
          }
        },
        { hint: -1, selected: -1, notice: '', drag: null },
      )
    ) {
      return;
    }
    if (done) {
      this.setData({ screen: 'result', result: { ...level, reward } });
      vibrateLight(wx, { quiet: Boolean(this.data.save?.quiet) });
      if (this.data.save.sound) {
        this.ring();
      }
    }
  },
  hint() {
    if (this.current() && this.data.save.round) {
      const i = nextHint(this.data.save.round);
      this.setData({
        hint: i,
        selected: this.data.level.kind === 'puzzle' ? i : -1,
        notice:
          this.data.level.kind === 'wind'
            ? '旋转标出的风道，接通下一段。'
            : '已选中一块拼片，点一下描边的空位。',
      });
    }
  },
  resetGarden() {
    if (!this.current()) {
      return;
    }
    this._resetKey = this._key;
    this.setData({ resetOpen: true });
  },
  cancelReset() {
    this.setData({ resetOpen: false });
  },
  confirmReset() {
    if (!this.data.resetOpen || !this.current() || this._resetKey !== this._key) {
      return;
    }
    try {
      this._store.reset();
      this.setData({ ...freshView, busyError: '' });
      this.read();
    } catch {
      this.setData({ resetOpen: false, busyError: '重置失败，请重试。' });
    }
  },
});
