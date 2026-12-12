const { withButtonPress } = require('../../modules/presentation/button-press');
const {
  createAppShare,
  enableAppShare,
  prepareSharedPage,
} = require('../../modules/share/app-share');
const { createCloudTaskController } = require('../../modules/tasks/cloud');
const { createTaskDemoService } = require('../../modules/tasks/demo');
const environment = require('../../config/environment.local');
const { isExperience } = require('../../config/experience');
const { createCloudSession } = require('../../modules/account/cloud-session');
const { createTaskOutbox } = require('../../modules/tasks/outbox');
const publicTaskService = require('../../modules/tasks/service');
const { hasRememberedLogin } = require('../../modules/account/login-memory');
const {
  navigateOnce,
  resetPageNavigation,
  pausePageNavigation,
} = require('../../modules/system/page-navigation');
const { createPrivateTaskService } = require('../../modules/tasks/service');
const {
  clientCapabilities,
  expansionPreviewReady,
  expansionCloudReady,
} = require('../../modules/system/capabilities');
const { syncLeaveGuard } = require('../../modules/system/leave-guard');
const { syncTab } = require('../../modules/presentation/jiaqi-design');
const {
  pullWorkspaceRefresh,
  finishWorkspaceRefresh,
} = require('../../modules/expansion/workspace-refresh');

const ERROR_COPY = {
  UNAUTHENTICATED: '游客可以浏览建议；选择、完成、替换、跳过和历史需要登录。',
  INVALID_INPUT: '这项任务操作在当前状态下不可用。',
  CONFLICT: '同一个演示请求不能修改成另一项操作。',
};

