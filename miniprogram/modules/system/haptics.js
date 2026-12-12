function vibrateLight(platform, { quiet = false } = {}) {
  if (quiet === true || typeof platform?.vibrateShort !== 'function') {
    return;
  }
  try {
    platform.vibrateShort({ type: 'light', fail() {} });
  } catch {
    // Vibration is optional on simulators and older devices.
  }
}

module.exports = { vibrateLight };
