const DISABLE_TIMEOUT_MS = 120;

// Share the existing record editor's native return warning and cleanup rules.
// Page-local sequence markers prevent delayed callbacks from reviving a guard.
function syncLeaveGuard(page, platform, message) {
  if (message === page._leaveGuardMessage && !page._leaveGuardNeedsSync) {
    return page._leaveGuardCompletion;
  }
  const hadWarning = !!page._leaveGuardMessage;
  page._leaveGuardMessage = message;
  page._leaveGuardNeedsSync = false;
  if (!message && !hadWarning && !page._leaveGuardCleanupNeeded) {
    return;
  }
  const sequence = (page._leaveGuardSequence || 0) + 1;
  page._leaveGuardSequence = sequence;
  page._leaveGuardCompletion = undefined;
  const method = message ? 'enableAlertBeforeUnload' : 'disableAlertBeforeUnload';
  page._leaveGuardReady = false;
  if (typeof platform[method] !== 'function') {
    return; // Editors retain an inline warning on unsupported clients.
  }
  if (message) {
    page._leaveGuardCleanupNeeded = true;
  }
  let timeout;
  let finish;
  let completion;
  if (!message) {
    completion = new Promise((resolve) => {
      finish = () => {
        clearTimeout(timeout);
        if (page._leaveGuardCompletion === completion) {
          page._leaveGuardCompletion = undefined;
        }
        resolve();
      };
      timeout = setTimeout(() => finish(), DISABLE_TIMEOUT_MS);
    });
    page._leaveGuardCompletion = completion;
  }
  const onSuccess = () => {
    if (page._leaveGuardSequence === sequence) {
      page._leaveGuardReady = !!message;
      page._leaveGuardCleanupNeeded = !!message;
    }
    finish?.();
  };
  const onFailure = () => {
    if (page._leaveGuardSequence === sequence) {
      page._leaveGuardReady = false;
      if (!message) {
        page._leaveGuardNeedsSync = true;
      }
    }
    finish?.();
  };
  try {
    platform[method]({
      ...(message ? { message } : {}),
      success: onSuccess,
      fail: onFailure,
      ...(finish ? { complete: finish } : {}),
    });
  } catch (_error) {
    onFailure();
  }
  return page._leaveGuardCompletion;
}
module.exports = { syncLeaveGuard };
