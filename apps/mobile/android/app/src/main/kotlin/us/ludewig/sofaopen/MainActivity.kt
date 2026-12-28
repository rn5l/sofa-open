package us.ludewig.sofaopen

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.WindowManager
import androidx.core.content.pm.PackageInfoCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : FlutterActivity() {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var updaterChannel: MethodChannel? = null
    private var pendingInstallUrl: String? = null
    private var isDownloadingUpdate = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, UPDATER_CHANNEL)
        updaterChannel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "getInstalledVersion" -> {
                    try {
                        val info = packageManager.getPackageInfo(packageName, 0)
                        result.success(
                            mapOf(
                                "versionName" to (info.versionName ?: ""),
                                "buildNumber" to PackageInfoCompat.getLongVersionCode(info).toInt(),
                            ),
                        )
                    } catch (e: Exception) {
                        result.error("VERSION_FAILED", e.message, null)
                    }
                }

                "openUrl" -> {
                    val url = call.argument<String>("url")
                    if (url.isNullOrBlank() || !url.startsWith("https://")) {
                        result.error("INVALID_URL", "Nur HTTPS-Links werden unterstützt.", null)
                        return@setMethodCallHandler
                    }
                    try {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(intent)
                        result.success(true)
                    } catch (e: Exception) {
                        result.error("OPEN_URL_FAILED", e.message, null)
                    }
                }

                "downloadAndInstallApk" -> {
                    val url = call.argument<String>("url")
                    if (url.isNullOrBlank() || !url.startsWith("https://")) {
                        result.error("INVALID_URL", "Nur HTTPS-Links werden unterstützt.", null)
                        return@setMethodCallHandler
                    }
                    if (isDownloadingUpdate) {
                        result.error("BUSY", "Ein Update wird bereits heruntergeladen.", null)
                        return@setMethodCallHandler
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                        !packageManager.canRequestPackageInstalls()
                    ) {
                        pendingInstallUrl = url
                        try {
                            val intent = Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:$packageName"),
                            )
                            startActivity(intent)
                            result.success("needs_permission")
                        } catch (e: Exception) {
                            pendingInstallUrl = null
                            result.error("PERMISSION_SETTINGS_FAILED", e.message, null)
                        }
                        return@setMethodCallHandler
                    }
                    downloadAndInstallApk(url, result)
                }

                else -> result.notImplemented()
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val pending = pendingInstallUrl
        if (pending != null &&
            !isDownloadingUpdate &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            packageManager.canRequestPackageInstalls()
        ) {
            pendingInstallUrl = null
            downloadAndInstallApk(pending, null)
        }
    }

    private fun openHttpsConnection(startUrl: String, timeoutMs: Int): HttpURLConnection {
        var currentUrl = startUrl
        repeat(6) {
            val url = URL(currentUrl)
            if (!url.protocol.equals("https", ignoreCase = true)) {
                throw SecurityException("Only HTTPS update URLs are allowed")
            }
            val conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/vnd.android.package-archive")
                setRequestProperty("User-Agent", "SofaOpenAndroid")
            }
            val code = conn.responseCode
            if (code in 300..399) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank()) throw IllegalStateException("Redirect without Location")
                currentUrl = URL(url, location).toString()
            } else {
                return conn
            }
        }
        throw IllegalStateException("Too many redirects")
    }

    private fun emitProgress(percent: Int) {
        mainHandler.post {
            updaterChannel?.invokeMethod("onUpdateProgress", mapOf("percent" to percent))
        }
    }

    private fun downloadAndInstallApk(url: String, result: MethodChannel.Result?) {
        isDownloadingUpdate = true
        emitProgress(0)
        Thread {
            var conn: HttpURLConnection? = null
            val target = UpdateApkProvider.apkFile(this)
            val part = File(target.parentFile, "${target.name}.part")
            try {
                target.parentFile?.mkdirs()
                if (part.exists()) part.delete()

                conn = openHttpsConnection(url, 25000)
                if (conn.responseCode != HttpURLConnection.HTTP_OK) {
                    throw IllegalStateException("HTTP ${conn.responseCode}")
                }
                val totalBytes = conn.contentLengthLong
                var downloadedBytes = 0L
                var lastPct = -1

                conn.inputStream.use { input ->
                    FileOutputStream(part).use { output ->
                        val buffer = ByteArray(16 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read <= 0) break
                            output.write(buffer, 0, read)
                            downloadedBytes += read
                            if (totalBytes > 0) {
                                val pct = ((downloadedBytes * 100) / totalBytes).toInt().coerceIn(0, 100)
                                if (pct != lastPct && (pct - lastPct >= 2 || pct == 100)) {
                                    lastPct = pct
                                    emitProgress(pct)
                                }
                            }
                        }
                    }
                }

                // Basic APK/ZIP magic header check ("PK\x03\x04").
                val magic = ByteArray(4)
                val magicRead = part.inputStream().use { it.read(magic) }
                if (magicRead != 4 ||
                    magic[0] != 0x50.toByte() ||
                    magic[1] != 0x4B.toByte() ||
                    magic[2] != 0x03.toByte() ||
                    magic[3] != 0x04.toByte()
                ) {
                    throw IllegalStateException("Heruntergeladene Datei ist keine gültige APK.")
                }

                if (target.exists()) target.delete()
                if (!part.renameTo(target)) {
                    part.copyTo(target, overwrite = true)
                    part.delete()
                }

                val contentUri = UpdateApkProvider.contentUri(this)
                mainHandler.post {
                    isDownloadingUpdate = false
                    try {
                        val installIntent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(contentUri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(installIntent)
                        result?.success("started")
                    } catch (e: Exception) {
                        result?.error("INSTALL_FAILED", e.message, null)
                    }
                }
            } catch (e: Exception) {
                part.delete()
                mainHandler.post {
                    isDownloadingUpdate = false
                    result?.error("DOWNLOAD_FAILED", e.message, null)
                }
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    companion object {
        private const val UPDATER_CHANNEL = "us.ludewig.sofaopen/updater"
    }
}
