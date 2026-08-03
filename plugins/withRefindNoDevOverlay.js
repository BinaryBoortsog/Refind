const fs = require('fs');
const path = require('path');
const {createRunOncePlugin, withDangerousMod} = require('@expo/config-plugins');

const OVERLAY_PERMISSION = /\s*<uses-permission\s+android:name=["']android\.permission\.SYSTEM_ALERT_WINDOW["']\s*\/>\s*/g;

function removeDevOverlayPermission(contents) {
  return contents.replace(OVERLAY_PERMISSION, '\n');
}

function withRefindNoDevOverlay(config) {
  return withDangerousMod(config, ['android', async modConfig => {
    const manifestPath = path.join(modConfig.modRequest.platformProjectRoot, 'app/src/debug/AndroidManifest.xml');
    if (fs.existsSync(manifestPath)) {
      const current = await fs.promises.readFile(manifestPath, 'utf8');
      const next = removeDevOverlayPermission(current);
      if (next !== current) await fs.promises.writeFile(manifestPath, next);
    }
    return modConfig;
  }]);
}

module.exports = createRunOncePlugin(withRefindNoDevOverlay, 'with-refind-no-dev-overlay', '1.0.0');
module.exports.removeDevOverlayPermission = removeDevOverlayPermission;
