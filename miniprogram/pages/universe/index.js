const { takeSillCalendarRequest } = require('../../modules/garden/sill-navigation');
const { withButtonPress } = require('../../modules/presentation/button-press');
const {
  createAppShare,
  enableAppShare,
  prepareSharedPage,
} = require('../../modules/share/app-share');
// Weather Universe · 回顾与天气宇宙（Zhifeng Dai）。
// 演示模式（journalDemo 且云关闭）下提供：月历（W1 Z02）、月份档案/分布时间线入口（Z03/Z04）、
// 装饰与素材失败降级（W1 Z05）。云模式走校验后的私人只读服务，未连接时不展示模拟记录。
const environment = require('../../config/environment.local');
const { activeGardenKey } = require('../../modules/garden/storage-key');
const { cloudSessionState } = require('../../services/session-state');
const { getWorkspace } = require('../../modules/expansion/workspace-client');
const { expansionLoginUrl } = require('../../modules/expansion/login-return');
const { isExperience } = require('../../config/experience');
const { businessDate, isBusinessDate } = require('../../shared/date');
const { AppError } = require('../../shared/result');
const { reviewStore } = require('../../modules/review/demo-store');
const { reviewDemoService } = require('../../modules/review/demo-service');
const { STICKER_CATALOG } = require('../../modules/review/demo-data');
const { LIMITS, WEATHER_TYPES } = require('../../shared/constants');
const { syncTab } = require('../../modules/presentation/jiaqi-design');
const { reviewReader, reviewErrorMessage } = require('../../modules/review/reader');
const reviewCloudService = require('../../modules/review/service');
const { weatherView } = require('../../modules/review/presentation');

const GARDEN_TOTAL = 14;
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const STICKER_LABELS = Object.freeze({
  STICKER_STAR: '星星',
  STICKER_MOON: '月亮',
  STICKER_LEAF: '叶子',
  STICKER_UMBRELLA: '雨伞',
  STICKER_CAT: '小猫',
  STICKER_BALLOON: '气球',
});
const BACKGROUND_LABELS = Object.freeze({
  BACKGROUND_SKY_DAY: '晴空',
  BACKGROUND_SKY_NIGHT: '夜空',
});

function stopPullIndicator() {
  try {
    wx.stopPullDownRefresh?.();
  } catch (_error) {
    // A missing native completion must not lock the next explicit gesture.
  }
}

function readCloudDecoration(result, month) {
  const doc = result && result.data;
  const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
  const seen = new Set();
  if (
    !result ||
    result.ok !== true ||
    !doc ||
    Array.isArray(doc) ||
    doc.month !== month ||
    !Number.isSafeInteger(doc.version) ||
    doc.version < 0 ||
    !Array.isArray(doc.stickers) ||
    doc.stickers.length > LIMITS.staticStickers ||
    (doc.backgroundId !== null && !validId(doc.backgroundId)) ||
    (doc.version === 0 && (doc.stickers.length > 0 || doc.backgroundId !== null)) ||
    doc.stickers.some((sticker) => {
      if (
        !sticker ||
        Array.isArray(sticker) ||
        !validId(sticker.stickerId) ||
        (sticker.targetEntryId !== undefined && !validId(sticker.targetEntryId))
      ) {
        return true;
      }
      const key = sticker.stickerId + '|' + (sticker.targetEntryId || '');
      if (seen.has(key)) {
        return true;
      }
      seen.add(key);
      return false;
    })
  ) {
    throw new AppError('INVALID_RESPONSE', '装饰结果不完整。');
  }
  return doc;
}

function monthOf(date) {
  return date.slice(0, 7);
}

function shiftMonth(month, offset) {
  const [year, monthNumber] = month.split('-').map(Number);
  const shifted = Math.max(0, Math.min(9999 * 12 + 11, year * 12 + monthNumber - 1 + offset));
  return (
    String(Math.floor(shifted / 12)).padStart(4, '0') +
    '-' +
    String((shifted % 12) + 1).padStart(2, '0')
  );
}

function monthLabel(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return year + '年' + monthNumber + '月';
}

