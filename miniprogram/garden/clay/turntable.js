const {
  availableActions,
  hitWear,
  actionMethods,
} = require('../../modules/garden/wardrobe-actions');
const { model } = require('./model');
const { render } = require('./render');
Component({
  properties: {
    quiet: Boolean,
    sound: Boolean,
    scene: { type: String, value: 'sun' },
    wear: { type: Object, value: null },
    shape: { type: String, value: 'round' },
    motion: { type: String, value: '' },
    reaction: { type: String, value: '' },
  },
  observers: {
    wear(value) {
      const signature = ['head', 'body', 'side', 'neck', 'face']
        .map((slot) => value?.[slot] || '')
        .join('/');
      if (signature !== this._wearSignature) {
        this._wearSignature = signature;
        this.clearWearAction();
        this.setData({ wearHints: availableActions(value) });
      }
    },
    'scene, wear, shape, reaction': function () {
      this.requestFrame();
    },
  },
  data: { wearHints: [], wearLine: '', instantPhoto: '', angle: 0, ready: false, failed: false },
  lifetimes: {
    ready() {
      this.createSelectorQuery()
        .select('.turn-canvas')
        .fields({ node: true, size: true })
        .exec(([hit]) => {
          if (this._gone) {
            return;
          }
          if (!hit?.node) {
            this.setData({ failed: true });
            return;
          }
          try {
            const canvas = hit.node;
            this._size = Math.min(
              272,
              Math.max(160, Math.round(Math.min(hit.width, hit.height) * 1.65)),
            );
            canvas.width = this._size;
            canvas.height = this._size;
            this._surface = canvas;
            this._hitMap = new Uint8Array(this._size * this._size);
            this._ctx = canvas.getContext('2d');
            this._frame = this._ctx.createImageData(this._size, this._size);
            this._depth = new Float32Array(this._size * this._size);
            this._headDepth = new Float32Array(this._size * this._size);
            this.paint();
          } catch {
            this.setData({ failed: true });
          }
        });
    },
    detached() {
      this._gone = true;
      clearTimeout(this._timer);
      this.clearWearAction();
      this._surface = this._ctx = this._frame = this._hitMap = null;
      this._depth = this._headDepth = null;
    },
  },
  pageLifetimes: {
    hide() {
      this.clearWearAction();
    },
    show() {
      this.requestFrame();
    },
  },
  methods: {
    ...actionMethods,
    wornOutfit() {
      return this.properties;
    },
    paint() {
      if (!this._ctx || this._gone) {
        return;
      }
      const { scene, wear, shape, reaction } = this.properties;
      const outfit = reaction ? { ...wear, face: reaction } : wear || {};
      const options = {
        hitMap: this._hitMap,
        pixels: this._frame.data,
        depth: this._depth,
        headDepth: this._headDepth,
        angle: ((this._angle || 0) * Math.PI) / 180,
        bread: shape === 'bread',
      };
      render(
        model({
          scene,
          wear: outfit,
          shape,
          gesture: this._wearRun?.key,
          amount: this._wearAmount,
        }),
        this._size,
        this._size,
        options,
      );
      this._ctx.putImageData(this._frame, 0, 0);
      if (!this.data.ready) {
        this.setData({ ready: true });
      }
    },
    requestFrame() {
      if (this._gone || !this._ctx || this._timer) {
        return;
      }
      this._timer = setTimeout(() => {
        this._timer = null;
        this.paint();
      }, 24);
    },
    turn(angle) {
      this._angle = ((angle % 360) + 360) % 360;
      this.requestFrame();
    },
    grab(e) {
      this._turned = e.touches.length !== 1;
      this._turnedAt = 0;
      this._finger = e.touches[0];
      this._startAngle = this._angle || 0;
    },
    spin(e) {
      const point = e.touches[0];
      if (!this._finger || !point) {
        return;
      }
      const dx = point.clientX - this._finger.clientX;
      this._turned =
        this._turned ||
        e.touches.length > 1 ||
        Math.hypot(dx, point.clientY - this._finger.clientY) >= 6;
      if (this._turned && e.touches.length === 1) {
        this.turn(this._startAngle + dx * 1.55);
      }
    },
    pet(e) {
      if (this._turned && (!this._turnedAt || Date.now() - this._turnedAt < 350)) {
        return;
      }
      const point = e?.changedTouches?.[0];
      if (!point || !this._hitMap) {
        return this.triggerEvent('pet');
      }
      this.createSelectorQuery()
        .select('.turn-canvas')
        .boundingClientRect((rect) => {
          if (this._gone) {
            return;
          }
          const key = hitWear(this._hitMap, this._size, rect, point);
          if (key) {
            this.playWearAction(key);
          } else {
            this.clearWearAction();
            this.triggerEvent('pet');
          }
        })
        .exec();
    },
    release(e) {
      const end = e?.changedTouches?.[0];
      if (
        e?.type === 'touchcancel' ||
        (this._finger &&
          end &&
          Math.hypot(end.clientX - this._finger.clientX, end.clientY - this._finger.clientY) >= 6)
      ) {
        this._turned = true;
      }
      if (e && this._turned) {
        this._turnedAt = Date.now();
      }
      this._finger = undefined;
      this.setData({ angle: Math.round(this._angle || 0) % 360 });
    },
    flip() {
      this._turned = false;
      this.turn(Math.cos(((this._angle || 0) * Math.PI) / 180) >= 0 ? 180 : 0);
      this.release();
    },
  },
});
