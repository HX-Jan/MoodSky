const inFlight = new WeakMap();

function stopIndicator(platform) {
  try {
    platform?.stopPullDownRefresh?.();
  } catch {
    // Some older simulator builds throw when the indicator was already closed.
  }
}

function finishWorkspaceRefresh(page, platform) {
  if (inFlight.delete(page)) {
    stopIndicator(platform);
  }
}

function pullWorkspaceRefresh(page, platform, selector) {
  const existing = inFlight.get(page);
  if (existing) {
    return existing;
  }
  const workspace =
    (page.data.expansionAvailable || page.data.expansionCloud) &&
    !page._hidden &&
    !page._disposed &&
    !page.data.shareSinglePage &&
    !page._shareLoginRedirected
      ? page.selectComponent?.(selector)
      : null;
  if (!workspace || workspace.data.busy) {
    stopIndicator(platform);
    return Promise.resolve(false);
  }
  const operation = Promise.resolve()
    .then(() => (inFlight.get(page) === operation ? workspace.retryReading() : false))
    .then(Boolean, () => false)
    .finally(() => {
      if (inFlight.get(page) === operation) {
        finishWorkspaceRefresh(page, platform);
      }
    });
  inFlight.set(page, operation);
  return operation;
}

module.exports = { pullWorkspaceRefresh, finishWorkspaceRefresh };
