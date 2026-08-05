const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Allow Metro to bundle .lottie files (dotLottie format)
config.resolver.assetExts.push('lottie');

module.exports = config;