// 生成真实月份网格：起始留白 + 每日格子。无记录日期只保留日期数字，不显示任何天气标识，
// 明确区别于“阴天”（CLOUDY 只在有记录的日期出现）。
function buildWeeks(month, entries, today) {
  const first = new Date(month + '-01T00:00:00.000Z');
  const firstWeekday = (first.getUTCDay() + 6) % 7;
  first.setUTCMonth(first.getUTCMonth() + 1);
  first.setUTCDate(0);
  const daysInMonth = first.getUTCDate();
  const byDate = new Map(entries.map((entry) => [entry.date, entry]));
  const cells = [];
  for (let index = 0; index < firstWeekday; index += 1) {
    cells.push({ key: 'lead-' + index, blank: true });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = month + '-' + String(day).padStart(2, '0');
    const entry = byDate.get(date);
    const isToday = date === today;
    if (entry) {
      const view = weatherView(entry.weather, entry.weatherName);
      cells.push({
        key: entry.id,
        date,
        day,
        recorded: true,
        id: entry.id,
        icon: view.icon,
        label: view.label,
        recordCount: Number.isInteger(entry.count) && entry.count > 1 ? entry.count : 1,
        weather: entry.weather,
        isToday,
      });
    } else {
      cells.push({ key: date, date, day, recorded: false, isToday });
    }
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: 'tail-' + cells.length, blank: true });
  }
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

const { subscribeReviewSession } = require('../../modules/review/session-boundary');
const {
  navigateOnce,
  resetPageNavigation,
  pausePageNavigation,
} = require('../../modules/system/page-navigation');

