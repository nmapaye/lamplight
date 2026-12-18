const { resolveLinkHost } = require('./link-host.cjs');

module.exports = ({ config }) => {
  const host = resolveLinkHost(process.env.EXPO_PUBLIC_LINK_HOST, process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID);
  return {
    ...config,
    ios: {
      ...config.ios,
      ...(host ? { associatedDomains: [`applinks:${host}`] } : {}),
    },
  };
};
