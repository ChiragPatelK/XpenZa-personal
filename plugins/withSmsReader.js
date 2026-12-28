const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withMainApplication,
  withDangerousMod,
} = require('@expo/config-plugins');

const SMS_MODULE_KT = `package com.xpenza.app

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*

class SmsReaderModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "XpenZaSmsReader"

  @ReactMethod
  fun readInboxSms(sinceMs: Double, maxCount: Int, beforeMs: Double, beforeId: String, promise: Promise) {
    val granted = ContextCompat.checkSelfPermission(
      reactContext,
      Manifest.permission.READ_SMS
    ) == PackageManager.PERMISSION_GRANTED

    if (!granted) {
      promise.reject("PERMISSION_DENIED", "READ_SMS permission not granted")
      return
    }

    val cap = maxCount.coerceIn(1, 500)
    val result = Arguments.createArray()
    val uri = Uri.parse("content://sms/inbox")
    val projection = arrayOf("_id", "address", "body", "date")
    val hasBefore = beforeMs > 0.0
    val hasBeforeId = hasBefore && beforeId.isNotBlank()
    val beforeMsStr = beforeMs.toLong().toString()
    val sinceMsStr = sinceMs.toLong().toString()
    val selection = when {
      hasBeforeId -> "date >= ? AND (date < ? OR (date = ? AND CAST(_id AS INTEGER) < ?))"
      hasBefore -> "date >= ? AND date < ?"
      else -> "date >= ?"
    }
    val selectionArgs = when {
      hasBeforeId -> arrayOf(sinceMsStr, beforeMsStr, beforeMsStr, beforeId)
      hasBefore -> arrayOf(sinceMsStr, beforeMsStr)
      else -> arrayOf(sinceMsStr)
    }

    try {
      reactContext.contentResolver.query(
        uri,
        projection,
        selection,
        selectionArgs,
        "date DESC, CAST(_id AS INTEGER) DESC"
      )?.use { cursor ->
        val idxId = cursor.getColumnIndex("_id")
        val idxAddr = cursor.getColumnIndex("address")
        val idxBody = cursor.getColumnIndex("body")
        val idxDate = cursor.getColumnIndex("date")
        var count = 0
        while (cursor.moveToNext() && count < cap) {
          val id = if (idxId >= 0) cursor.getString(idxId) ?: "" else ""
          val address = if (idxAddr >= 0) cursor.getString(idxAddr) ?: "" else ""
          val body = if (idxBody >= 0) cursor.getString(idxBody) ?: "" else ""
          val dateMs = if (idxDate >= 0) cursor.getLong(idxDate).toDouble() else 0.0
          if (body.isNotBlank()) {
            val item = Arguments.createMap().apply {
              putString("id", id)
              putString("address", address)
              putString("body", body)
              putDouble("dateMs", dateMs)
            }
            result.pushMap(item)
            count++
          }
        }
      }
      promise.resolve(result)
    } catch (e: Exception) {
      promise.reject("SMS_READ_ERROR", e.message ?: "Failed to read SMS inbox", e)
    }
  }
}
`;

const SMS_PACKAGE_KT = `package com.xpenza.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class SmsReaderPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(SmsReaderModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

function withSmsReader(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const hasReadSms = manifest['uses-permission'].some(
      (p) => p.$?.['android:name'] === 'android.permission.READ_SMS'
    );
    if (!hasReadSms) {
      manifest['uses-permission'].push({
        $: { 'android:name': 'android.permission.READ_SMS' },
      });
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
      fs.writeFileSync(path.join(pkgDir, 'SmsReaderModule.kt'), SMS_MODULE_KT);
      fs.writeFileSync(path.join(pkgDir, 'SmsReaderPackage.kt'), SMS_PACKAGE_KT);
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('SmsReaderPackage()')) {
      contents = contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(SmsReaderPackage())'
      );
      cfg.modResults.contents = contents;
    }
    return cfg;
  });

  return config;
}

module.exports = withSmsReader;
