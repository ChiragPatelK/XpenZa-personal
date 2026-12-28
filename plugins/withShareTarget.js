const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withMainApplication,
  withMainActivity,
  withDangerousMod,
  withAppBuildGradle,
  withGradleProperties,
} = require('@expo/config-plugins');

const SHARE_MODULE_KT = `package com.xpenza.app

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest

class ShareIntentModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    var activeInstance: ShareIntentModule? = null
    var pendingShare: WritableMap? = null
    const val MAX_RAW_BYTES = 12 * 1024 * 1024 // 12 MB raw input cap
    const val MAX_DIM = 1600
  }

  override fun getName(): String = "XpenZaShareIntent"

  override fun initialize() {
    super.initialize()
    activeInstance = this
  }

  override fun invalidate() {
    if (activeInstance == this) {
      activeInstance = null
    }
    super.invalidate()
  }

  @ReactMethod
  fun getInitialShare(promise: Promise) {
    if (pendingShare == null) {
      val activityIntent = reactContext.currentActivity?.intent
      if (activityIntent != null && activityIntent.action == Intent.ACTION_SEND) {
        pendingShare = buildShareMap(activityIntent)
        activityIntent.action = Intent.ACTION_MAIN
      }
    }
    val current = pendingShare
    pendingShare = null
    promise.resolve(current)
  }

  @ReactMethod
  fun clearTempFile(fileUri: String?) {
    if (fileUri.isNullOrBlank()) return
    try {
      val path = Uri.parse(fileUri).path ?: return
      val file = File(path)
      if (file.exists() && file.parentFile?.absolutePath == reactContext.cacheDir.absolutePath) {
        file.delete()
      }
    } catch (_: Exception) {
    }
  }

  fun handleIntent(intent: Intent?) {
    val map = buildShareMap(intent) ?: return
    intent?.action = Intent.ACTION_MAIN
    if (reactContext.hasActiveReactInstance()) {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("XpenZaShareReceived", map)
    } else {
      pendingShare = map
    }
  }

  private fun buildShareMap(intent: Intent?): WritableMap? {
    if (intent == null) return null
    if (intent.action != Intent.ACTION_SEND) return null
    val type = intent.type ?: return null
    if (!type.startsWith("image/")) return null

    @Suppress("DEPRECATION")
    val streamUri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: return null

    return try {
      val resolver = reactContext.contentResolver
      val rawBytes = resolver.openInputStream(streamUri)?.use { input ->
        val buffer = ByteArrayOutputStream()
        val chunk = ByteArray(8192)
        var total = 0
        while (true) {
          val read = input.read(chunk)
          if (read <= 0) break
          total += read
          if (total > MAX_RAW_BYTES) {
            return Arguments.createMap().apply {
              putString("error", "Shared image is too large (max 12 MB).")
            }
          }
          buffer.write(chunk, 0, read)
        }
        buffer.toByteArray()
      } ?: return null

      val digest = MessageDigest.getInstance("SHA-256").digest(rawBytes)
      val imageHash = digest.joinToString("") { "%02x".format(it) }

      val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size)
        ?: return Arguments.createMap().apply {
          putString("error", "Could not decode shared image.")
        }

      val scaled = scaleBitmap(decoded, MAX_DIM)
      val outStream = ByteArrayOutputStream()
      scaled.compress(Bitmap.CompressFormat.JPEG, 75, outStream)
      val jpegBytes = outStream.toByteArray()

      val tempFile = File(reactContext.cacheDir, "xpenza_share_\${System.currentTimeMillis()}.jpg")
      FileOutputStream(tempFile).use { it.write(jpegBytes) }

      Arguments.createMap().apply {
        putString("uri", Uri.fromFile(tempFile).toString())
        putString("base64", Base64.encodeToString(jpegBytes, Base64.NO_WRAP))
        putString("mimeType", "image/jpeg")
        putString("imageHash", imageHash)
      }
    } catch (_: Exception) {
      Arguments.createMap().apply {
        putString("error", "Could not read shared image.")
      }
    }
  }

  private fun scaleBitmap(src: Bitmap, maxDim: Int): Bitmap {
    val w = src.width
    val h = src.height
    if (w <= maxDim && h <= maxDim) return src
    val ratio = minOf(maxDim.toFloat() / w, maxDim.toFloat() / h)
    return Bitmap.createScaledBitmap(src, (w * ratio).toInt(), (h * ratio).toInt(), true)
  }

  private fun emitError(message: String) {
    val map = Arguments.createMap().apply { putString("error", message) }
    if (reactContext.hasActiveReactInstance()) {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit("XpenZaShareReceived", map)
    } else {
      pendingShare = map
    }
  }
}
`;

const SHARE_PACKAGE_KT = `package com.xpenza.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class ShareIntentPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(ShareIntentModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

function withShareTarget(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    const mainActivity = app?.activity?.find(
      (a) => a.$['android:name'] === '.MainActivity'
    );
    if (mainActivity) {
      mainActivity.$['android:launchMode'] = 'singleTask';
      mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];
      const hasShare = mainActivity['intent-filter'].some((f) =>
        f.action?.some((a) => a.$['android:name'] === 'android.intent.action.SEND')
      );
      if (!hasShare) {
        mainActivity['intent-filter'].push({
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'image/*' } }],
        });
      }
    }
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      const pkgDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java/com/xpenza/app'
      );
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.writeFileSync(path.join(pkgDir, 'ShareIntentModule.kt'), SHARE_MODULE_KT);
      fs.writeFileSync(path.join(pkgDir, 'ShareIntentPackage.kt'), SHARE_PACKAGE_KT);
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    if (!cfg.modResults.contents.includes('ShareIntentPackage()')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(ShareIntentPackage())'
      );
    }
    return cfg;
  });

  config = withMainActivity(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('import android.content.Intent')) {
      contents = contents.replace(
        'import android.os.Bundle',
        'import android.content.Intent\nimport android.os.Bundle'
      );
    }
    if (!contents.includes('onNewIntent(intent: Intent)')) {
      contents = contents.replace(
        'override fun onCreate(savedInstanceState: Bundle?) {',
        `override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    ShareIntentModule.activeInstance?.handleIntent(intent)
  }

  override fun onCreate(savedInstanceState: Bundle?) {`
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  // Optional portable CMake staging dir (via -PcmakeStagingDir=...) & configurable architectures
  config = withAppBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes('cmakeStagingDir')) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        "namespace 'com.xpenza.app'",
        `namespace 'com.xpenza.app'\n    if (project.hasProperty("cmakeStagingDir")) {\n        externalNativeBuild {\n            cmake {\n                buildStagingDirectory file(project.property("cmakeStagingDir"))\n            }\n        }\n    }`
      );
    }
    return cfg;
  });

  config = withGradleProperties(config, (cfg) => {
    const customArch = process.env.XPENZA_ANDROID_ARCHITECTURES;
    if (customArch) {
      const archProp = cfg.modResults.find((p) => p.type === 'property' && p.key === 'reactNativeArchitectures');
      if (archProp) archProp.value = customArch;
    }
    return cfg;
  });

  return config;
}

module.exports = withShareTarget;
