package us.ludewig.sofaopen.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * Fullscreen hardware-accelerated WebView wrapper for Google TV / Android TV.
 * Loads Sofa Open without Google Cast and pairs phones via the built-in QR/WebSocket relay.
 */
class MainActivity : Activity() {

    private data class TvReleaseInfo(
        val buildName: String,
        val buildNumber: Int,
        val apkUrl: String,
    )

    private lateinit var webView: WebView
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var retryButton: Button
    private lateinit var updateBanner: LinearLayout
    private lateinit var updateStatusText: TextView
    private lateinit var updateInstallButton: Button
    private lateinit var updateLaterButton: Button
    private lateinit var homeUrl: String
    private lateinit var updateUrl: String
    private lateinit var allowedHost: String

    private val handler = Handler(Looper.getMainLooper())
    private var mainFrameFailed = false
    private var retryScheduled = false
    private var availableUpdate: TvReleaseInfo? = null
    private var pendingInstallAfterPermission: TvReleaseInfo? = null
    private var dismissedBuildNumber: Int? = null
    private var isDownloadingUpdate = false
    private val autoRetryRunnable = Runnable {
        retryScheduled = false
        if (!isFinishing && mainFrameFailed) {
            reloadHome()
        }
    }
    private val updateCheckRunnable = Runnable {
        if (!isFinishing) {
            checkForUpdateInBackground()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        homeUrl = getString(R.string.sofa_open_tv_url)
        updateUrl = getString(R.string.sofa_open_tv_update_url)
        allowedHost = Uri.parse(homeUrl).host.orEmpty()

        val root = FrameLayout(this).apply {
            setBackgroundColor(COLOR_BG)
        }

        webView = WebView(this).apply {
            setBackgroundColor(COLOR_BG)
            isFocusable = true
            isFocusableInTouchMode = true
            webChromeClient = WebChromeClient()
            webViewClient = SofaTvWebViewClient()
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                // Respect HTTP Cache-Control + ETag/304 so hashed JS/CSS stay on disk
                // and updates from sofaopen.ludewig.us are picked up immediately.
                cacheMode = WebSettings.LOAD_DEFAULT
                loadWithOverviewMode = true
                useWideViewPort = true
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }
        }

        offlineOverlay = buildOfflineOverlay()
        updateBanner = buildUpdateBanner()

        root.addView(
            webView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        root.addView(
            offlineOverlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        root.addView(
            updateBanner,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.END,
            ).apply {
                topMargin = dp(20)
                marginEnd = dp(24)
            },
        )

        setContentView(root)
        applyImmersiveMode()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            reloadHome()
        }
        handler.postDelayed(updateCheckRunnable, UPDATE_CHECK_DELAY_MS)
    }