const pageDefinition = {
  ...createAppShare({ route: 'pages/tasks/index' }),
  data: {
    expansionAvailable: expansionPreviewReady(environment),
    expansionCloud: expansionCloudReady(environment),
    campusView: 'campus',
    isExperience: isExperience(environment),
    isDemo: false,
    isCloud: false,
    loading: false,
    busy: false,
    retryPending: false,
    storageBlocked: false,
    writeBlocked: true,
    tasksReadOnly: false,
    tasksClosed: false,
    taskListLoaded: false,
    historyLoaded: false,
    quickEntries: [],
    view: 'suggestions',
    isAuthenticated: false,
    modeLabel: '游客浏览',
    toggleLabel: '进入本地登录演示',
    suggestions: [],
    history: [],
    historyHasMore: false,
    historyLoadingMore: false,
    historyMoreError: '',
    notice: '',
    noticeType: 'info',
  },

  onLoad(query = {}) {
    const capability = clientCapabilities(environment).tasks;
    const entryQuery = capability.state === 'available' ? query : { ...query, view: 'suggestions' };
    if (
      prepareSharedPage(
        this,
        typeof wx === 'undefined' ? null : wx,
        environment,
        'pages/tasks/index',
        entryQuery,
      )
    ) {
      return;
    }
    if (this.data.expansionCloud || this.data.expansionAvailable) {
      wx.setNavigationBarTitle?.({ title: '校园' });
      return;
    }
    this._disposed = false;
    this._hidden = false;
    this._connectSequence = 0;
    this._loginReturnTo =
      query.view === 'history' ? '/pages/tasks/index?view=history' : '/pages/tasks/index';
    if (capability.state === 'unavailable') {
      this.setData({ tasksClosed: true });
      return;
    }
    const isDemo = environment.journalDemo === true && environment.cloudEnabled === false;
    this.setData({
      isDemo,
      tasksReadOnly: capability.state === 'readOnly',
      view: capability.state !== 'readOnly' && query.view === 'history' ? 'history' : 'suggestions',
    });
    if (!isDemo) {
      if (environment.cloudEnabled === true) {
        this.setData({ isCloud: true, modeLabel: '云服务模式', notice: '' });
        const taskCapability = clientCapabilities(environment).tasks;
        const pilot =
          taskCapability.state === 'available' &&
          environment.cloudEnabled === true &&
          typeof environment.cloudEnvId === 'string' &&
          Boolean(environment.cloudEnvId.trim()) &&
          environment.trustedSessionEnabled === true;
        this._cloudSession = pilot ? createCloudSession() : null;
        this._cloud = createCloudTaskController({
          api: publicTaskService,
          publish: (patch) => {
            this.setData(patch);
            this._syncLeaveGuard();
          },
          readOnly: capability.state === 'readOnly',
          ...(pilot
            ? {
                session: this._cloudSession,
                api: {
                  ...createPrivateTaskService(),
                  suggestions: () =>
                    this._cloudSession.capture()
                      ? createPrivateTaskService().suggestions()
                      : publicTaskService.suggestions(),
                },
                refreshAfterWrite: true,
                pendingStorage: createTaskOutbox(wx, environment),
              }
            : {}),
        });
        if (pilot) {
          this.connectCloud(false);
        } else {
          this._cloud.load(this.data.view);
          this._cloud.loadChoices();
        }
      }
      return;
    }
    if (this.data.isExperience) {
      this.setData({ notice: '示例任务仅供体验，不读取真实账号；离开页面后清空。' });
    }
    this._service = createTaskDemoService({ seedHistory: !this.data.isExperience });
    this.render();
  },

  selectCampusView(event) {
    const view = event.currentTarget.dataset.view;
    if ((view === 'campus' || view === 'tasks') && view !== this.data.campusView) {
      finishWorkspaceRefresh(this, typeof wx === 'undefined' ? undefined : wx);
      this.setData({ campusView: view, partnerProgressContext: null });
    }
  },

  openPartnerProgress() {
    finishWorkspaceRefresh(this, typeof wx === 'undefined' ? undefined : wx);
    this.setData({ campusView: 'tasks', partnerProgressContext: { focusProgress: true } });
  },

  onPullDownRefresh() {
    const selector = this.data.campusView === 'tasks' ? '#partner-workspace' : '#campus-workspace';
    return pullWorkspaceRefresh(this, typeof wx === 'undefined' ? undefined : wx, selector);
  },

  onShow() {
    if (this.data.shareSinglePage || this._shareLoginRedirected) {
      return;
    }
    enableAppShare(wx);
    resetPageNavigation(this);
    syncTab(this, 1);
    this._hidden = false;
    this._leaveGuardNeedsSync = true;
    if (this._cloud && this._cloudNeedsRefresh) {
      this._cloudNeedsRefresh = false;
      if (this._cloudSession) {
        this.connectCloud(true);
      } else {
        this._cloud.resume(this.data.view);
      }
    }
    if (this._service) {
      this.render();
    }
    this._syncLeaveGuard();
  },
  _syncLeaveGuard() {
    if (
      !this._hidden &&
      !this._disposed &&
      !this.data.shareSinglePage &&
      !this._shareLoginRedirected
    ) {
      const pending =
        this._cloud?.getWorkStatus?.().pending || this.data.busy || this.data.retryPending;
      syncLeaveGuard(this, wx, pending ? '操作尚未确认，请完成或重试后再离开。' : '');
    }
  },

  getWorkStatus() {
    return this._cloud?.getWorkStatus?.();
  },
  onHide() {
    finishWorkspaceRefresh(this, typeof wx === 'undefined' ? undefined : wx);
    this._hidden = true;
    pausePageNavigation(this);
    this._connectSequence++;
    if (this._cloud) {
      this._cloudNeedsRefresh = true;
      this._cloud.suspend();
    }
  },

  onUnload() {
    finishWorkspaceRefresh(this, typeof wx === 'undefined' ? undefined : wx);
    this._disposed = true;
    this._leaveGuardNeedsSync = true;
    syncLeaveGuard(this, wx, '');
    this._connectSequence++;
    if (this._cloudSession) {
      this._cloudSession.dispose();
    }
    if (this._cloud) {
      this._cloud.suspend();
      this._cloud.dispose();
    }
    if (this._service) {
      this._service.clear();
    }
  },

  async connectCloud(resume) {
    const sequence = ++this._connectSequence;
    const guest =
      environment.explicitWechatLogin === true &&
      !this._cloudSession.capture() &&
      !hasRememberedLogin(wx);
    if (!guest) {
      await this._cloudSession.refresh();
    }
    if (this._disposed || this._hidden || sequence !== this._connectSequence) {
      return;
    }
    const ready = Boolean(this._cloudSession.capture());
    this.setData({
      isAuthenticated: ready,
      modeLabel:
        environment.releaseProfile === 'production'
          ? ready
            ? '私人云端任务'
            : '账号尚未就绪'
          : ready
            ? '本人受限云测试'
            : '本人云测试未就绪',
    });
    if (!ready) {
      this.setData({ view: 'suggestions', writeBlocked: true, loading: false });
      if (resume) {
        await this._cloud.resume('suggestions');
      } else {
        await Promise.all([this._cloud.load('suggestions'), this._cloud.loadChoices()]);
      }
      return;
    }
    if (resume) {
      await this._cloud.resume(this.data.view);
    } else {
      await Promise.all([this._cloud.load(this.data.view), this._cloud.loadChoices()]);
    }
  },

  render() {
    const authenticated = this._service.isAuthenticated();
    this.setData({
      isAuthenticated: authenticated,
      modeLabel: this.data.isExperience
        ? authenticated
          ? '本次任务体验中'
          : '浏览示例建议'
        : authenticated
          ? '正在使用演示账号'
          : '游客浏览',
      toggleLabel: this.data.isExperience
        ? authenticated
          ? '结束本次体验'
          : '开始本次任务体验'
        : authenticated
          ? '退出本地登录演示'
          : '进入本地登录演示',
      suggestions: this._service.suggestions(),
      history: authenticated ? this._service.getHistory() : [],
    });
  },

  onToggleAuth() {
    if (!this._service || this.data.tasksReadOnly) {
      return;
    }
    const authenticated = this._service.setAuthenticated(!this._service.isAuthenticated());
    this.setData({
      view: authenticated ? this.data.view : 'suggestions',
      notice: this.data.isExperience
        ? authenticated
          ? '仅操作本页的示例任务，离开后清空；未连接真实账号。'
          : '体验已结束，任务状态不再显示。'
        : authenticated
          ? '当前是合成账号登录态；写入只存在内存，不代表真实云端成功。'
          : '已退出本地登录演示；私人任务状态和历史不再显示。',
      noticeType: 'info',
    });
    this.render();
  },

  onWechatLogin() {
    if (
      this._hidden ||
      this._disposed ||
      this.data.tasksClosed ||
      this.data.tasksReadOnly ||
      this.data.shareSinglePage ||
      this._shareLoginRedirected
    ) {
      return;
    }
    navigateOnce(
      this,
      wx,
      '/pages/login/index?returnTo=' +
        encodeURIComponent(this._loginReturnTo || '/pages/tasks/index'),
    );
  },

  onOpenActivity(event) {
    this._openActivityFor(event.currentTarget.dataset.taskId);
  },
  _openActivityFor(
    taskId,
    destination = this.data.suggestions.find((item) => item.id === taskId && item.canComplete)
      ?.destination,
  ) {
    if (
      this._hidden ||
      this._disposed ||
      this.data.shareSinglePage ||
      this._shareLoginRedirected ||
      this.data.tasksClosed ||
      this.data.tasksReadOnly ||
      this.data.busy ||
      this.data.retryPending ||
      !this.data.isAuthenticated
    ) {
      return;
    }
    if (destination === 'campus') {
      navigateOnce(this, wx, '/pages/campus/index?fromTask=1&taskId=' + encodeURIComponent(taskId));
    } else if (destination === 'journal') {
      navigateOnce(this, wx, '/pages/record/index?fromTask=1');
    }
  },

  onQuickChoice(event) {
    if (this._hidden || this._disposed || this.data.busy || this.data.retryPending) {
      return;
    }
    const kind = event.currentTarget.dataset.kind;
    if (!this.data.quickEntries.some((item) => item.kind === kind && item.enabled)) {
      return;
    }
    if (kind === 'tasks') {
      this.setData({ view: 'suggestions' });
      this.onRetry();
    }
  },

  onRetry() {
    if (this._hidden || this._disposed || this.data.shareSinglePage || this._shareLoginRedirected) {
      return;
    }
    if (this._cloud) {
      if (this._cloudSession && !this._cloudSession.capture()) {
        return this.connectCloud(true);
      }
      // Reading local storage can reveal a pending request. Only the explicit
      // retry button may send it after the page has shown that request state.
      return this.data.retryPending ? this._cloud.retry() : this._cloud.load(this.data.view);
    }
  },

  onLoadMoreHistory() {
    if (this._cloud && !this._disposed && !this._hidden && this.data.view === 'history') {
      return this._cloud.loadMoreHistory();
    }
  },

  onView(event) {
    if (
      this._hidden ||
      this._disposed ||
      this.data.tasksClosed ||
      this.data.shareSinglePage ||
      this._shareLoginRedirected
    ) {
      return;
    }
    if (this._cloud) {
      const view = event.currentTarget.dataset.view;
      if (view === 'history' && this.data.tasksReadOnly) {
        return this._cloud.load(view);
      }
      if (!['suggestions', 'history'].includes(view) || this.data.busy || this.data.retryPending) {
        return;
      }
      this.setData({ view });
      return this._cloud.load(view);
    }
    if (!this._service || this.data.tasksReadOnly) {
      return;
    }
    const view = event.currentTarget.dataset.view;
    if (view !== 'suggestions' && view !== 'history') {
      return;
    }
    if (view === 'history' && !this._service.isAuthenticated()) {
      this.setData({
        view,
        notice: ERROR_COPY.UNAUTHENTICATED,
        noticeType: 'warning',
      });
      return;
    }
    this.setData({ view });
  },

  async onTaskAction(event) {
    if (
      this._hidden ||
      this._disposed ||
      this.data.tasksClosed ||
      this.data.tasksReadOnly ||
      this.data.busy ||
      this.data.loading ||
      this.data.retryPending ||
      this.data.shareSinglePage
    ) {
      return;
    }
    const { taskId, action } = event.currentTarget.dataset;
    if (this._cloud) {
      const scope = this._cloudSession?.capture();
      const sequence = this._connectSequence;
      const destination = this.data.suggestions.find((task) => task.id === taskId)?.destination;
      const confirmed = await this._cloud.transition(taskId, action);
      if (
        confirmed &&
        action === 'select' &&
        sequence === this._connectSequence &&
        scope &&
        this._cloudSession?.isCurrent(scope)
      ) {
        this._openActivityFor(taskId, destination);
      }
      return;
    }
    if (!this._service) {
      return;
    }
    try {
      const result = this._service.transition({ taskId, action });
      const copy = {
        select: '已选择这项合成任务。',
        complete: result.idempotent ? '这项任务已经完成。' : '已记录为完成（仅本地演示）。',
        replace: '已替换这项任务，可以选择其他建议。',
        skip: '已跳过这项任务，可以稍后再选。',
      };
      this.setData({ notice: copy[action], noticeType: 'success' });
      this.render();
      if (action === 'select') {
        this._openActivityFor(taskId);
      }
    } catch (error) {
      const code = error && error.code;
      this.setData({
        notice: ERROR_COPY[code] || '任务操作未完成；演示没有写入云端。',
        noticeType: 'warning',
      });
    }
  },
};

Page(withButtonPress(pageDefinition));
