// Pick the visible clay surface at the point touched, including on the back of the doll.
const wardrobeActions = {
  blossomdress: { id: 1, slot: 'body', hint: '提提裙摆', line: '这边的花瓣翘起来啦。' },
  filmcase: { id: 2, slot: 'side', hint: '拍张小照', line: '看镜头！三、二、一……咔嚓。' },
  sleepcap: { id: 3, slot: 'head', hint: '碰碰睡帽', line: '再睡五分钟。' },
};
function availableActions(wear = {}) {
  return Object.entries(wardrobeActions)
    .filter(([key, spec]) => wear?.[spec.slot] === key)
    .map(([key, spec]) => ({ key, hint: spec.hint }));
}
function hitWear(map, size, rect, point) {
  if (!map || !rect?.width || !rect.height || !point) {
    return '';
  }
  const x = Math.floor(((point.clientX - rect.left) * size) / rect.width);
  const y = Math.floor(((point.clientY - rect.top) * size) / rect.height);
  if (x < 0 || y < 0 || x >= size || y >= size) {
    return '';
  }
  const pixel = map[y * size + x];
  return Object.keys(wardrobeActions).find((key) => wardrobeActions[key].id === pixel) || '';
}

const actionMethods = {
  clearWearAction() {
    clearTimeout(this._wearTimer);
    if (this._wearVoice) {
      this._wearVoice.destroy();
      this._wearVoice = null;
    }
    this._wearRun = null;
    this._wearPhoto = null;
    this._wearAmount = 0;
    if (this.data.wearLine || this.data.instantPhoto) {
      this.setData({ wearLine: '', instantPhoto: '' });
    }
  },
  tapWearAction(e) {
    this.playWearAction(e.currentTarget.dataset.item);
  },
  playWearAction(key) {
    const spec = wardrobeActions[key],
      { wear, quiet, sound } = this.wornOutfit();
    if (!spec || wear?.[spec.slot] !== key) {
      return;
    }
    this.clearWearAction();
    const run = { key };
    this._wearRun = run;
    this.setData({ wearLine: spec.line });
    this.onWearReaction?.();
    if (key === 'sleepcap' && sound && wx.createInnerAudioContext) {
      const voice = wx.createInnerAudioContext();
      this._wearVoice = voice;
      const dispose = () => {
        if (this._wearVoice === voice) {
          this._wearVoice = null;
          voice.destroy();
        }
      };
      voice.onError(dispose);
      voice.onEnded(dispose);
      voice.volume = 0.42;
      voice.src = '/assets/cloud-sill/sleepy-cloud.wav';
      voice.play();
    }
    if (quiet) {
      this._wearRun = null;
      if (key === 'filmcase') {
        this._wearTimer = setTimeout(() => this.takeCloudPortrait(run), 240);
      }
      return;
    }
    const start = Date.now();
    let tookPhoto = false;
    const draw = () => {
      if (this._wearRun !== run) {
        return;
      }
      const elapsed = Date.now() - start;
      // Rise, pause in the pose for the shutter, then settle at the same anchor.
      const t = Math.min(1, Math.max(0, Math.min(elapsed / 240, (1150 - elapsed) / 310)));
      this._wearAmount = t * t * (3 - 2 * t);
      if (elapsed >= 1150) {
        this._wearRun = null;
        this._wearTimer = null;
      }
      this.paint();
      if (key === 'filmcase' && elapsed >= 240 && !tookPhoto) {
        tookPhoto = true;
        this.takeCloudPortrait(run);
      }
      if (elapsed < 1150) {
        this._wearTimer = setTimeout(draw, 65);
      }
    };
    draw();
  },
  takeCloudPortrait(run) {
    this._wearPhoto = run;
    const failed = () => {
      if (this._wearPhoto === run) {
        this.setData({ wearLine: '这张没洗出来，再拍拍小相机吧。' });
      }
    };
    if (!this._surface || !this.data.ready || !wx.canvasToTempFilePath) {
      return failed();
    }
    wx.canvasToTempFilePath(
      {
        canvas: this._surface,
        fileType: 'png',
        success: ({ tempFilePath }) => {
          if (this._wearPhoto === run) {
            this.setData({ instantPhoto: tempFilePath, wearLine: '拍好啦，这张给你。' });
          }
        },
        fail: failed,
      },
      this,
    );
  },
  seeCloudPortrait() {
    const photo = this.data.instantPhoto;
    if (photo) {
      wx.previewImage({ current: photo, urls: [photo] });
    }
  },
};
module.exports = { wardrobeActions, availableActions, hitWear, actionMethods };
