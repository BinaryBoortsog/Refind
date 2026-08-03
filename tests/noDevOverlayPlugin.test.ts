const {removeDevOverlayPermission} = require('../plugins/withRefindNoDevOverlay');

describe('ReFind Android debug manifest plugin', () => {
  test('removes Expo development overlay permission without changing other permissions', () => {
    const manifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
      <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/>
      <uses-permission android:name="android.permission.INTERNET"/>
    </manifest>`;

    const result = removeDevOverlayPermission(manifest);

    expect(result).not.toContain('SYSTEM_ALERT_WINDOW');
    expect(result).toContain('android.permission.INTERNET');
  });
});
