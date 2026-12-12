const {
  availableActions,
  hitWear,
  actionMethods,
} = require('../../modules/garden/wardrobe-actions');
const config = require('../../config/environment.local');
const { getWorkspace } = require('../../modules/expansion/workspace-client');
const { activeGardenKey } = require('../../modules/garden/storage-key');
const { cloudSessionState } = require('../../services/session-state');
const { vibrateLight } = require('../../modules/system/haptics');
const { model } = require('../../modules/garden/clay-model');
const { render } = require('../../modules/garden/clay-render');
const windowsillProps = [
  'pinwheel',
  'chime',
  'sprout',
  'telescope',
  'prism',
  'lantern',
  'vane',
  'flower',
  'moon',
];
const words = {
  head: ['这边也揉一下。', '我刚梳好的云！'],
  cheek: ['这边藏着一口风。', '噗，漏出来了。'],
  belly: ['听见咕噜了吗？', '我兜里还有一滴雨。'],
  left: ['这只怕痒。', '这只先收好。'],
  right: ['地毯边边扎脚。', '再试试另一只？'],
};
Component({
  properties: { weather: String, closeup: Boolean, outfit: { type: Object, value: null } },
  data: {
    wearHints: [],
    wearLine: '',
    instantPhoto: '',
    near: false,
    said: '',
    ready: false,
    reaction: '',
  },
  observers: {
    outfit() {
      this.refresh();
    },
  },
  lifetimes: {
    ready() {
      this._live = true;
      this.refresh();
      this.createSelectorQuery()
        .select('.pet-canvas')
        .fields({ node: true })
        .exec(([hit]) => {
          if (!this._live || !hit?.node) {
            return;
          }
          try {
            const surface = hit.node;
            surface.width = 240;
            surface.height = 240;
            this._surface = surface;
            this._hitMap = new Uint8Array(240 * 240);
            this._ctx = surface.getContext('2d');
            this._frame = this._ctx.createImageData(240, 240);
            this._depth = new Float32Array(240 * 240);
            this._headDepth = new Float32Array(240 * 240);
            this.paint();
          } catch {
            this.setData({ ready: false });
          }
        });
    },
    detached() {
      this._live = false;
      this.clearWearAction();
      clearTimeout(this._relax);
      this._surface = this._ctx = this._frame = this._hitMap = null;
      this._depth = this._headDepth = null;
    },
  },
  pageLifetimes: {
    show() {
      this.refresh();
    },
    hide() {
      this.clearWearAction();
      clearTimeout(this._relax);
      this.setData({ reaction: '', said: '' });
    },
  },
  methods: {
    ...actionMethods,
    wornOutfit() {
      return this.data.outfit || this._saved || {};
    },
    onWearReaction() {
      vibrateLight(wx, { quiet: Boolean(this.wornOutfit().quiet) });
    },
    refresh() {
      if (!this._live) {
        return;
      }
      const key = activeGardenKey(config, getWorkspace(config, wx), cloudSessionState);
      try {
        this._saved = wx.getStorageSync(key) || {};
      } catch {
        this._saved = {};
      }
      this.clearWearAction();
      const save = this.wornOutfit();
      const prop = save.slots?.[2];
      this.setData({
        wearHints: availableActions(save.wear),
        windowProp: windowsillProps.includes(prop) ? prop : '',
      });
      this.paint();
    },
    paint() {
      if (!this._ctx || !this._live) {
        return;
      }
      const save = this.data.outfit || this._saved || {},
        zone = this.data.reaction,
        wear = { ...save.wear };
      if (zone) {
        wear.face = zone === 'cheek' ? 'puff' : zone === 'belly' ? 'laugh' : 'wink';
      }
      const pieces = model({
        scene: save.scene,
        wear,
        shape: save.shape,
        gesture: this._wearRun?.key,
        amount: this._wearAmount,
        pose: !save.quiet && zone === 'head' ? 'listen' : 'sit',
      });
      if (!save.quiet && (zone === 'left' || zone === 'right')) {
        const side = zone === 'left' ? -1 : 1;
        const foot = pieces.find(
          (p) => p.part === 'base' && p.center[1] < 0.3 && Math.sign(p.center[0]) === side,
        );
        if (foot) {
          foot.center[1] += 0.075;
          foot.center[2] += 0.035;
        }
      }
      render(pieces, 240, 240, {
        hitMap: this._hitMap,
        pixels: this._frame.data,
        depth: this._depth,
        headDepth: this._headDepth,
        scale: save.shape === 'bunny' ? 76 : 90,
        centerY: save.shape === 'bunny' ? 1.36 : 1.16,
        bread: save.shape === 'bread',
      });
      this._ctx.putImageData(this._frame, 0, 0);
      if (!this.data.ready) {
        this.setData({ ready: true });
      }
    },
    comeCloser() {
      this.setData({ near: true, said: '摸摸头，或者碰碰我的脚。' });
    },
    back() {
      this.clearWearAction();
      clearTimeout(this._relax);
      this.setData({ near: false, said: '', reaction: '' });
      this.paint();
      if (this.data.closeup) {
        this.triggerEvent('back');
      }
    },
    openRoom(e) {
      if (!this.data.near && !this.data.closeup) {
        this.triggerEvent('openroom', { room: e.currentTarget.dataset.room });
      }
    },
    touchCloud(e) {
      const zone = e.currentTarget.dataset.zone;
      if (!this.data.near && !this.data.closeup) {
        return;
      }
      // Native touch supplies viewport coordinates. Keyboard and screen-reader activation may omit them.
      const point = e.changedTouches?.[0];
      if (!point || !this._frame) {
        if (words[zone]) {
          this.respond(zone);
        }
        return;
      }
      this.createSelectorQuery()
        .select('.portrait')
        .boundingClientRect((rect) => {
          if (!rect?.width || (!this.data.near && !this.data.closeup) || !this._live) {
            return;
          }
          const key = hitWear(this._hitMap, 240, rect, point);
          if (key) {
            this.playWearAction(key);
            return;
          }
          if (!words[zone]) {
            return;
          }
          const x = Math.floor(((point.clientX - rect.left) * 240) / rect.width),
            y = Math.floor(((point.clientY - rect.top) * 240) / rect.height);
          if (
            x >= 0 &&
            x < 240 &&
            y >= 0 &&
            y < 240 &&
            this._frame.data[(y * 240 + x) * 4 + 3] > 32
          ) {
            this.respond(zone);
          }
        })
        .exec();
    },
    respond(zone) {
      const now = Date.now();
      if (now - this._lastTime < 160) {
        return;
      }
      this.clearWearAction();
      const save = this.data.outfit || this._saved || {};
      this._counts = this._counts || {};
      const count = this._counts[zone] || 0;
      let line = words[zone][count % words[zone].length];
      if (count % 2 === 0) {
        if (zone === 'head' && save.wear?.head === 'boat') {
          line = '帽尖，给我留个尖。';
        } else if (zone === 'head' && save.scene === 'night') {
          line = '轻点，月亮睡着了。';
        } else if (
          (zone === 'left' || zone === 'right') &&
          ['RAINY', 'STORMY'].includes(this.data.weather)
        ) {
          line = '袜子晾这儿会湿。';
        } else if (zone === 'belly' && this.data.weather === 'SUNNY') {
          line = '这面还没晒到。';
        }
      }
      if (
        ((zone === 'left' && this._last === 'right') ||
          (zone === 'right' && this._last === 'left')) &&
        now - this._lastTime < 5000
      ) {
        line = '咦，这只也算呀？';
      }
      this._counts[zone] = count + 1;
      this._last = zone;
      this._lastTime = now;
      clearTimeout(this._relax);
      this.setData({ said: line, reaction: zone });
      vibrateLight(wx, { quiet: Boolean(save.quiet) });
      this.paint();
      this._relax = setTimeout(() => {
        this.setData({ reaction: '' });
        this.paint();
      }, 950);
    },
  },
});
