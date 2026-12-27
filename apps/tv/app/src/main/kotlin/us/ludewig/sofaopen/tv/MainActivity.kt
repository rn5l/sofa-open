package us.ludewig.sofaopen.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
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
import java.io.ByteArrayInputStream

/**
 * Fullscreen hardware-accelerated WebView wrapper for Google TV / Android TV.
 * Loads Sofa Open without Google Cast and pairs phones via the built-in QR/WebSocket relay.
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var retryButton: Button
    private lateinit var homeUrl: String
    private lateinit var allowedHost: String

    private val handler = Handler(Looper.getMainLooper())
    private var mainFrameFailed = false
    private var retryScheduled = false
    private val autoRetryRunnable = Runnable {
        retryScheduled = false
        if (!isFinishing && mainFrameFailed) {
            reloadHome()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        homeUrl = getString(R.string.sofa_open_tv_url)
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

        setContentView(root)
        applyImmersiveMode()

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            reloadHome()
        }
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
        showExitDialog()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            showExitDialog()
            return true
        }
        return super.onKeyDown(keyCode, event)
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
    }

    override fun onPause() {
        handler.removeCallbacks(autoRetryRunnable)
        retryScheduled = false
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        handler.removeCallbacks(autoRetryRunnable)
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
        private val COLOR_BG = Color.parseColor("#09261E")
        private val COLOR_BG_CARD = Color.parseColor("#103B30")
    }
}
