package expo.modules.refindscreenshotmonitor

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ScreenshotNameMatcherTest {
  @Test
  fun matchesSupportedDirectoriesAndNames() {
    assertTrue(ScreenshotNameMatcher.isScreenshot("IMG_1.png", "Pictures/Screenshots/", null))
    assertTrue(ScreenshotNameMatcher.isScreenshot("IMG_2.png", "DCIM/Screenshots/", null))
    assertTrue(ScreenshotNameMatcher.isScreenshot("Screenshot_20260801.png", "Pictures/", null))
    assertTrue(ScreenshotNameMatcher.isScreenshot("Screen_Shot 101.webp", "Pictures/", null))
    assertTrue(ScreenshotNameMatcher.isScreenshot("스크린샷_20260801.png", "Pictures/", null))
  }

  @Test
  fun rejectsNormalCameraPhotos() {
    assertFalse(ScreenshotNameMatcher.isScreenshot("IMG_20260801_120000.jpg", "DCIM/Camera/", "Camera"))
  }

  @Test
  fun retriesAreBounded() {
    assertTrue(shouldRetryScreenshotWork(0))
    assertTrue(shouldRetryScreenshotWork(3))
    assertFalse(shouldRetryScreenshotWork(4))
  }
}