    private fun buildUpdateBanner(): LinearLayout {
        val bg = GradientDrawable().apply {
            setColor(Color.parseColor("#F0103B30"))
            cornerRadius = dp(18).toFloat()
            setStroke(dp(1), Color.parseColor("#80D5F786"))
        }

        updateStatusText = TextView(this).apply {
            text = getString(R.string.update_available_title)
            setTextColor(Color.parseColor("#FFF8E6"))
            textSize = 15f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }

        val installBg = GradientDrawable().apply {
            setColor(Color.parseColor("#D5F786"))
            cornerRadius = dp(999).toFloat()
        }
        updateInstallButton = Button(this).apply {
            text = getString(R.string.update_install)
            setTextColor(Color.parseColor("#0D3933"))
            textSize = 13f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = installBg
            isAllCaps = false
            setPadding(dp(18), dp(6), dp(18), dp(6))
            isFocusable = true
            setOnClickListener {
                val release = availableUpdate ?: return@setOnClickListener
                if (!isDownloadingUpdate) {
                    startUpdateFlow(release)
                }
            }
        }

        val laterBg = GradientDrawable().apply {
            setColor(Color.parseColor("#33FFFFFF"))
            cornerRadius = dp(999).toFloat()
        }
        updateLaterButton = Button(this).apply {
            text = getString(R.string.update_later)
            setTextColor(Color.parseColor("#E3F2DF"))
            textSize = 13f
            background = laterBg
            isAllCaps = false
            setPadding(dp(16), dp(6), dp(16), dp(6))
            isFocusable = true
            setOnClickListener {
                if (!isDownloadingUpdate) {
                    dismissedBuildNumber = availableUpdate?.buildNumber
                    updateBanner.visibility = View.GONE
                    webView.requestFocus()
                }
            }
        }

        val buttonRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END
            addView(
                updateLaterButton,
                LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply { marginEnd = dp(10) },
            )
            addView(updateInstallButton)
        }

        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = bg
            visibility = View.GONE
            setPadding(dp(20), dp(14), dp(20), dp(14))
            addView(updateStatusText)
            addView(
                buttonRow,
                LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(10) },
            )
        }
    }

    private fun installedVersionCode(): Int {
        return try {
            val info = packageManager.getPackageInfo(packageName, 0)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                info.versionCode
            }
        } catch (_: Exception) {
            0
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
                setRequestProperty("Accept", "application/json, application/vnd.android.package-archive")
                setRequestProperty("User-Agent", "SofaOpenTV/${installedVersionCode()}")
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

    private fun checkForUpdateInBackground() {
        val currentCode = installedVersionCode()
        Thread {
            var conn: HttpURLConnection? = null
            try {
                conn = openHttpsConnection(updateUrl, 7000)
                if (conn.responseCode != HttpURLConnection.HTTP_OK) return@Thread
                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                val json = JSONObject(body)
                val buildName = json.optString("buildName", "").trim()
                val buildNumber = json.optInt("buildNumber", 0)
                val apkUrl = json.optString("apkUrl", "").trim()
                if (buildName.isEmpty() || buildNumber <= currentCode || !apkUrl.startsWith("https://")) {
                    return@Thread
                }
                val release = TvReleaseInfo(buildName, buildNumber, apkUrl)
                handler.post {
                    if (isFinishing || dismissedBuildNumber == release.buildNumber) return@post
                    availableUpdate = release
                    updateStatusText.text =
                        "${getString(R.string.update_available_title)} · v${release.buildName}"
                    updateInstallButton.text = getString(R.string.update_install)
                    updateInstallButton.isEnabled = true
                    updateLaterButton.isEnabled = true
                    updateBanner.visibility = View.VISIBLE
                }
            } catch (_: Exception) {
                // Silent failure when offline or rate-limited.
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    private fun startUpdateFlow(release: TvReleaseInfo) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !packageManager.canRequestPackageInstalls()
        ) {
            pendingInstallAfterPermission = release
            AlertDialog.Builder(this)
                .setTitle(R.string.update_permission_title)
                .setMessage(R.string.update_permission_message)
                .setNegativeButton(R.string.update_later) { _, _ ->
                    pendingInstallAfterPermission = null
                }
                .setPositiveButton(R.string.update_permission_open) { _, _ ->
                    try {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:$packageName"),
                        )
                        startActivity(intent)
                    } catch (_: Exception) {
                        pendingInstallAfterPermission = null
                        updateStatusText.text = getString(R.string.update_failed)
                    }
                }
                .show()
            return
        }
        downloadAndInstallUpdate(release)
    }

    private fun downloadAndInstallUpdate(release: TvReleaseInfo) {
        isDownloadingUpdate = true
        updateStatusText.text = getString(R.string.update_downloading)
        updateInstallButton.isEnabled = false
        updateLaterButton.isEnabled = false
        updateBanner.visibility = View.VISIBLE

        Thread {
            var conn: HttpURLConnection? = null
            val target = UpdateApkProvider.apkFile(this)
            val part = File(target.parentFile, "${target.name}.part")
            try {
                target.parentFile?.mkdirs()
                if (part.exists()) part.delete()

                conn = openHttpsConnection(release.apkUrl, 20000)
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
                                    handler.post {
                                        if (!isFinishing) {
                                            updateStatusText.text =
                                                "${getString(R.string.update_downloading)} $pct %"
                                        }
                                    }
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
                    throw IllegalStateException("Downloaded file is not a valid APK")
                }

                if (target.exists()) target.delete()
                if (!part.renameTo(target)) {
                    part.copyTo(target, overwrite = true)
                    part.delete()
                }

                val contentUri = UpdateApkProvider.contentUri(this)
                handler.post {
                    isDownloadingUpdate = false
                    updateLaterButton.isEnabled = true
                    updateInstallButton.isEnabled = true
                    updateInstallButton.text = getString(R.string.update_install)
                    updateStatusText.text =
                        "${getString(R.string.update_available_title)} · v${release.buildName}"
                    if (isFinishing) return@post
                    try {
                        val installIntent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(contentUri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(installIntent)
                    } catch (_: Exception) {
                        updateStatusText.text = getString(R.string.update_failed)
                        updateInstallButton.text = getString(R.string.update_retry)
                    }
                }
            } catch (_: Exception) {
                part.delete()
                handler.post {
                    isDownloadingUpdate = false
                    updateLaterButton.isEnabled = true
                    updateInstallButton.isEnabled = true
                    updateInstallButton.text = getString(R.string.update_retry)
                    updateStatusText.text = getString(R.string.update_failed)
                }
            } finally {
                conn?.disconnect()
            }
        }.start()
    }

    private fun buildOfflineOverlay(): LinearLayout {
        val cardBg = GradientDrawable().apply {
            setColor(COLOR_BG_CARD)
            cornerRadius = dp(24).toFloat()
            setStroke(dp(1), Color.parseColor("#59DBEF8E"))
        }

        val title = TextView(this).apply {
            text = getString(R.string.offline_title)
            setTextColor(Color.parseColor("#FFF8E6"))
            textSize = 26f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
        }

        val message = TextView(this).apply {
            text = getString(R.string.offline_message)
            setTextColor(Color.parseColor("#CFE6D2"))
            textSize = 16f
            gravity = Gravity.CENTER
        }

        val buttonBg = GradientDrawable().apply {
            setColor(Color.parseColor("#D5F786"))
            cornerRadius = dp(999).toFloat()
        }
        retryButton = Button(this).apply {
            text = getString(R.string.offline_retry)
            setTextColor(Color.parseColor("#0D3933"))
            textSize = 16f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            background = buttonBg
            isAllCaps = false
            setPadding(dp(28), dp(12), dp(28), dp(12))
            isFocusable = true
            setOnClickListener { reloadHome() }
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            background = cardBg
            setPadding(dp(40), dp(32), dp(40), dp(32))
            addView(title)
            addView(
                message,
                LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(12) },
            )
            addView(
                retryButton,
                LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply { topMargin = dp(24) },
            )
        }

        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(COLOR_BG)
            visibility = View.GONE
            setPadding(dp(48), dp(32), dp(48), dp(32))
            addView(
                card,
                LinearLayout.LayoutParams(
                    dp(560),
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ),
            )
        }
    }

    private fun reloadHome() {
        handler.removeCallbacks(autoRetryRunnable)
        retryScheduled = false
        mainFrameFailed = false
        offlineOverlay.visibility = View.GONE
        webView.loadUrl(homeUrl)
        webView.requestFocus()
    }

    private fun showOffline() {
        mainFrameFailed = true
        offlineOverlay.visibility = View.VISIBLE
        retryButton.requestFocus()
        if (!retryScheduled) {
            retryScheduled = true
            handler.postDelayed(autoRetryRunnable, AUTO_RETRY_MS)
        }
    }

    private fun applyImmersiveMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.systemBars())
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                )
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        handleBackPress()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            handleBackPress()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun handleBackPress() {
        if (updateBanner.visibility == View.VISIBLE && !isDownloadingUpdate) {
            dismissedBuildNumber = availableUpdate?.buildNumber
            updateBanner.visibility = View.GONE
            webView.requestFocus()
            return
        }
        showExitDialog()
    }

    private fun showExitDialog() {
        AlertDialog.Builder(this)
            .setTitle(R.string.exit_title)
            .setNegativeButton(R.string.exit_cancel, null)
            .setPositiveButton(R.string.exit_confirm) { _, _ -> finish() }
            .show()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveMode()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        applyImmersiveMode()
        if (mainFrameFailed && !retryScheduled) {
            retryScheduled = true
            handler.postDelayed(autoRetryRunnable, AUTO_RETRY_MS)
        }
        val pending = pendingInstallAfterPermission
        if (pending != null &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            packageManager.canRequestPackageInstalls()
        ) {
            pendingInstallAfterPermission = null
            downloadAndInstallUpdate(pending)
        }
    }

    override fun onPause() {
        handler.removeCallbacks(autoRetryRunnable)
        handler.removeCallbacks(updateCheckRunnable)
        retryScheduled = false
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        handler.removeCallbacks(autoRetryRunnable)
        handler.removeCallbacks(updateCheckRunnable)
        webView.destroy()
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    private inner class SofaTvWebViewClient : WebViewClient() {

        override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest?,
        ): WebResourceResponse? {
            val url = request?.url ?: return null
            // Skip the external Google Cast Receiver SDK in the standalone TV app
            // so startup never stalls on Cast scripts we do not use.
            if (url.host == "www.gstatic.com" && (url.path?.startsWith("/cast/") == true)) {
                return WebResourceResponse(
                    "text/javascript",
                    "utf-8",
                    ByteArrayInputStream(ByteArray(0)),
                )
            }
            return null
        }

        override fun shouldOverrideUrlLoading(
            view: WebView?,
            request: WebResourceRequest?,
        ): Boolean {
            val host = request?.url?.host ?: return true
            return host != allowedHost
        }

        override fun onPageFinished(view: WebView?, url: String?) {
            super.onPageFinished(view, url)
            if (!mainFrameFailed) {
                offlineOverlay.visibility = View.GONE
            }
        }

        override fun onReceivedError(
            view: WebView?,
            request: WebResourceRequest?,
            error: WebResourceError?,
        ) {
            super.onReceivedError(view, request, error)
            if (request?.isForMainFrame == true) {
                showOffline()
            }
        }
    }

    companion object {
        private const val AUTO_RETRY_MS = 5000L
        private const val UPDATE_CHECK_DELAY_MS = 1500L
        private val COLOR_BG = Color.parseColor("#09261E")
        private val COLOR_BG_CARD = Color.parseColor("#103B30")
    }
}
