package expo.modules.refindscreenshotmonitor

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions
import expo.modules.kotlin.Promise
import java.io.File

internal object ScreenshotTextRecognizer {
  private const val MAX_EXTRACTED_CHARS = 50_000

  private val recognizer: TextRecognizer by lazy {
    TextRecognition.getClient(KoreanTextRecognizerOptions.Builder().build())
  }

  fun recognize(context: Context, uriString: String, promise: Promise) {
    val trimmed = uriString.trim()
    if (trimmed.isEmpty()) {
      promise.resolve("")
      return
    }
    try {
      val parsedUri = when {
        trimmed.startsWith("content://", ignoreCase = true) || trimmed.startsWith("file://", ignoreCase = true) ->
          Uri.parse(trimmed)
        trimmed.startsWith("/") -> Uri.fromFile(File(trimmed))
        else -> Uri.parse(trimmed)
      }
      val image = InputImage.fromFilePath(context, parsedUri)
      recognizer.process(image)
        .addOnSuccessListener { visionText ->
          promise.resolve(visionText.text.trim().take(MAX_EXTRACTED_CHARS))
        }
        .addOnFailureListener { error ->
          promise.reject("ERR_OCR_FAILED", error.message ?: "On-device text recognition failed", error)
        }
    } catch (error: Exception) {
      promise.reject("ERR_OCR_FAILED", error.message ?: "Failed to load image for text recognition", error)
    }
  }
}
