const { isPageNavigationBlocked, navigateOnce } = require('../system/page-navigation');

function openSillShortcut(page, platform, room, writeJournal) {
  if (isPageNavigationBlocked(page)) {
    return;
  }
  switch (room) {
    case 'journal':
      return writeJournal();
    case 'calendar':
      return navigateOnce(page, platform, '/pages/universe/index', 'switchTab');
    case 'wardrobe':
      return navigateOnce(page, platform, '/garden/index?from=sill&room=wardrobe');
    case 'garden':
      return navigateOnce(page, platform, '/garden/index?from=sill');
    default:
      return;
  }
}

module.exports = { openSillShortcut };
