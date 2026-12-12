const { withButtonPress } = require('../../modules/presentation/button-press');
const {
  createAppShare,
  enableAppShare,
  prepareSharedPage,
} = require('../../modules/share/app-share');
const { forgetLogin } = require('../../modules/account/login-memory');
const { gardenKey } = require('../../modules/garden/storage-key');
const api = require('../../services/api');
const environment = require('../../config/environment.local');
const { cloudSessionState } = require('../../services/session-state');
const { ensureCloudSession } = require('../../modules/account/cloud-session');
const { createProductionAccountController } = require('../../modules/account/production');
const { createTaskOutbox } = require('../../modules/tasks/outbox');
const { createCheckinOutbox } = require('../../modules/campus/checkin-outbox');
const { clientCapabilities } = require('../../modules/system/capabilities');
const { deliverExportFile, exportChannel } = require('../../modules/account/export-file');
const { syncLeaveGuard } = require('../../modules/system/leave-guard');
const pageDefinition = {
  ...createAppShare({ route: 'pages/account/index' }),
  data: {
    authenticated: false,
    phoneLoginEnabled:
      environment.releaseProfile === 'production' && environment.phoneLoginEnabled === true,
    phoneBindingBusy: false,
    phoneBindingNotice: '',
    phoneSignedIn: false,
    phoneAccountLabel: '',
    accountEnabled: false,
    preferencesExpanded: false,
    busy: false,
    preferences: {},
    exportJob: null,
    exportFormat: 'json',
    exportStateLabel: '',
    exportChannel: '',
    exportTextAvailable: false,
    exportPreview: '',
    exportPreviewIndex: 0,
    exportPreviewTotal: 0,
    closure: null,
    pendingKind: '',
    notice: '',
  },
  onLoad(options = {}) {
    if (
      prepareSharedPage(
        this,
        typeof wx === 'undefined' ? null : wx,
        environment,
        'pages/account/index',
        options,
      )
    ) {
      return;
    }
    this._disposed = false;
    this._hidden = false;
    this._exportSaveToken = null;
    this._capabilities = clientCapabilities(environment);
    if (this._capabilities.accountData.state !== 'available') {
      this.setData({ notice: this._capabilities.accountData.description });
      return;
    }
    this.setData({ accountEnabled: true, exportChannel: exportChannel(wx) });
    const call = (action, payload) => api.call(api.createRequest(action, payload));
    this._controller = createProductionAccountController({
      storage: wx,
      onClosed: (scope) => {
        forgetLogin(wx);
        createCheckinOutbox(wx, environment).purge(scope);
        createTaskOutbox(wx, environment).purge(scope);
        wx.removeStorageSync(gardenKey(environment, 'classic', scope));
        wx.removeStorageSync(gardenKey(environment, 'workspace', scope));
      },
      session: cloudSessionState,
      publish: (patch) => {
        if (
          patch.exportJob?.jobId !== this.data.exportJob?.jobId ||
          patch.exportJob?.state !== 'ready'
        ) {
          if (this.data.exportTextAvailable) {
            this.setData({ exportTextAvailable: false });
          }
        }
        if (
          this._exportPreview &&
          (!patch.authenticated ||
            patch.exportJob?.state !== 'ready' ||
            patch.exportJob?.jobId !== this._exportPreview.jobId)
        ) {
          this.onCloseExportPreview();
        }
        this.setData({
          ...patch,
          phoneSignedIn: Boolean(patch.authenticated && cloudSessionState.capture()?.phoneSession),
          phoneAccountLabel: patch.authenticated
            ? cloudSessionState.capture()?.phoneLabel || ''
            : '',
          ...(!patch.authenticated ? { preferencesExpanded: false } : {}),
        });
        this._syncLeaveGuard();
      },
      service: {
        authenticate: ensureCloudSession,
        preferences: () => call('account.preferences', { operation: 'get' }),
        createPreferences: (input) => api.createRequest('account.preferences', input),
        createExport: (format) => api.createRequest('account.requestExport', { format }),
        createClose: () => api.createRequest('account.close', { confirm: 'CLOSE' }),
        submit: api.call,
        exportStatus: (jobId) => call('account.exportStatus', { jobId }),
        download: (jobId) => call('account.downloadExport', { jobId }),
        cleanupStatus: (jobId, receipt) => call('account.cleanupStatus', { jobId, receipt }),
        recoverClose: (request, scope) =>
          api
            .createApiClient(wx, environment, {
              sessionState: { capture: () => ({ scope }), getGeneration: () => 0 },
            })
            .call(request),
      },
    });
    this._controller.load();
  },
  onShow() {
    if (this.data.shareSinglePage || this._shareLoginRedirected) {
      return;
    }
    enableAppShare(wx);
    this._hidden = false;
    this._leaveGuardNeedsSync = true;
    const state = this._controller?.resume();
    if (
      state &&
      !this.data.phoneBindingBusy &&
      !state.busy &&
      !state.authenticated &&
      !state.pendingKind &&
      !state.closure
    ) {
      this._controller.load();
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
      syncLeaveGuard(this, wx, this.data.pendingKind ? '操作尚未确认，请完成或重试后再离开。' : '');
    }
  },
  getWorkStatus() {
    const status = this._controller?.getWorkStatus?.();
    return {
      draft: false,
      pending: Boolean(status?.pending || this.data.phoneBindingBusy),
    };
  },
  onHide() {
    this._hidden = true;
    this._exportSaveToken = null;
    this._closeConfirmation = null;
    this.onCloseExportPreview();
    this._controller?.suspend();
  },
  onUnload() {
    this._disposed = true;
    this._leaveGuardNeedsSync = true;
    syncLeaveGuard(this, wx, '');
    this._exportSaveToken = null;
    this._closeConfirmation = null;
    this.onCloseExportPreview();
    this._controller?.dispose();
  },
  async onBindPhone(event) {
    if (
      !this.data.phoneLoginEnabled ||
      !this.data.authenticated ||
      this.data.busy ||
      this.data.pendingKind ||
      this.data.closure ||
      this.data.phoneBindingBusy ||
      this._closeConfirmation ||
      this._hidden ||
      this._disposed
    ) {
      return;
    }
    if (!event.detail?.code) {
      this.setData({ phoneBindingNotice: '手机号授权未完成，未更改绑定。' });
      return;
    }
    const binding = cloudSessionState.capture();
    if (!binding || binding.phoneSession) {
      this.setData({ phoneBindingNotice: '请退出后使用微信一键登录，再绑定该微信使用的手机号。' });
      return;
    }
    this.setData({ phoneBindingBusy: true, phoneBindingNotice: '' });
    try {
      await api.call(
        api.createRequest('account.phoneLogin', { mode: 'bind', code: event.detail.code }),
      );
      if (!this._disposed && !this._hidden && cloudSessionState.isCurrent(binding)) {
        this.setData({ phoneBindingNotice: '绑定成功。退出登录后，可使用手机号切换账号。' });
      }
    } catch (error) {
      if (!this._disposed && !this._hidden && cloudSessionState.isCurrent(binding)) {
        this.setData({ phoneBindingNotice: error.message || '绑定未完成，请重新授权后重试。' });
      }
    } finally {
      if (!this._disposed) {
        this.setData({ phoneBindingBusy: false });
      }
    }
  },
  _sensitiveActionLocked() {
    return this.data.phoneBindingBusy || Boolean(this._closeConfirmation);
  },
  onReload() {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.load();
  },
  onPreference(event) {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.savePreference(event.currentTarget.dataset.key, event.detail.value);
  },
  onTogglePreferences() {
    if (!this.data.authenticated || this.data.busy || this.data.pendingKind || this.data.closure) {
      return;
    }
    this.setData({ preferencesExpanded: !this.data.preferencesExpanded });
  },
  onExport(event) {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.requestExport(event.currentTarget?.dataset?.format);
  },
  onExportFormat(event) {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.setExportFormat(event.currentTarget.dataset.format);
  },
  onReapplyExport(event) {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.reapplyExport(event.currentTarget.dataset.jobId);
  },
  onExportStatus() {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.refreshExport();
  },
  onRetry() {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.retry();
  },
  onCleanupStatus() {
    if (this._sensitiveActionLocked()) {
      return;
    }
    this._controller?.cleanupStatus();
  },
  onSaveExport() {
    return this._receiveExport(async (file, current) => {
      try {
        return await deliverExportFile(wx, file, current);
      } catch (error) {
        if (error.code === 'LOCAL_FILE_HANDOFF_FAILED' && current()) {
          this.setData({ exportTextAvailable: true });
        }
        throw error;
      }
    });
  },
  onSaveExportText() {
    if (this.data.exportTextAvailable) {
      return this._receiveExport((file, current) => deliverExportFile(wx, file, current, true));
    }
  },
  onPreviewExport() {
    return this._receiveExport((file, current, binding) => {
      if (!current()) {
        return '';
      }
      // Render one page at a time. Keep the entire file only in this visible account page.
      const characters = Array.from(file.content);
      this._exportPreview = { characters, binding, jobId: file.jobId };
      this._showExportPreview(0);
      return '正在查看本人的导出内容。';
    });
  },
  _showExportPreview(index) {
    const preview = this._exportPreview;
    const pageSize = 8000;
    if (
      !preview ||
      this._hidden ||
      this._disposed ||
      !cloudSessionState.isCurrent(preview.binding)
    ) {
      return;
    }
    const total = Math.max(1, Math.ceil(preview.characters.length / pageSize));
    if (index >= 0 && index < total) {
      const start = index * pageSize;
      this.setData({
        exportPreview: preview.characters.slice(start, start + pageSize).join(''),
        exportPreviewIndex: index,
        exportPreviewTotal: total,
      });
    }
  },
  onMoveExportPreview(event) {
    const delta = Number(event.currentTarget.dataset.delta);
    if (delta === -1 || delta === 1) {
      this._showExportPreview(this.data.exportPreviewIndex + delta);
    }
  },
  onCloseExportPreview() {
    this._exportPreview = null;
    if (this.data.exportPreviewTotal) {
      this.setData({ exportPreview: '', exportPreviewIndex: 0, exportPreviewTotal: 0 });
    }
  },
  _receiveExport(deliver) {
    if (
      this._disposed ||
      this._hidden ||
      this.data.busy ||
      this.data.pendingKind ||
      !this.data.authenticated ||
      !this._controller ||
      this._sensitiveActionLocked()
    ) {
      return;
    }
    const binding = cloudSessionState.capture();
    const token = {};
    this._exportSaveToken = token;
    const current = () =>
      this._exportSaveToken === token &&
      !this._disposed &&
      !this._hidden &&
      cloudSessionState.isCurrent(binding);
    const saved = this._controller.download((file) => deliver(file, current, binding));
    return saved.finally(() => {
      if (this._exportSaveToken === token) {
        this._exportSaveToken = null;
      }
    });
  },
  onClose() {
    if (
      this._disposed ||
      this._hidden ||
      this._closeConfirmation ||
      this.data.phoneBindingBusy ||
      this.data.busy ||
      this.data.pendingKind ||
      !this.data.authenticated
    ) {
      return;
    }
    const binding = cloudSessionState.capture();
    const confirmation = {};
    this._closeConfirmation = confirmation;
    const release = () => {
      if (this._closeConfirmation === confirmation) {
        this._closeConfirmation = null;
      }
    };
    try {
      wx.showModal({
        title: '注销账号？',
        content:
          '将立即停止私人账号访问，并清理天气记录、偏好、任务和导出数据。此操作无法撤销，请先导出需要保留的记录。',
        confirmText: '确认注销',
        confirmColor: '#9b3e3e',
        success: (answer) => {
          if (
            answer.confirm &&
            !this.data.phoneBindingBusy &&
            !this._disposed &&
            !this._hidden &&
            this._closeConfirmation === confirmation &&
            cloudSessionState.isCurrent(binding)
          ) {
            this._controller?.close();
          }
          release();
        },
        fail: release,
        complete: release,
      });
    } catch (_error) {
      release();
    }
  },
};

Page(withButtonPress(pageDefinition));
