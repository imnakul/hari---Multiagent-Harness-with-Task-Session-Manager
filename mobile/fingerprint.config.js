/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  // Native folders and compiled libraries are regenerated on EAS. Hash their
  // source inputs so local OTA publishing matches a clean cloud build.
  ignorePaths: [
    "ios",
    "ios/**/*",
    "android",
    "android/**/*",
    "modules/hari-link/ios/*.xcframework",
    "modules/hari-link/ios/*.xcframework/**/*",
    "modules/hari-link/android/src/main/jniLibs",
    "modules/hari-link/android/src/main/jniLibs/**/*",
  ],
  extraSources: [
    { type: "file", filePath: "../Cargo.toml", reasons: ["hariRust"] },
    { type: "file", filePath: "../Cargo.lock", reasons: ["hariRust"] },
    {
      type: "dir",
      filePath: "../crates/mobile-link",
      reasons: ["hariRust"],
    },
    {
      type: "file",
      filePath: "scripts/build-native-link.mjs",
      reasons: ["hariRust"],
    },
    {
      type: "file",
      filePath: "scripts/eas-build-pre-install.mjs",
      reasons: ["hariRust"],
    },
  ],
};