const pageDefinition = {
  ...createAppShare({ route: 'pages/universe/index' }),
  data: {
    isExperience: isExperience(environment),
    isProduction: environment.releaseProfile === 'production',
    isDemo: false,
    reviewEnabled: false,
    weekdays: WEEKDAYS,
    month: '',
    currentMonth: monthOf(businessDate()),
    canNextMonth: true,
    gardenTotal: GARDEN_TOTAL,
    monthLabel: '',
    weeks: [],
    monthRecordCount: 0,
    monthSummary: '',
    calendarBusy: false,
    calendarError: '',
    expansionNeedsLogin: false,
    today: '',
    decorationEnabled: true,
    decorationPanel: false,
    decorationVersion: 0,
    decorationStickers: [],
    decorationBackground: '',
    decorationFailed: false,
    decorationNote: '',
    decorationBusy: false,
    decorationLoading: false,
    decorationReady: false,
    decorationLimit: LIMITS.staticStickers,
    decorationState: '',
    decorationStateText: '',
  },
  onLoad(options = {}) {
    if (
      prepareSharedPage(
        this,
        typeof wx === 'undefined' ? null : wx,
        environment,
        'pages/universe/index',
        options,
      )
    ) {
      return;
    }
    const isDemo = environment.journalDemo === true && environment.cloudEnabled === false;
    this._pageVisible = true;
    this._pullRefresh = null;
    this._demo = isDemo;
    this._preview = getWorkspace(environment, typeof wx === 'undefined' ? undefined : wx);
    this._enabled = !!this._preview || isDemo || environment.cloudEnabled === true;
    this._service = isDemo ? reviewDemoService : reviewReader;
    this._requestSeq = 0;
    this._decorationSeq = 0;
    this._assetFailed = false;
    const today = businessDate();
    const currentMonth = monthOf(today);
    this.setData({
      isDemo,
      expansionAvailable: !!this._preview,
      reviewEnabled: this._enabled,
      today,
      currentMonth,
    });
    const month =
      typeof options.month === 'string' && isBusinessDate(options.month + '-01')
        ? options.month
        : currentMonth;
    if (this._preview) {
      wx.setNavigationBarTitle?.({ title: '回顾' });
      this._reloadAll(month);
      return;
    }
    if (isDemo) {
      this._unsubscribe = reviewStore.subscribe(() => this._onSourceChanged());
    } else if (this._enabled) {
      this._unsubscribe = subscribeReviewSession(() => {
        this.refreshGardenCount();
        this._finishPullRefresh();
        this._requestSeq += 1;
        this._decorationSeq += 1;
        this.setData({
          weeks: [],
          monthRecordCount: 0,
          monthSummary: '',
          emotionSummary: null,
          calendarBusy: false,
          calendarError: '登录状态已变化，请重新读取。',
          decorationVersion: 0,
          decorationStickers: [],
          decorationBackground: '',
          decorationLoading: false,
          decorationReady: false,
          decorationBusy: false,
          decorationState: '',
          decorationStateText: '',
          decorationNote: '',
        });
      });
    }
    if (this._enabled) {
      this._reloadAll(month);
    }
  },
  refreshGardenCount() {
    let gardenCount = null;
    try {
      const key = activeGardenKey(environment, this._preview, cloudSessionState);
      const saved = wx.getStorageSync?.(key);
      if ([1, 2, 3].includes(saved?.version) && Array.isArray(saved.cleared)) {
        gardenCount = saved.cleared.length;
      }
    } catch {
      // The preview can still open the garden's storage recovery UI.
    }
    this.setData({ gardenCount });
  },
  onShow() {
    resetPageNavigation(this);
    if (takeSillCalendarRequest()) {
      this.onSelectCalendar();
    }
    if (this.data.shareSinglePage || this._shareLoginRedirected) {
      return;
    }
    enableAppShare(wx);
    this.refreshGardenCount();
    syncTab(this, 2);
    this._pageVisible = true;
    this._suspended = false;
    const today = businessDate();
    const currentMonth = monthOf(today);
    this.setData({
      today,
      currentMonth,
      canNextMonth: !this._preview || this._currentMonth < currentMonth,
    });
    if (this._enabled && this._currentMonth && !this.data.calendarBusy) {
      this._reloadAll(this._currentMonth);
    }
  },
  onToggleDecorationPanel() {
    const panel = !this.data.decorationPanel;
    this.setData({ decorationPanel: panel });
    if (
      panel &&
      !this._demo &&
      this._enabled &&
      this._currentMonth &&
      this.data.decorationState !== 'unimplemented'
    ) {
      this._loadCloudDecoration(this._currentMonth);
    }
  },
  onHide() {
    this._finishPullRefresh();
    this._pageVisible = false;
    pausePageNavigation(this);
    if (!this._demo) {
      this._suspended = true;
      this._requestSeq += 1;
      this._decorationSeq += 1;
      this.setData({
        weeks: [],
        monthRecordCount: 0,
        monthSummary: '',
        emotionSummary: null,
        calendarBusy: false,
        decorationState: '',
        decorationStateText: '',
        decorationVersion: 0,
        decorationStickers: [],
        decorationBackground: '',
        decorationLoading: false,
      });
    } else {
      // 演示模式离开页面不再保留进行中的读取：令牌失效后旧响应不得回填，
      // 返回本页时 onShow 重新读取当前月份（与云模式一致）。
      this._requestSeq += 1;
      this._decorationSeq += 1;
      if (this.data.calendarBusy || this.data.decorationLoading) {
        this.setData({ calendarBusy: false, decorationLoading: false });
      }
    }
  },
  onRetry() {
    return this._loadMonth(this._currentMonth);
  },
  onPullDownRefresh() {
    if (!this._pageVisible || this.data.shareSinglePage || this._shareLoginRedirected) {
      return Promise.resolve(false);
    }
    if (this._pullRefresh) {
      return this._pullRefresh.promise;
    }
    if (
      !this._enabled ||
      !this._currentMonth ||
      this.data.calendarBusy ||
      this.data.decorationBusy ||
      this.data.decorationLoading
    ) {
      stopPullIndicator();
      return Promise.resolve(false);
    }
    const operation = { month: this._currentMonth };
    this._pullRefresh = operation;
    operation.promise = (async () => {
      try {
        if (this.data.expansionAvailable && this.data.showWeatherCards) {
          const workspace = this.selectComponent('#mood-workspace');
          return workspace && !workspace.data.busy
            ? Boolean(await workspace.retryReading())
            : false;
        }
        const loaded = await this._loadMonth(operation.month);
        if (
          !loaded ||
          this._pullRefresh !== operation ||
          !this._pageVisible ||
          operation.month !== this._currentMonth
        ) {
          return false;
        }
        if (this._demo && !this._preview) {
          await this._loadDecoration(operation.month);
        } else if (this.data.decorationPanel && this.data.decorationState !== 'unimplemented') {
          await this._loadCloudDecoration(operation.month);
        }
        return (
          this._pullRefresh === operation &&
          this._pageVisible &&
          operation.month === this._currentMonth
        );
      } catch (_error) {
        if (this._pullRefresh === operation && this._pageVisible) {
          this.setData({ calendarError: '暂时无法刷新，请稍后重试。' });
        }
        return false;
      } finally {
        this._finishPullRefresh(operation);
      }
    })();
    return operation.promise;
  },
  _finishPullRefresh(operation = this._pullRefresh) {
    if (!operation || this._pullRefresh !== operation) {
      return;
    }
    this._pullRefresh = null;
    stopPullIndicator();
  },
  onUnload() {
    this._finishPullRefresh();
    this._pageVisible = false;
    pausePageNavigation(this);
    this._demo = false;
    this._enabled = false;
    this._requestSeq += 1;
    this._decorationSeq += 1;
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
  },
  // 回顾失效事件（W1 Z05）：记录保存/编辑/删除后重新读取当前月份与装饰状态。
  _onSourceChanged() {
    if (this._demo && this._currentMonth) {
      this._reloadAll(this._currentMonth);
    }
  },
  _reloadAll(requestedMonth) {
    if (!this._enabled) {
      return;
    }
    const { currentMonth } = this.data;
    const month = this._preview && requestedMonth > currentMonth ? currentMonth : requestedMonth;
    if (this._currentMonth !== month) {
      this._finishPullRefresh();
      this._decorationNote = '';
    }
    this._currentMonth = month;
    this._loadMonth(month);
    if (this._demo && !this._preview) {
      this._loadDecoration(month);
    } else if (this.data.decorationPanel) {
      this._loadCloudDecoration(month);
    }
  },
  async _loadMonth(month) {
    if (!this._enabled || this._suspended) {
      return false;
    }
    const token = ++this._requestSeq;
    const needsLogin = Boolean(this._preview?.cloud && !this._preview.currentActor());
    this.setData({
      calendarBusy: !needsLogin,
      calendarError: '',
      expansionNeedsLogin: needsLogin,
      month,
      canNextMonth: !this._preview || month < this.data.currentMonth,
      monthLabel: monthLabel(month),
      weeks: [],
      monthRecordCount: 0,
      monthSummary: '',
      emotionSummary: null,
    });
    if (needsLogin) {
      return true;
    }
    try {
      const data = this._preview
        ? await this._previewCalendar(month)
        : (await this._service.calendar(month)).data;
      if (token !== this._requestSeq) {
        return false; // 丢弃迟到的旧月份响应，不覆盖当前视图（R15）。
      }
      this.setData({
        month: data.month,
        monthLabel: monthLabel(data.month),
        weeks: buildWeeks(data.month, data.entries, this.data.today),
        monthRecordCount: data.recordCount,
        monthSummary:
          data.recordCount > 0 ? '本月 ' + data.recordCount + ' 条记录' : '本月暂无记录',
        ...(data.emotionSummary ? { emotionSummary: data.emotionSummary } : {}),
        calendarBusy: false,
      });
      return true;
    } catch (error) {
      if (token !== this._requestSeq) {
        return false;
      }
      const needsLogin = Boolean(this._preview?.cloud && !this._preview.currentActor());
      this.setData({
        calendarBusy: false,
        calendarError: needsLogin ? '' : reviewErrorMessage(error),
        expansionNeedsLogin: needsLogin,
        weeks: [],
        monthRecordCount: 0,
        monthSummary: '',
        emotionSummary: null,
      });
      return false;
    }
  },
  async _previewCalendar(month) {
    const actor = this._preview.currentActor();
    const days = actor
      ? (await this._preview.call(actor, 'journal.days', { month })).filter(
          ({ date }) => monthOf(date) === month,
        )
      : [];
    if (actor !== this._preview.currentActor()) {
      throw new AppError('UNAUTHENTICATED', '请重新查看月历。');
    }
    const counts = {};
    for (const day of days) {
      for (const [code, count] of Object.entries(
        day.distribution || { [day.weather]: day.count },
      )) {
        counts[code] = (counts[code] || 0) + count;
      }
    }
    const recordCount = days.reduce((count, day) => count + day.count, 0);
    const distributionTotal = Object.values(counts).reduce((total, count) => total + count, 0);
    return {
      month,
      recordCount,
      emotionSummary: {
        days: days.length,
        weather: WEATHER_TYPES.filter(({ code }) => counts[code]).map((weather) => ({
          ...weather,
          count: counts[weather.code],
          percent: Math.round((100 * counts[weather.code]) / distributionTotal),
        })),
      },
      entries: days.map((day) => ({ ...day, id: day.date })),
    };
  },
  onRecordToday() {
    navigateOnce(this, wx, '/pages/today/index', 'switchTab');
  },
  onLoginForCalendar() {
    navigateOnce(this, wx, expansionLoginUrl('calendar'));
  },
  onSelectCalendar() {
    this.setData({ showWeatherCards: false });
  },
  onSelectWeatherCards() {
    this.setData({ showWeatherCards: true });
  },
  onPreviousMonth() {
    if (!this._currentMonth || this.data.calendarBusy) {
      return;
    }
    this._reloadAll(shiftMonth(this._currentMonth, -1));
  },
  onNextMonth() {
    if (
      !this._currentMonth ||
      this.data.calendarBusy ||
      (this._preview && this._currentMonth >= this.data.currentMonth)
    ) {
      return;
    }
    this._reloadAll(shiftMonth(this._currentMonth, 1));
  },
  onCurrentMonth() {
    if (!this.data.calendarBusy && this._currentMonth !== this.data.currentMonth) {
      this._reloadAll(this.data.currentMonth);
    }
  },
  onMonthPick(event) {
    const { value } = event.detail;
    if (
      typeof value === 'string' &&
      /^\d{4}-\d{2}$/.test(value) &&
      (!this._preview || value <= this.data.currentMonth)
    ) {
      this._reloadAll(value);
    }
  },
  // 仅记录日期可进入详情；空日期不绑定 id，点击被忽略，保持留白。
  onDayTap(event) {
    const { date, id } = event.currentTarget.dataset;
    if (!id || this.data.calendarBusy || this.data.calendarError || !this._enabled) {
      return;
    }
    if (this._preview) {
      navigateOnce(this, wx, '/pages/record/index?date=' + date);
      return;
    }
    navigateOnce(
      this,
      wx,
      '/pages/review/detail/index?month=' + this._currentMonth + '&date=' + date + '&id=' + id,
    );
  },
  onOpenGarden() {
    navigateOnce(this, wx, '/garden/index');
  },
  onOpenArchive() {
    navigateOnce(
      this,
      wx,
      '/pages/review/archive/index?month=' + (this._currentMonth || monthOf(businessDate())),
    );
  },
  onOpenInsights() {
    navigateOnce(this, wx, '/pages/review/insights/index');
  },
  // Cloud reads remain separate from the demo's versioned write state.
  async _loadCloudDecoration(month) {
    if (!this._enabled || this._suspended || this._demo || !month) {
      return;
    }
    const token = ++this._decorationSeq;
    this.setData({
      decorationState: 'loading',
      decorationStateText: '正在读取本月装饰…',
      decorationVersion: 0,
      decorationStickers: [],
      decorationBackground: '',
    });
    try {
      const result = await reviewCloudService.submit(
        reviewCloudService.createDecorationRequest({ operation: 'get', month }),
      );
      if (token !== this._decorationSeq || month !== this._currentMonth) {
        return;
      }
      const doc = readCloudDecoration(result, month);
      this.setData({
        decorationState: 'available',
        decorationStateText: '',
        decorationVersion: doc.version,
        decorationBackground: doc.backgroundId
          ? BACKGROUND_LABELS[doc.backgroundId] || '已设置背景'
          : '默认背景（未设置）',
        decorationStickers: doc.stickers.map((sticker) => ({
          key: sticker.stickerId + '|' + (sticker.targetEntryId || ''),
          title: STICKER_LABELS[sticker.stickerId] || '贴纸',
          caption: sticker.targetEntryId ? '绑定某日记录' : '月份装饰',
          degraded: false,
        })),
      });
    } catch (error) {
      if (token !== this._decorationSeq || month !== this._currentMonth) {
        return;
      }
      this.setData({
        decorationState:
          error && error.code === 'NOT_IMPLEMENTED' ? 'unimplemented' : 'unavailable',
        decorationStateText:
          error && error.code === 'NOT_IMPLEMENTED'
            ? '云端装饰服务尚未开放，装饰暂不可读写；月历、档案与统计不受影响。'
            : '装饰状态读取失败，已降级为默认展示；月历与记录不受影响。',
        decorationStickers: [],
        decorationBackground: '',
      });
    }
  },
  // ---------- 装饰与素材失败降级（W1 Z05） ----------
  async _loadDecoration(month) {
    if (!this._demo) {
      return;
    }
    const token = ++this._decorationSeq;
    this._decorationReadyMonth = '';
    this._rawStickers = [];
    this._rawBackgroundId = null;
    this.setData({
      decorationLoading: true,
      decorationReady: false,
      decorationVersion: 0,
      decorationStickers: [],
      decorationBackground: '',
      decorationNote: '正在读取本月装饰…',
    });
    try {
      const result = await reviewDemoService.decorations({ operation: 'get', month });
      if (token !== this._decorationSeq) {
        return;
      }
      this._renderDecoration(result.data);
    } catch (_error) {
      if (token !== this._decorationSeq) {
        return;
      }
      // 装饰读取失败不影响月历；按降级规则显示默认状态。
      this.setData({
        decorationStickers: [],
        decorationBackground: '',
        decorationNote: '装饰状态读取失败，已降级为默认背景；月历与记录不受影响。',
      });
    } finally {
      if (this._demo && token === this._decorationSeq) {
        this.setData({ decorationLoading: false });
      }
    }
  },
  onRetryDecoration() {
    if (
      !this._demo &&
      this._enabled &&
      !this._suspended &&
      this.data.decorationState !== 'loading'
    ) {
      return this._loadCloudDecoration(this._currentMonth);
    }
    if (
      this._demo &&
      this._currentMonth &&
      !this.data.decorationBusy &&
      !this.data.decorationLoading
    ) {
      return this._loadDecoration(this._currentMonth);
    }
  },
  _renderDecoration(doc) {
    if (
      !doc ||
      doc.month !== this._currentMonth ||
      !Number.isSafeInteger(doc.version) ||
      doc.version < 0 ||
      !Array.isArray(doc.stickers)
    ) {
      throw new Error('装饰结果不完整，请重新读取。');
    }
    this._decorationReadyMonth = doc.month;
    // 保留服务端原始装饰数据，供再次替换时使用；界面展示与原始数据分离，降级不影响数据。
    this._rawStickers = doc.stickers.map((sticker) => ({ ...sticker }));
    this._rawBackgroundId = doc.backgroundId;
    const stickers = doc.stickers.map((sticker) => ({
      key: sticker.stickerId + '|' + (sticker.targetEntryId || ''),
      title: this._assetFailed ? '素材未加载' : STICKER_LABELS[sticker.stickerId] || '贴纸',
      caption: sticker.targetEntryId ? '绑定某日记录' : '月份装饰',
      degraded: this._assetFailed,
    }));
    this.setData({
      decorationReady: true,
      decorationEnabled: reviewDemoService.getDecorationsPreference(),
      decorationVersion: doc.version,
      decorationStickers: stickers,
      decorationBackground: this._assetFailed
        ? '默认背景'
        : BACKGROUND_LABELS[doc.backgroundId] || '默认背景（未设置）',
      decorationFailed: this._assetFailed,
      decorationNote: this._decorationNote || '',
    });
  },
  onToggleDecoration() {
    if (!this._demo) {
      return;
    }
    const enabled = reviewDemoService.setDecorationsPreference(!this.data.decorationEnabled);
    // 关闭装饰属于偏好：不删除配置、不改日记；月历与记录展示不受影响。
    this._decorationNote = enabled
      ? '装饰已开启。'
      : '装饰已关闭：不再显示装饰内容，配置仍保留，记录与月历不受影响。';
    this._loadDecoration(this._currentMonth);
  },
  onSimulateAssetFailure() {
    if (!this._demo) {
      return;
    }
    this._assetFailed = !this._assetFailed;
    // 素材加载失败降级：以天气文字与默认背景呈现，核心回顾功能保持可用。
    this._decorationNote = this._assetFailed
      ? '已模拟素材加载失败：贴纸与背景降级为文字与默认样式，回顾功能不受影响。'
      : '装饰已恢复。';
    this._loadDecoration(this._currentMonth);
  },
  async onAddSticker() {
    if (
      !this._demo ||
      this.data.decorationBusy ||
      this.data.decorationLoading ||
      !this.data.decorationReady ||
      !this.data.decorationEnabled ||
      this._decorationReadyMonth !== this._currentMonth
    ) {
      return;
    }
    const stickers = this._rawStickers || [];
    const stickerId = STICKER_CATALOG.find(
      (id) => !stickers.some((sticker) => sticker.stickerId === id && !sticker.targetEntryId),
    );
    if (stickers.length >= LIMITS.staticStickers || !stickerId) {
      this._decorationNote =
        '本月最多添加 ' + LIMITS.staticStickers + ' 枚贴纸，可重置后重新添加。';
      this.setData({ decorationNote: this._decorationNote });
      return;
    }
    const month = this._currentMonth;
    const token = ++this._decorationSeq;
    this.setData({ decorationBusy: true });
    try {
      const result = await reviewDemoService.decorations({
        operation: 'replace',
        month,
        expectedVersion: this.data.decorationVersion,
        stickers: [...stickers, { stickerId }],
        backgroundId: this._rawBackgroundId || null,
      });
      if (token !== this._decorationSeq) {
        return;
      }
      this._decorationNote = '已添加演示贴纸（合成素材，正式素材安排在后续周）。';
      this._renderDecoration(result.data);
    } catch (error) {
      if (token !== this._decorationSeq) {
        return;
      }
      this._decorationNote =
        error && error.code === 'CONFLICT'
          ? '装饰版本已变化，已为你读取最新状态，请重试。'
          : error && error.message
            ? error.message
            : '装饰更新失败。';
      this._loadDecoration(this._currentMonth);
    } finally {
      if (this._demo) {
        this.setData({ decorationBusy: false });
      }
    }
  },
  async onResetDecoration() {
    if (
      !this._demo ||
      this.data.decorationBusy ||
      this.data.decorationLoading ||
      !this.data.decorationReady ||
      !this.data.decorationEnabled ||
      this._decorationReadyMonth !== this._currentMonth
    ) {
      return;
    }
    const month = this._currentMonth;
    const token = ++this._decorationSeq;
    this.setData({ decorationBusy: true });
    try {
      const result = await reviewDemoService.decorations({
        operation: 'reset',
        month,
        expectedVersion: this.data.decorationVersion,
      });
      if (token !== this._decorationSeq) {
        return;
      }
      this._decorationNote = '装饰已重置为空；日记与偏好不受影响。';
      this._renderDecoration(result.data);
    } catch (error) {
      if (token !== this._decorationSeq) {
        return;
      }
      this._decorationNote =
        error && error.code === 'CONFLICT'
          ? '装饰版本已变化，已为你读取最新状态，请重试。'
          : error && error.message
            ? error.message
            : '装饰重置失败。';
      this._loadDecoration(this._currentMonth);
    } finally {
      if (this._demo) {
        this.setData({ decorationBusy: false });
      }
    }
  },
};

Page(withButtonPress(pageDefinition));
