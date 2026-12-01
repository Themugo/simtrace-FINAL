// Same as Expo's implicit default; made explicit so Jest can transform React Native sources.
module.exports = function (api) {
  api.cache(true);
  return { presets: ["babel-preset-expo"] };
};
