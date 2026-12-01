const RETURN_TABS = Object.freeze({
  today: '/pages/today/index',
  record: '/pages/today/index',
  campus: '/pages/tasks/index',
  tasks: '/pages/tasks/index',
  calendar: '/pages/universe/index',
  cards: '/pages/universe/index',
  profile: '/pages/me/index',
});

function expansionReturnTab(scope) {
  return typeof scope === 'string' && Object.prototype.hasOwnProperty.call(RETURN_TABS, scope)
    ? RETURN_TABS[scope]
    : RETURN_TABS.today;
}

function expansionLoginUrl(scope) {
  return '/pages/login/index?resume=' + encodeURIComponent(scope);
}

module.exports = { expansionReturnTab, expansionLoginUrl };
