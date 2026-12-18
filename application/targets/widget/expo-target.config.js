/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  // The extension's old name, which its signing and installed widgets go by. Not shown anywhere.
  name: 'LamplightWidget',
  displayName: 'Wellspring',
  bundleIdentifier: '.widget',
  icon: '../../assets/icon.png',
  deploymentTarget: '17.0',
  colors: {
    $widgetBackground: { light: '#FAF6EF', dark: '#11131F' },
    $accent: { light: '#F0A93B', dark: '#F5B550' },
    ink: { light: '#1E2130', dark: '#F4EFE6' },
    inkSoft: { light: '#5E5A55', dark: '#B9B2A7' },
    done: { light: '#3E8B67', dark: '#5FBF8E' },
    track: { light: '#F2ECE1', dark: '#232740' },
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
