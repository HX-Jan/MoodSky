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

const ROUTE = 'pages/me/section/index';
const TITLES = new Map([
  ['friends', '我的好友'],
  ['messages', '我的消息'],
  ['settings', '个人设置'],
]);

Page({
  ...createAppShare({ route: ROUTE }),
  data: { context: null },
  onLoad(query = {}) {
    if (prepareSharedPage(this, wx, environment, ROUTE, query)) {
      return;
    }
    const { section, add } = query;
    const title = TITLES.get(section);
    if (!title || !(expansionCloudReady(environment) || expansionPreviewReady(environment))) {
      wx.switchTab({ url: '/pages/me/index' });
      return;
    }
    wx.setNavigationBarTitle({ title });
    this.setData({ context: { section, addFriend: section === 'friends' && add === '1' } });
  },
  onShow() {
    if (!this.data.shareSinglePage) {
      enableAppShare(wx);
    }
  },
});
