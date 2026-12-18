// Adds a "Check release settings" build phase to the app: a Release build (an archive for
// TestFlight or the App Store) stops with a clear error when application/.env lacks the Firebase
// settings or the support address, instead of producing an app that opens on a setup screen or
// has no Contact us row. Debug builds, the simulator build in CI included, skip it.
const { withXcodeProject } = require('expo/config-plugins');

const NAME = 'Check release settings';

const SCRIPT = [
  'if [ "$CONFIGURATION" != "Release" ]; then exit 0; fi',
  'if [ -f "$PODS_ROOT/../.xcode.env" ]; then . "$PODS_ROOT/../.xcode.env"; fi',
  'if [ -f "$PODS_ROOT/../.xcode.env.local" ]; then . "$PODS_ROOT/../.xcode.env.local"; fi',
  '"${NODE_BINARY:-node}" "$PROJECT_DIR/../scripts/check-release-env.mjs"',
].join('\n');

module.exports = function withReleaseEnvCheck(config) {
  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const phases = project.hash.project.objects.PBXShellScriptBuildPhase ?? {};
    const present = Object.values(phases).some((phase) => typeof phase === 'object' && String(phase.name).replace(/"/g, '') === NAME);
    if (!present) {
      const target = project.findTargetKey(cfg.modRequest.projectName) ?? project.getFirstTarget().uuid;
      const { buildPhase } = project.addBuildPhase([], 'PBXShellScriptBuildPhase', NAME, target, { shellPath: '/bin/sh', shellScript: SCRIPT });
      // It reads .env, which Xcode doesn't track, so it runs on every build.
      buildPhase.alwaysOutOfDate = 1;
    }
    return cfg;
  });
};
