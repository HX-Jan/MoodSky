const { vibrateLight } = require('../modules/system/haptics');
const { reactionFor } = require('./reactions');
const { foldFrame, animateFold } = require('./paper-fold');
const rooms = [
  { id: 'closet', name: '小云衣帽间', action: '拉开衣柜', screen: 'wardrobe', x: 34, y: 23 },
  { id: 'music', name: '风铃小阁', action: '敲敲风铃', screen: 'music', x: 33, y: 23 },
  { id: 'photo', name: '午后照相室', action: '按下快门', screen: 'photo', x: 31, y: 23 },
  { id: 'island', name: '门外云岛', action: '', screen: '', x: 25, y: 6 },
];
const initialRoom = {
  rooms,
  greeting: null,
  roomIndex: 0,
  foldFrom: -1,
  folding: false,
  petX: rooms[0].x,
  petY: rooms[0].y,
};
function step(index, direction) {
  return (index + direction + rooms.length) % rooms.length;
}
const methods = {
  greetInRoom() {
    if (!this.data.folding) {
      this.showCloudGreeting();
    }
  },
  showCloudGreeting() {
    const turn = this._greetingTurn || 0;
    const greeting = reactionFor(this.data, turn);
    if (!greeting) {
      return;
    }
    this._greetingTurn = 1 - turn;
    clearTimeout(this._greetingTimer);
    this.setData({ greeting });
    vibrateLight(typeof wx === 'undefined' ? null : wx, {
      quiet: Boolean(this.data.save?.quiet),
    });
    this._greetingTimer = setTimeout(() => this.clearCloudGreeting(), 3400);
  },
  clearCloudGreeting() {
    clearTimeout(this._greetingTimer);
    if (this.data.greeting) {
      this.setData({ greeting: null });
    }
  },
  closeFold() {
    this.clearCloudGreeting();
    this._foldTween?.kill();
    this._foldTween = null;
    this._roomTouch = null;
    if (this.data.folding) {
      this.setData({ folding: false, foldFrom: -1 });
    }
  },
  unfoldTo(next, direction = 1) {
    const from = this.data.roomIndex;
    if (
      !this.current() ||
      this.data.screen !== 'island' ||
      this.data.folding ||
      from === next ||
      !rooms[next]
    ) {
      return;
    }
    const animate = !this.data.save.quiet;
    this.clearCloudGreeting();
    this._greetingTurn = 0;
    this.setData({
      roomIndex: next,
      foldFrom: animate ? from : -1,
      folding: animate,
      foldFrame: animate ? foldFrame(0, direction) : null,
      foldX: this.data.petX,
      foldY: this.data.petY,
      petX: rooms[next].x,
      petY: rooms[next].y,
      skyMenu: false,
      effect: '',
      notice: '',
    });
    if (animate) {
      this._foldTween = animateFold(
        (frame) => {
          if (this.data.folding) {
            this.setData({ foldFrame: frame });
          }
        },
        () => this.closeFold(),
        direction,
      );
    }
  },
  turnRoom(e) {
    const direction = Number(e.currentTarget.dataset.step);
    this.unfoldTo(step(this.data.roomIndex, direction), direction);
  },
  selectRoom(event) {
    if (this.data.folding) {
      return;
    }
    const target = Number(event.currentTarget.dataset.index);
    this.unfoldTo(target, target > this.data.roomIndex ? 1 : -1);
  },
  roomDoor() {
    const returning = this.data.roomIndex === 3;
    this.unfoldTo(returning ? 0 : 3, returning ? -1 : 1);
  },
  startRoomSwipe(e) {
    const t = e.touches[0];
    this._roomTouch = t && { x: t.clientX, y: t.clientY };
  },
  finishRoomSwipe(e) {
    const start = this._roomTouch,
      t = e.changedTouches?.[0];
    this._roomTouch = null;
    if (!start || !t) {
      return;
    }
    const dx = t.clientX - start.x,
      dy = t.clientY - start.y;
    if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const direction = dx < 0 ? 1 : -1;
      this.unfoldTo(step(this.data.roomIndex, direction), direction);
    }
  },
  cancelRoomSwipe() {
    this._roomTouch = null;
  },
  openRoomObject(e) {
    if (this.data.folding || !this.current()) {
      return;
    }
    const action = e.currentTarget.dataset.action;
    if (action === 'peg') {
      this.openStudio('wardrobe');
      this.setData({ closetTab: 'side' });
      if (this.data.fitting.side !== 'bag') {
        this.previewWear({ ...this.data.fitting, side: 'bag' });
      }
      return;
    }
    const room = rooms[this.data.roomIndex];
    if (room.screen) {
      this.openStudio(room.screen);
    }
  },
};
module.exports = { rooms, initialRoom, methods, step };
