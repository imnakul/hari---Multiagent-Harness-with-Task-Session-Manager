const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

// Fork (Hari, L-510): configuration changes Hari handles itself rather than
// have Android destroy and recreate its one activity. When the activity is
// recreated while the app stays alive (a font size, display size, bold text
// or language change in Settings), Expo's activity-result registry drops the
// launchers the image picker, file picker and camera were given, and every
// attach fails with "Attempting to launch an unregistered
// ActivityResultLauncher" until the app is restarted (expo/expo#50386; the
// fix, expo/expo#49634, is not in a published expo-modules-core yet). React
// Native already follows these changes without a recreate.
const HANDLED = ["fontScale", "fontWeightAdjustment", "density", "locale", "layoutDirection"];

module.exports = function withMainActivityConfigChanges(config) {
  return withAndroidManifest(config, (config) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults);
    const current = (activity.$["android:configChanges"] ?? "").split("|").filter(Boolean);
    activity.$["android:configChanges"] = [...new Set([...current, ...HANDLED])].join("|");
    return config;
  });
};
