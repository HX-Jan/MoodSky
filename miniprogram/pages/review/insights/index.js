const { withButtonPress } = require('../../../modules/presentation/button-press');
const {
  createAppShare,
  enableAppShare,
  prepareSharedPage,
} = require('../../../modules/share/app-share');
// 分布与时间线（W1 Z04）。三项统计展示规则：
// 1) 分母始终为实际记录数 recordCount（不是窗口天数）；2) 缺失日期留白，不补天气；
// 3) 记录不足 3 条不输出趋势结论。支持固定合成样例（0/2/3 条）与这次体验的记录两种来源，
// 以及 7/30/90 天窗口切换，便于 Yuen、Xiang Hong 核对统计口径。
const environment = require('../../../config/environment.local');
const { isExperience } = require('../../../config/experience');
const { REVIEW_WINDOWS } = require('../../../shared/constants');
const { subscribeReviewSession } = require('../../../modules/review/session-boundary');
const { reviewStore, createLocalStore } = require('../../../modules/review/demo-store');
const {
  reviewDemoService,
  createReviewDemoService,
} = require('../../../modules/review/demo-service');
const { INSIGHT_FIXTURES, INSIGHT_FIXTURE_NOW } = require('../../../modules/review/demo-data');
const {
  createReviewReader,
  reviewReader,
  reviewErrorMessage,
} = require('../../../modules/review/reader');

const SAMPLES = [
  { id: 'live', label: '这次体验的记录' },
  ...Object.entries(INSIGHT_FIXTURES).map(([id, fixture]) => ({
    id,
    label: fixture.entries.length + ' 条记录示例',
  })),
];

function fixtureService(sampleId) {
  const fixture = INSIGHT_FIXTURES[sampleId];
  const store = createLocalStore(
    fixture.entries.map((entry) => JSON.parse(JSON.stringify(entry))),
    7,
  );
  const fixedNow = () => new Date(INSIGHT_FIXTURE_NOW);
  return createReviewDemoService({ now: fixedNow, store });
}

const pageDefinition = {
  ...createAppShare({ route: 'pages/review/insights/index' }),
  data: {
    isExperience: isExperience(environment),
    isDemo: false,
    reviewEnabled: false,
    samples: SAMPLES,
    sampleId: 'live',
    windows: REVIEW_WINDOWS.map((days) => ({ days, label: days + ' 天' })),
    windowDays: 7,
    metaText: '',
    blankText: '',
    distRows: [],
    distributionEmpty: false,
    timelineItems: [],
    trendEligible: false,
    loading: false,
    error: '',
  },
  onLoad(options = {}) {
    if (
      prepareSharedPage(
        this,
        typeof wx === 'undefined' ? null : wx,
        environment,
        'pages/review/insights/index',
        options,
      )
    ) {
      return;
    }
    this._seq = 0;
    this._disposed = false;
    const isDemo = environment.journalDemo === true && environment.cloudEnabled === false;
    this._enabled = isDemo || environment.cloudEnabled === true;
    this.setData({ isDemo, reviewEnabled: this._enabled });
    const days = Number(options.days);
    if (REVIEW_WINDOWS.includes(days)) {
      this.setData({ windowDays: days });
    }
    if (isDemo) {
      this._unsubscribe = reviewStore.subscribe(() => this._reload());
    } else if (this._enabled) {
      this._unsubscribe = subscribeReviewSession(() => {
        this._seq += 1;
        this.setData({
          distRows: [],
          timelineItems: [],
          metaText: '',
          blankText: '',
          trendEligible: false,
          distributionEmpty: false,
          loading: false,
          error: '登录状态已变化，请重新读取。',
        });
      });
    }
    if (this._enabled && !this.data.loading) {
      this._reload();
    }
  },
  onShow() {
    if (this.data.shareSinglePage || this._shareLoginRedirected) {
      return;
    }
    enableAppShare(wx);
    this._suspended = false;
    if (this._enabled && !this.data.loading) {
      this._reload();
    }
  },
  onHide() {
    if (!this.data.isDemo) {
      this._suspended = true;
      this._seq += 1;
      this.setData({
        distRows: [],
        timelineItems: [],
        metaText: '',
        blankText: '',
        trendEligible: false,
        loading: false,
      });
    }
  },
  onRetry() {
    return this._reload();
  },
  onUnload() {
    this._disposed = true;
    this._seq += 1;
    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }
  },
  onSampleTap(event) {
    if (!this.data.isDemo || this.data.isExperience) {
      return;
    }
    const id = event.currentTarget.dataset.id;
    if (SAMPLES.some((sample) => sample.id === id) && id !== this.data.sampleId) {
      this.setData({ sampleId: id });
      this._reload();
    }
  },
  onWindowTap(event) {
    const days = Number(event.currentTarget.dataset.days);
    if (REVIEW_WINDOWS.includes(days) && days !== this.data.windowDays) {
      this.setData({ windowDays: days });
      this._reload();
    }
  },
  _service() {
    if (!this.data.isDemo) {
      return reviewReader;
    }
    // 固定样例使用独立数据源与固定时钟；live 使用页面共享演示服务（真实业务日）。
    return this.data.sampleId === 'live' ? reviewDemoService : fixtureService(this.data.sampleId);
  },
  async _reload() {
    if (!this._enabled || this._disposed || this._suspended) {
      return;
    }
    const token = ++this._seq;
    const service = this._service();
    const windowDays = this.data.windowDays;
    this.setData({
      loading: true,
      error: '',
      distRows: [],
      timelineItems: [],
      metaText: '',
      blankText: '',
      trendEligible: false,
    });
    try {
      // Demo and cloud use one validated timeline, including a single window/clock decision.
      const reader = this.data.isDemo ? createReviewReader({ review: service }) : service;
      const { distribution, timeline } = await reader.insights(windowDays);
      if (token !== this._seq) {
        return;
      }
      const dist = distribution.data;
      const line = timeline.data;
      this.setData({
        loading: false,
        metaText:
          dist.startDate +
          ' 至 ' +
          dist.endDate +
          ' · 最近 ' +
          dist.windowDays +
          ' 天 · 共 ' +
          dist.recordCount +
          ' 条',
        blankText:
          dist.recordCount < dist.windowDays
            ? '还有 ' + (dist.windowDays - dist.recordCount) + ' 天没有记录。'
            : '这段时间每天都有记录。',
        distRows: dist.bins.map((bin) => {
          const view = service.weatherView(bin.weather);
          return {
            key: bin.weather,
            icon: view.icon,
            label: view.label,
            count: bin.count,
            percent: dist.recordCount > 0 ? Math.round((bin.count * 100) / dist.recordCount) : 0,
            ratioText: dist.recordCount > 0 ? bin.count + '/' + dist.recordCount + ' 条' : '—',
          };
        }),
        distributionEmpty: dist.recordCount === 0,
        timelineItems: line.items.map((item) => {
          const view = service.weatherView(item.weather, item.weatherName);
          return { key: item.id, date: item.date, icon: view.icon, label: view.label };
        }),
        trendEligible: line.trendEligible,
      });
    } catch (error) {
      if (token !== this._seq) {
        return;
      }
      this.setData({
        loading: false,
        error: reviewErrorMessage(error),
      });
    }
  },
};

Page(withButtonPress(pageDefinition));
