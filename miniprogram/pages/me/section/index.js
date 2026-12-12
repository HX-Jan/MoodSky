const environment = require('../../../config/environment.local');
const {
  expansionCloudReady,
  expansionPreviewReady,
} = require('../../../modules/system/capabilities');
const {
  createAppShare,
  enableAppShare,
  prepareSharedPage,
} = require('../../../modules/share/app-share');

const {
  pullWorkspaceRefresh,
  finishWorkspaceRefresh,
} = require('../../../modules/expansion/workspace-refresh');

const ROUTE = 'pages/me/section/index';
const TITLES = new Map([
  ['friends', '我的好友'],
  ['messages', '我的消息'],
  ['settings', '个人设置'],
]);

Page({
  ...createAppShare({ route: ROUTE }),
  data: {
    context: null,
    expansionAvailable: expansionPreviewReady(environment),
    expansionCloud: expansionCloudReady(environment),
  },
  onLoad(query = {}) {
    this._hidden = false;
    this._disposed = false;
    if (prepareSharedPage(this, wx, environment, ROUTE, query)) {
      return;
    }
    const { section, add } = query;
    const title = TITLES.get(section);
    if (!title || !(this.data.expansionAvailable || this.data.expansionCloud)) {
      wx.switchTab({ url: '/pages/me/index' });
      return;
    }
    wx.setNavigationBarTitle({ title });
    this.setData({ context: { section, addFriend: section === 'friends' && add === '1' } });
  },
  onShow() {
    this._hidden = false;
    this._disposed = false;
    if (!this.data.shareSinglePage) {
      enableAppShare(wx);
    }
  },
  onPullDownRefresh() {
    return pullWorkspaceRefresh(this, wx, '#profile-section-workspace');
  },
  onHide() {
    this._hidden = true;
    finishWorkspaceRefresh(this, wx);
  },
  onUnload() {
    this._hidden = true;
    this._disposed = true;
    finishWorkspaceRefresh(this, wx);
  },
});
