// Must be listed BEFORE "expo-notifications" in app.json: Expo applies entitlement mods in
// reverse plugin order, so this runs after expo-notifications has added aps-environment.
// The app schedules local reminders only and never registers for remote push.
// expo-notifications still adds the aps-environment (Push Notifications) entitlement,
// which a free personal Apple team cannot sign and which TestFlight builds don't need.
// This plugin removes it from the generated entitlements.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutPushEntitlement(config) {
  return withEntitlementsPlist(config, (cfg) => {
    delete cfg.modResults['aps-environment'];
    return cfg;
  });
};
