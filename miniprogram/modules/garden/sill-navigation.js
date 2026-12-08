const { isPageNavigationBlocked, navigateOnce } = require('../system/page-navigation');

let calendarRequest;
function takeSillCalendarRequest() {
  const requested = !!calendarRequest;
  calendarRequest = undefined;
  return requested;
}

function openSillShortcut(page, platform, room, writeJournal) {
  if (isPageNavigationBlocked(page)) {
    return;
  }
  switch (room) {
    case 'journal':
      return writeJournal();
    case 'calendar': {
      const request = {};
      calendarRequest = request;
      return navigateOnce(page, platform, '/pages/universe/index', 'switchTab', undefined, () => {
        if (calendarRequest === request) {
          calendarRequest = undefined;
        }
      });
    }
    case 'wardrobe':
      return navigateOnce(page, platform, '/garden/index?from=sill&room=wardrobe');
    case 'garden':
      return navigateOnce(page, platform, '/garden/index?from=sill');
    default:
      return;
  }
}

module.exports = { openSillShortcut, takeSillCalendarRequest };
