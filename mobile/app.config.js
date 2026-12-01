const app = require("./app.json");

module.exports = ({ config }) => {
  const profile = process.env.EAS_BUILD_PROFILE || process.env.APP_ENV || "development";
  const isProduction = profile === "production" || process.env.NODE_ENV === "production";
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || (!isProduction ? app.expo.extra?.apiUrl : undefined);
  const socketUrl = process.env.EXPO_PUBLIC_SOCKET_URL || (!isProduction ? app.expo.extra?.socketUrl : undefined);

  if (isProduction) {
    if (!apiUrl || !socketUrl) {
      throw new Error("Production mobile builds require EXPO_PUBLIC_API_URL and EXPO_PUBLIC_SOCKET_URL; localhost defaults are forbidden.");
    }
    const api = new URL(apiUrl);
    const socket = new URL(socketUrl);
    if (api.protocol !== "https:" || socket.protocol !== "https:" ||
        ["localhost", "127.0.0.1", "0.0.0.0"].includes(api.hostname) ||
        ["localhost", "127.0.0.1", "0.0.0.0"].includes(socket.hostname)) {
      throw new Error("Production mobile API and socket endpoints must use non-local HTTPS URLs.");
    }
  }

  return {
    ...config,
    ...app.expo,
    extra: {
      ...(app.expo.extra || {}),
      apiUrl: apiUrl || "http://localhost:4000/api",
      socketUrl: socketUrl || "http://localhost:4000",
      // Google Cloud project number linked to Play Integrity (public identifier, not a secret).
      playIntegrityCloudProjectNumber: process.env.EXPO_PUBLIC_PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER || app.expo.extra?.playIntegrityCloudProjectNumber || null,
      eas: { ...(app.expo.extra?.eas || {}), projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || app.expo.extra?.eas?.projectId || null },
    },
  };
};
