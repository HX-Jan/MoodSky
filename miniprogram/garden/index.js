const config = require('../config/environment.local');
const { getWorkspace } = require('../modules/expansion/workspace-client');
const { cloudSessionState } = require('../services/session-state');
const { activeGardenKey } = require('../modules/garden/storage-key');
const { isTimelinePreview } = require('../modules/share/app-share');
const { scenes, items, levels, getLevel } = require('./catalogue');
const { start, move, nextHint, windCells } = require('./game');
const { initial, createStore, settle, buy, place } = require('./store');

const corners = ['左上', '右上', '左下', '右下'];
const slots = ['花圃', '树下', '窗边'];
function storageKey(platform) {
  const workspace = getWorkspace(config, platform);
  return activeGardenKey(config, workspace, cloudSessionState);
}
function present(save) {
  const level = getLevel(save.round?.id);
  const pieces =
    level?.kind === 'puzzle'
      ? [2, 0, 3, 1].map((i) => ({ i, used: save.round.tiles[i], label: corners[i] }))
      : [];
  return {
    save,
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
    book: levels.map((l) => ({ ...l, found: save.cleared.includes(l.id) })),
  };
}
const freshView = {
  screen: 'island',
  selected: -1,
  hint: -1,
  result: null,
  pick: '',
  notice: '',
  effect: '',
  broken: false,
  drag: null,
  resetOpen: false,
};
Page({
  data: {
    ...freshView,
    ...present(initial()),
    scenes,
    corners,
    busyError: '',
    visible: false,
    kind: 'puzzle',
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
  },
  onHide() {
    this.release();
  },
  onUnload() {
    this.release();
  },
  release() {
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._visible = false;
    this._gesture = null;
    clearTimeout(this._timer);
    this._audio?.destroy();
    this._audio = null;
    this.setData({ visible: false, effect: '', drag: null, resetOpen: false });
  },
  read() {
    const key = storageKey(wx),
      changed = this._key !== key;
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
    this.change((s) => {
      s.welcome = false;
    });
  },
  leave() {
    wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/universe/index' }) });
  },
  showScreen(event) {
    if (!this.current()) {
      return;
    }
    const { screen, kind } = event.currentTarget.dataset;
    this._gesture = null;
    this.setData({
      screen,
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
  interact(event) {
    if (!this.current()) {
      return;
    }
    const action = event.currentTarget.dataset.action;
    const notes = {
      water: '露水落进花圃，花瓣轻轻展开了。',
      wind: '风穿过温室，小云转了一个圈。',
      star: '小云接住了星光，又把它送回了夜空。',
      pet: '小云朝你眨了眨眼睛。',
    };
    this.setData({ effect: action, notice: notes[action] });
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
      this._audio.onError(() => {
        if (this._visible) {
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
        this._audio?.stop();
      }
    }
  },
  play(event) {
    const id = event.currentTarget.dataset.id;
    if (!getLevel(id) || !this.current()) {
      return;
    }
    const open = () => {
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
  shopAction(e) {
    if (!this.current()) {
      return;
    }
    const { id } = e.currentTarget.dataset;
    if (this.data.save.owned.includes(id)) {
      this.setData({ pick: id, notice: '选择一个摆放位置。' });
      return;
    }
    this.change((s) => buy(s, id), { pick: id, notice: '已收入收纳，选一个位置摆上吧。' });
  },
  putItem(e) {
    const i = Number(e.currentTarget.dataset.i);
    if (this.data.pick) {
      this.change((s) => place(s, this.data.pick, i), { pick: '', notice: '摆件已放好。' });
    } else {
      this.change(
        (s) => {
          s.slots[i] = null;
        },
        { notice: '已收回摆件。' },
      );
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
