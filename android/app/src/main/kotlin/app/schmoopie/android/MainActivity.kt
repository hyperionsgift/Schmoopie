package app.schmoopie.android

import android.Manifest
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Base64
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.inputmethod.EditorInfoCompat
import androidx.core.view.inputmethod.InputConnectionCompat
import app.schmoopie.android.ui.theme.SchmoopieTheme
import com.google.firebase.messaging.FirebaseMessaging
import java.io.ByteArrayOutputStream
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : FragmentActivity() {

  private var webView: WebView? = null
  private var filePathCallback: ValueCallback<Array<Uri>>? = null
  private var pendingCameraUri: Uri? = null
  private var pendingGeoOrigin: String? = null
  private var pendingGeoCallback: GeolocationPermissions.Callback? = null
  private var pendingWebPermissionRequest: PermissionRequest? = null
  private var pendingFileChooserCallback: ValueCallback<Array<Uri>>? = null
  private var pendingFileChooserParams: WebChromeClient.FileChooserParams? = null
  private val pendingSharedPhotos = mutableListOf<String>()

  private var isPageLoading by mutableStateOf(true)
  private var hasInitialLoadCompleted by mutableStateOf(false)
  private var errorMessage by mutableStateOf<String?>(null)
  private var activeBaseUrl by mutableStateOf(BuildConfig.PRIMARY_URL)
  private var triedFallback by mutableStateOf(false)

  private val allowedInAppHosts = setOf(
    "schmoopie.app",
    "www.schmoopie.app",
    "studio--schmoopie-shared-moments.us-central1.hosted.app",
    "schmoopie-shared-moments.firebaseapp.com",
    "accounts.google.com",
    "10.0.2.2",
    "127.0.0.1",
    "localhost"
  )

  private val fileChooserLauncher =
    registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
      val callback = filePathCallback ?: return@registerForActivityResult
      filePathCallback = null

      if (result.resultCode != RESULT_OK) {
        callback.onReceiveValue(null)
        return@registerForActivityResult
      }

      val data = result.data
      val uris = mutableListOf<Uri>()

      val clipData = data?.clipData
      if (clipData != null && clipData.itemCount > 0) {
        for (i in 0 until clipData.itemCount) {
          clipData.getItemAt(i).uri?.let { uris.add(it) }
        }
      } else if (data?.data != null) {
        uris.add(data.data!!)
      } else {
        pendingCameraUri?.let { uris.add(it) }
      }

      pendingCameraUri = null
      callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
    }

  private val locationPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { permissions ->
      val granted =
        permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
          permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true
      pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
      pendingGeoOrigin = null
      pendingGeoCallback = null
    }

  private val webMediaPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
      val webReq = pendingWebPermissionRequest
      pendingWebPermissionRequest = null
      if (webReq == null) return@registerForActivityResult

      val hasCamera =
        results[Manifest.permission.CAMERA] == true ||
          ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED
      val hasAudio =
        results[Manifest.permission.RECORD_AUDIO] == true ||
          ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

      val grantedResources = webReq.resources.filter { res ->
        (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE && hasCamera) ||
          (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE && hasAudio)
      }.toTypedArray()

      if (grantedResources.isNotEmpty()) {
        webReq.grant(grantedResources)
      } else {
        webReq.deny()
      }
    }

  private val cameraPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      val webReq = pendingWebPermissionRequest
      pendingWebPermissionRequest = null
      if (webReq != null) {
        if (granted) {
          val allowedResources = webReq.resources.filter {
            it == PermissionRequest.RESOURCE_VIDEO_CAPTURE ||
              it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
          }.toTypedArray()
          if (allowedResources.isNotEmpty()) {
            webReq.grant(allowedResources)
          } else {
            webReq.deny()
          }
        } else {
          webReq.deny()
        }
      }

      val fcCallback = pendingFileChooserCallback
      val fcParams = pendingFileChooserParams
      pendingFileChooserCallback = null
      pendingFileChooserParams = null
      if (fcCallback != null && fcParams != null) {
        launchFileChooserInternal(fcCallback, fcParams, allowCamera = granted)
      }
    }

  private val notificationPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) {
        fetchAndBroadcastFcmToken()
      } else {
        dispatchNativePushEvent(permission = "denied", token = "")
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    SchmoopieFirebaseMessagingService.ensureNotificationChannel(this)
    SchmoopieFirebaseMessagingService.onTokenRefreshedListener = { refreshedToken ->
      runOnUiThread {
        dispatchNativePushEvent(permission = getCurrentNotificationStatus(), token = refreshedToken)
      }
    }
    if (getCurrentNotificationStatus() == "granted") {
      fetchAndBroadcastFcmToken()
    }

    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#0A0A12")),
      navigationBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#0A0A12"))
    )

    val launchUrl = resolveInitialUrl(intent)
    activeBaseUrl = launchUrl

    setContent {
      SchmoopieTheme(darkTheme = true) {
        Surface(
          modifier = Modifier.fillMaxSize(),
          color = Color(0xFF0A0A12)
        ) {
          SchmoopieAppContainer(
            initialUrl = launchUrl,
            isLoading = isPageLoading && !hasInitialLoadCompleted,
            errorMessage = errorMessage,
            onRetry = {
              errorMessage = null
              isPageLoading = true
              webView?.loadUrl(activeBaseUrl)
            },
            onWebViewReady = { wv -> webView = wv }
          )
        }
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    val resolvedUrl = resolveIncomingAuthOrDeepLink(intent)
    if (!resolvedUrl.isNullOrBlank()) {
      errorMessage = null
      webView?.loadUrl(resolvedUrl)
    }
  }

  override fun onDestroy() {
    SchmoopieFirebaseMessagingService.onTokenRefreshedListener = null
    filePathCallback?.onReceiveValue(null)
    filePathCallback = null
    webView?.destroy()
    webView = null
    super.onDestroy()
  }

  private fun getActiveOrigin(): String {
    return try {
      val parsed = Uri.parse(activeBaseUrl)
      val scheme = parsed.scheme
      val host = parsed.host
      if (!scheme.isNullOrBlank() && !host.isNullOrBlank()) {
        val port = if (parsed.port != -1) ":${parsed.port}" else ""
        "$scheme://$host$port"
      } else {
        BuildConfig.PRIMARY_URL.trimEnd('/')
      }
    } catch (_: Exception) {
      BuildConfig.PRIMARY_URL.trimEnd('/')
    }
  }

  private fun resolveIncomingAuthOrDeepLink(intent: Intent?): String? {
    val notifHref = intent?.getStringExtra(SchmoopieFirebaseMessagingService.EXTRA_NOTIFICATION_HREF)
      ?: intent?.getStringExtra("href")
    if (!notifHref.isNullOrBlank() && notifHref.startsWith("/")) {
      return "${getActiveOrigin()}$notifHref"
    }

    val shareUrl = resolveIncomingShareIntent(intent)
    if (!shareUrl.isNullOrBlank()) {
      return shareUrl
    }

    val data = intent?.data ?: return null
    if (data.scheme.equals("schmoopie", ignoreCase = true) &&
      data.host.equals("auth-callback", ignoreCase = true)
    ) {
      val token = data.getQueryParameter("token")
      if (!token.isNullOrBlank()) {
        return "${getActiveOrigin()}/mobile-google-auth/complete?token=${Uri.encode(token)}"
      }
      return "${getActiveOrigin()}/login"
    }

    if (data.scheme.equals("schmoopie", ignoreCase = true) &&
      data.host.equals("open", ignoreCase = true)
    ) {
      val path = data.getQueryParameter("path").orEmpty().ifBlank { "/dashboard" }
      val cleanPath = if (path.startsWith("/")) path else "/$path"
      return "${getActiveOrigin()}$cleanPath"
    }

    val raw = intent.dataString
    if (!raw.isNullOrBlank() && raw.startsWith("https://")) {
      return raw
    }
    return null
  }

  @Suppress("DEPRECATION")
  private fun resolveIncomingShareIntent(intent: Intent?): String? {
    if (intent == null) return null
    val action = intent.action ?: return null
    val type = intent.type ?: return null

    if (action == Intent.ACTION_SEND && type.startsWith("text/")) {
      val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
      val sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
      if (sharedText.isBlank() && sharedSubject.isBlank()) return null

      val urlRegex = Regex("https?://[^\\s<>\"'()]+", RegexOption.IGNORE_CASE)
      val match = urlRegex.find(sharedText)
      val extractedUrl = match?.value?.trimEnd('.', ',', ';', '!', '?').orEmpty()
      val remainingText = if (extractedUrl.isNotBlank()) {
        sharedText.replace(extractedUrl, "").trim()
      } else {
        sharedText
      }

      val uriBuilder = Uri.parse("${getActiveOrigin()}/dashboard").buildUpon()
        .appendQueryParameter("shareIncoming", "1")
      if (extractedUrl.isNotBlank()) {
        uriBuilder.appendQueryParameter("shareUrl", extractedUrl)
      }
      if (sharedSubject.isNotBlank()) {
        uriBuilder.appendQueryParameter("shareTitle", sharedSubject.take(240))
      }
      if (remainingText.isNotBlank()) {
        uriBuilder.appendQueryParameter("shareText", remainingText.take(1000))
      }
      return uriBuilder.build().toString()
    }

    if ((action == Intent.ACTION_SEND || action == Intent.ACTION_SEND_MULTIPLE) &&
      type.startsWith("image/")
    ) {
      val uris = mutableListOf<Uri>()
      if (action == Intent.ACTION_SEND) {
        val singleUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
        if (singleUri != null) uris.add(singleUri)
      } else {
        val list = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
          intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
        }
        if (list != null) uris.addAll(list)
      }

      if (uris.isEmpty()) return null

      synchronized(pendingSharedPhotos) {
        pendingSharedPhotos.clear()
        for (uri in uris.take(6)) {
          encodeSharedImageUri(uri)?.let { pendingSharedPhotos.add(it) }
        }
      }

      val sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
      val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
      val uriBuilder = Uri.parse("${getActiveOrigin()}/dashboard").buildUpon()
        .appendQueryParameter("shareIncoming", "1")
        .appendQueryParameter("sharePhotos", "1")
      if (sharedSubject.isNotBlank()) {
        uriBuilder.appendQueryParameter("shareTitle", sharedSubject.take(240))
      }
      if (sharedText.isNotBlank()) {
        uriBuilder.appendQueryParameter("shareText", sharedText.take(1000))
      }
      return uriBuilder.build().toString()
    }

    return null
  }

  private fun encodeSharedImageUri(uri: Uri): String? {
    return try {
      val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      contentResolver.openInputStream(uri)?.use { stream ->
        BitmapFactory.decodeStream(stream, null, boundsOpts)
      }
      var sampleSize = 1
      val maxDim = 1600
      while (boundsOpts.outWidth / sampleSize > maxDim * 2 ||
        boundsOpts.outHeight / sampleSize > maxDim * 2
      ) {
        sampleSize *= 2
      }
      val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
      val decoded = contentResolver.openInputStream(uri)?.use { stream ->
        BitmapFactory.decodeStream(stream, null, decodeOpts)
      } ?: return null

      val scaled = if (decoded.width > maxDim || decoded.height > maxDim) {
        val ratio = minOf(maxDim.toFloat() / decoded.width, maxDim.toFloat() / decoded.height)
        val w = (decoded.width * ratio).toInt().coerceAtLeast(1)
        val h = (decoded.height * ratio).toInt().coerceAtLeast(1)
        Bitmap.createScaledBitmap(decoded, w, h, true).also {
          if (it !== decoded) decoded.recycle()
        }
      } else {
        decoded
      }

      val out = ByteArrayOutputStream()
      scaled.compress(Bitmap.CompressFormat.JPEG, 85, out)
      scaled.recycle()
      val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
      "data:image/jpeg;base64,$b64"
    } catch (_: Exception) {
      null
    }
  }

  private fun resolveInitialUrl(intent: Intent?): String {
    return resolveIncomingAuthOrDeepLink(intent) ?: BuildConfig.PRIMARY_URL
  }

  private fun launchGoogleSignInCustomTab() {
    val authUrl = Uri.parse("${getActiveOrigin()}/mobile-google-auth")
    try {
      val customTabsIntent = CustomTabsIntent.Builder()
        .setShowTitle(true)
        .build()
      customTabsIntent.launchUrl(this, authUrl)
    } catch (_: Exception) {
      openExternalUri(authUrl)
    }
  }

  private fun launchPasskeySignInCustomTab() {
    val authUrl = Uri.parse("${getActiveOrigin()}/mobile-passkey-auth")
    try {
      val customTabsIntent = CustomTabsIntent.Builder()
        .setShowTitle(true)
        .build()
      customTabsIntent.launchUrl(this, authUrl)
    } catch (_: Exception) {
      openExternalUri(authUrl)
    }
  }

  private fun launchPasskeySetupCustomTab(setupToken: String) {
    val setupUrl = Uri.parse("${getActiveOrigin()}/mobile-passkey-setup?token=${Uri.encode(setupToken)}")
    try {
      val customTabsIntent = CustomTabsIntent.Builder()
        .setShowTitle(true)
        .build()
      customTabsIntent.launchUrl(this, setupUrl)
    } catch (_: Exception) {
      openExternalUri(setupUrl)
    }
  }

  private fun getBiometricAvailabilityStatus(): String {
    return try {
      val bm = BiometricManager.from(this)
      val weakOrCred =
        BiometricManager.Authenticators.BIOMETRIC_WEAK or
          BiometricManager.Authenticators.DEVICE_CREDENTIAL
      when (bm.canAuthenticate(weakOrCred)) {
        BiometricManager.BIOMETRIC_SUCCESS -> return "available"
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> {
          // Check if device PIN/pattern/password is enrolled as fallback
          val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
          return if (km?.isDeviceSecure == true) "available" else "none"
        }
      }
      if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS ||
        bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
      ) {
        return "available"
      }
      val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
      if (km?.isDeviceSecure == true) "available" else "unavailable"
    } catch (_: Exception) {
      "unavailable"
    }
  }

  private fun dispatchBiometricResult(success: Boolean, error: String? = null) {
    val payload = JSONObject().apply {
      put("success", success)
      if (!error.isNullOrBlank()) put("error", error)
    }.toString()
    val js = "window.dispatchEvent(new CustomEvent('schmoopie:biometric-result', { detail: $payload }));"
    webView?.post {
      webView?.evaluateJavascript(js, null)
    }
  }

  private fun showNativeBiometricPrompt(reason: String) {
    runOnUiThread {
      try {
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(
          this,
          executor,
          object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
              dispatchBiometricResult(success = true)
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
              dispatchBiometricResult(success = false, error = errString.toString())
            }

            override fun onAuthenticationFailed() {
              // User can retry within the system prompt; final cancel/lockout arrives in onAuthenticationError
            }
          }
        )
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
          .setTitle("Schmoopie")
          .setSubtitle(reason.ifBlank { "Unlock with biometrics" })
          .setAllowedAuthenticators(
            BiometricManager.Authenticators.BIOMETRIC_WEAK or
              BiometricManager.Authenticators.DEVICE_CREDENTIAL
          )
          .build()
        prompt.authenticate(promptInfo)
      } catch (e: Exception) {
        dispatchBiometricResult(success = false, error = e.message ?: "Biometric prompt failed.")
      }
    }
  }

  private fun getCurrentNotificationStatus(): String {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        this,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      if (granted) {
        return if (NotificationManagerCompat.from(this).areNotificationsEnabled()) "granted" else "denied"
      }
      return if (shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
        "default"
      } else {
        "default"
      }
    }
    return if (NotificationManagerCompat.from(this).areNotificationsEnabled()) "granted" else "denied"
  }

  private fun fetchAndBroadcastFcmToken() {
    try {
      FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
        val token = if (task.isSuccessful) task.result.orEmpty() else ""
        if (token.isNotBlank()) {
          SchmoopieFirebaseMessagingService.saveCachedToken(applicationContext, token)
        }
        runOnUiThread {
          dispatchNativePushEvent(
            permission = getCurrentNotificationStatus(),
            token = token.ifBlank { SchmoopieFirebaseMessagingService.getCachedToken(applicationContext) }
          )
        }
      }
    } catch (_: Exception) {
      dispatchNativePushEvent(
        permission = getCurrentNotificationStatus(),
        token = SchmoopieFirebaseMessagingService.getCachedToken(applicationContext)
      )
    }
  }

  private fun dispatchNativePushEvent(permission: String, token: String) {
    val payload = JSONObject().apply {
      put("permission", permission)
      put("token", token)
    }.toString()
    val js = "window.dispatchEvent(new CustomEvent('schmoopie:native-push-token', { detail: $payload }));"
    webView?.post {
      webView?.evaluateJavascript(js, null)
    }
  }

  private inner class SchmoopieAndroidBridge {
    @JavascriptInterface
    fun startGoogleSignIn() {
      runOnUiThread {
        launchGoogleSignInCustomTab()
      }
    }

    @JavascriptInterface
    fun startPasskeySignIn() {
      runOnUiThread {
        launchPasskeySignInCustomTab()
      }
    }

    @JavascriptInterface
    fun startPasskeySetup(setupToken: String?) {
      val token = setupToken?.trim().orEmpty()
      if (token.isBlank()) return
      runOnUiThread {
        launchPasskeySetupCustomTab(token)
      }
    }

    @JavascriptInterface
    fun openExternalUrl(url: String?) {
      val raw = url?.trim().orEmpty()
      if (raw.isBlank()) return
      runOnUiThread {
        val parsed = Uri.parse(raw)
        try {
          val customTabsIntent = CustomTabsIntent.Builder()
            .setShowTitle(true)
            .build()
          customTabsIntent.launchUrl(this@MainActivity, parsed)
        } catch (_: Exception) {
          openExternalUri(parsed)
        }
      }
    }

    @JavascriptInterface
    fun getAppVersion(): String {
      return "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
    }

    @JavascriptInterface
    fun isBiometricAvailable(): String {
      return getBiometricAvailabilityStatus()
    }

    @JavascriptInterface
    fun authenticateBiometrics(reason: String?) {
      showNativeBiometricPrompt(reason ?: "Unlock Schmoopie")
    }

    @JavascriptInterface
    fun consumePendingSharedPhotos(): String {
      synchronized(pendingSharedPhotos) {
        val arr = JSONArray()
        for (item in pendingSharedPhotos) {
          arr.put(item)
        }
        pendingSharedPhotos.clear()
        return arr.toString()
      }
    }

    @JavascriptInterface
    fun getNativePushStatus(): String {
      return getCurrentNotificationStatus()
    }

    @JavascriptInterface
    fun getNativePushToken(): String {
      return SchmoopieFirebaseMessagingService.getCachedToken(applicationContext)
    }

    @JavascriptInterface
    fun requestNativePushPermission() {
      runOnUiThread {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          val granted = ContextCompat.checkSelfPermission(
            this@MainActivity,
            Manifest.permission.POST_NOTIFICATIONS
          ) == PackageManager.PERMISSION_GRANTED
          if (granted) {
            fetchAndBroadcastFcmToken()
          } else {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
          }
        } else {
          fetchAndBroadcastFcmToken()
        }
      }
    }
  }

  private fun fallbackToHostedApp(): Boolean {
    if (!triedFallback && activeBaseUrl.startsWith(BuildConfig.PRIMARY_URL)) {
      triedFallback = true
      activeBaseUrl = BuildConfig.FALLBACK_URL
      errorMessage = null
      isPageLoading = true
      webView?.post {
        webView?.loadUrl(BuildConfig.FALLBACK_URL)
      }
      return true
    }
    return false
  }

  private fun launchFileChooser(
    callback: ValueCallback<Array<Uri>>,
    params: WebChromeClient.FileChooserParams
  ): Boolean {
    val hasCameraPermission =
      ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
        PackageManager.PERMISSION_GRANTED
    val wantsImage = params.acceptTypes.isNullOrEmpty() ||
      params.acceptTypes.any { it.isBlank() || it.startsWith("image") || it == "*/*" }

    if (wantsImage && !hasCameraPermission) {
      pendingFileChooserCallback?.onReceiveValue(null)
      pendingFileChooserCallback = callback
      pendingFileChooserParams = params
      cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
      return true
    }

    return launchFileChooserInternal(callback, params, allowCamera = hasCameraPermission)
  }

  private fun launchFileChooserInternal(
    callback: ValueCallback<Array<Uri>>,
    params: WebChromeClient.FileChooserParams,
    allowCamera: Boolean
  ): Boolean {
    filePathCallback?.onReceiveValue(null)
    filePathCallback = callback

    // If HTML input requested capture="environment" / capture="user" directly, open Camera right away
    if (allowCamera && params.isCaptureEnabled) {
      val directCamera = createCameraIntent()
      if (directCamera != null) {
        return try {
          fileChooserLauncher.launch(directCamera)
          true
        } catch (_: Exception) {
          filePathCallback = null
          false
        }
      }
    }

    val allowMultiple = params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE
    val acceptTypes = params.acceptTypes?.filter { it.isNotBlank() }.orEmpty()
    val mimeType = if (acceptTypes.size == 1) acceptTypes.first() else "*/*"

    val galleryIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = if (mimeType.contains("/")) mimeType else "image/*"
      if (allowMultiple) {
        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
      }
    }

    val extraIntents = mutableListOf<Intent>()
    if (allowCamera) {
      createCameraIntent()?.let { extraIntents.add(it) }
    }

    val chooser = Intent.createChooser(galleryIntent, "Take or choose a photo").apply {
      if (extraIntents.isNotEmpty()) {
        putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
      }
    }

    return try {
      fileChooserLauncher.launch(chooser)
      true
    } catch (_: Exception) {
      filePathCallback = null
      false
    }
  }

  private fun createCameraIntent(): Intent? {
    return try {
      val dir = File(cacheDir, "captures").apply { mkdirs() }
      val file = File(dir, "schmoopie_${System.currentTimeMillis()}.jpg")
      val uri = FileProvider.getUriForFile(this, "${BuildConfig.APPLICATION_ID}.fileprovider", file)
      pendingCameraUri = uri
      Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
        putExtra(MediaStore.EXTRA_OUTPUT, uri)
        addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      }
    } catch (_: Exception) {
      null
    }
  }

  /**
   * Custom WebView enabling native Android keyboard rich media insertion (e.g., Gboard /
   * Samsung Keyboard GIFs & stickers) via InputConnectionCompat, forwarding the media to
   * the web app through the `schmoopie:keyboard-media` CustomEvent.
   */
  private inner class SchmoopieWebView(context: Context) : WebView(context) {
    @Suppress("DEPRECATION")
    override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? {
      val baseConnection = super.onCreateInputConnection(outAttrs) ?: return null
      EditorInfoCompat.setContentMimeTypes(
        outAttrs,
        arrayOf("image/gif", "image/png", "image/jpeg", "image/webp")
      )
      val callback = InputConnectionCompat.OnCommitContentListener { inputContentInfo, flags, _ ->
        val needsPermission =
          (flags and InputConnectionCompat.INPUT_CONTENT_GRANT_READ_URI_PERMISSION) != 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1 && needsPermission) {
          try {
            inputContentInfo.requestPermission()
          } catch (_: Exception) {
            return@OnCommitContentListener false
          }
        }

        val contentUri = inputContentInfo.contentUri
        val linkUri = inputContentInfo.linkUri?.toString()
        val mimeType = inputContentInfo.description.let { desc ->
          if (desc.mimeTypeCount > 0) desc.getMimeType(0) else null
        } ?: contentResolver.getType(contentUri) ?: "image/gif"

        Thread {
          try {
            val bytes = contentResolver.openInputStream(contentUri)?.use { input ->
              val buffer = ByteArrayOutputStream()
              val chunk = ByteArray(16 * 1024)
              var total = 0
              val maxBytes = 12 * 1024 * 1024 // 12 MB safety cap
              while (true) {
                val read = input.read(chunk)
                if (read <= 0) break
                total += read
                if (total > maxBytes) {
                  return@use null
                }
                buffer.write(chunk, 0, read)
              }
              buffer.toByteArray()
            }

            if (bytes != null && bytes.isNotEmpty()) {
              val ext = when {
                mimeType.contains("gif", ignoreCase = true) -> "gif"
                mimeType.contains("webp", ignoreCase = true) -> "webp"
                mimeType.contains("png", ignoreCase = true) -> "png"
                else -> "jpg"
              }
              val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
              val dataUri = "data:$mimeType;base64,$b64"
              val payload = JSONObject().apply {
                put("dataUri", dataUri)
                put("mimeType", mimeType)
                put("fileName", "gboard_${System.currentTimeMillis()}.$ext")
                if (!linkUri.isNullOrBlank()) put("linkUri", linkUri)
              }.toString()
              val js = "window.dispatchEvent(new CustomEvent('schmoopie:keyboard-media', { cancelable: true, detail: $payload }));"
              post {
                evaluateJavascript(js, null)
              }
            }
          } catch (_: Exception) {
            // Ignore unreadable keyboard media URI
          } finally {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N_MR1 && needsPermission) {
              try {
                inputContentInfo.releasePermission()
              } catch (_: Exception) {
              }
            }
          }
        }.start()

        true
      }
      return InputConnectionCompat.createWrapper(baseConnection, outAttrs, callback)
    }
  }

  private fun openExternalUri(uri: Uri) {
    try {
      startActivity(Intent(Intent.ACTION_VIEW, uri))
    } catch (_: Exception) {
      // No external app registered to handle this scheme
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  @Composable
  private fun SchmoopieAppContainer(
    initialUrl: String,
    isLoading: Boolean,
    errorMessage: String?,
    onRetry: () -> Unit,
    onWebViewReady: (WebView) -> Unit
  ) {
    BackHandler(enabled = true) {
      val wv = webView
      if (wv != null && wv.canGoBack()) {
        wv.goBack()
      } else {
        finish()
      }
    }

    Box(
      modifier = Modifier
        .fillMaxSize()
        .background(Color(0xFF0A0A12))
        .systemBarsPadding()
        .imePadding()
    ) {
      AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { context ->
          SchmoopieWebView(context).apply {
            setBackgroundColor(AndroidColor.parseColor("#0A0A12"))

            settings.apply {
              javaScriptEnabled = true
              domStorageEnabled = true
              allowFileAccess = true
              allowContentAccess = true
              setGeolocationEnabled(true)
              loadWithOverviewMode = true
              useWideViewPort = true
              mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
              mediaPlaybackRequiresUserGesture = false
              javaScriptCanOpenWindowsAutomatically = true
              // Clean user agent so OAuth flows and modern web features behave smoothly
              userAgentString = userAgentString.replace("; wv", "")
            }

            val webViewInstance = this
            addJavascriptInterface(SchmoopieAndroidBridge(), "SchmoopieAndroid")
            CookieManager.getInstance().apply {
              setAcceptCookie(true)
              setAcceptThirdPartyCookies(webViewInstance, true)
            }

            webViewClient = object : WebViewClient() {
              override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
              ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase().orEmpty()

                if (scheme == "tel" || scheme == "sms" || scheme == "mailto") {
                  openExternalUri(uri)
                  return true
                }

                if (scheme == "http" || scheme == "https") {
                  val host = uri.host?.lowercase().orEmpty()
                  val isInternal = allowedInAppHosts.any { allowed ->
                    host == allowed || host.endsWith(".$allowed")
                  }
                  if (!isInternal) {
                    openExternalUri(uri)
                    return true
                  }
                }
                return false
              }

              override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (errorMessage == null) {
                  isPageLoading = false
                  hasInitialLoadCompleted = true
                }
              }

              override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
              ) {
                handler?.cancel()
                val failingUrl = error?.url.orEmpty()
                if (failingUrl.startsWith(BuildConfig.PRIMARY_URL) && fallbackToHostedApp()) {
                  return
                }
                isPageLoading = false
                this@MainActivity.errorMessage =
                  "Waiting for secure SSL certificate on schmoopie.app. Tap Retry to connect."
              }

              override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
              ) {
                if (request?.isForMainFrame != true) return
                val failingUrl = request.url?.toString().orEmpty()
                if (failingUrl.startsWith(BuildConfig.PRIMARY_URL) && fallbackToHostedApp()) {
                  return
                }
                isPageLoading = false
                this@MainActivity.errorMessage =
                  error?.description?.toString() ?: "Unable to connect to Schmoopie."
              }
            }

            webChromeClient = object : WebChromeClient() {
              override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val host = request.origin?.host?.lowercase().orEmpty()
                val isAllowedOrigin = allowedInAppHosts.any { allowed ->
                  host == allowed || host.endsWith(".$allowed")
                }
                val wantsCamera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                if (!isAllowedOrigin || (!wantsCamera && !wantsAudio)) {
                  request.deny()
                  return
                }

                runOnUiThread {
                  val missingPermissions = mutableListOf<String>()
                  if (wantsCamera &&
                    ContextCompat.checkSelfPermission(
                      this@MainActivity,
                      Manifest.permission.CAMERA
                    ) != PackageManager.PERMISSION_GRANTED
                  ) {
                    missingPermissions.add(Manifest.permission.CAMERA)
                  }
                  if (wantsAudio &&
                    ContextCompat.checkSelfPermission(
                      this@MainActivity,
                      Manifest.permission.RECORD_AUDIO
                    ) != PackageManager.PERMISSION_GRANTED
                  ) {
                    missingPermissions.add(Manifest.permission.RECORD_AUDIO)
                  }

                  if (missingPermissions.isEmpty()) {
                    val allowedResources = request.resources.filter { res ->
                      res == PermissionRequest.RESOURCE_VIDEO_CAPTURE ||
                        res == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                    }.toTypedArray()
                    request.grant(allowedResources)
                  } else {
                    pendingWebPermissionRequest?.deny()
                    pendingWebPermissionRequest = request
                    webMediaPermissionLauncher.launch(missingPermissions.toTypedArray())
                  }
                }
              }

              override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
              ): Boolean {
                if (filePathCallback == null || fileChooserParams == null) return false
                return launchFileChooser(filePathCallback, fileChooserParams)
              }

              override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
              ) {
                if (origin == null || callback == null) return
                val hasFine =
                  ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.ACCESS_FINE_LOCATION
                  ) == PackageManager.PERMISSION_GRANTED
                val hasCoarse =
                  ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                  ) == PackageManager.PERMISSION_GRANTED

                if (hasFine || hasCoarse) {
                  callback.invoke(origin, true, false)
                } else {
                  pendingGeoOrigin = origin
                  pendingGeoCallback = callback
                  locationPermissionLauncher.launch(
                    arrayOf(
                      Manifest.permission.ACCESS_FINE_LOCATION,
                      Manifest.permission.ACCESS_COARSE_LOCATION
                    )
                  )
                }
              }
            }

            onWebViewReady(this)
            loadUrl(initialUrl)
          }
        }
      )

      // Branded Neo-Glass Loading Overlay
      AnimatedVisibility(
        visible = isLoading && errorMessage == null,
        enter = fadeIn(),
        exit = fadeOut()
      ) {
        Box(
          modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0A12)),
          contentAlignment = Alignment.Center
        ) {
          Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
          ) {
            Box(
              modifier = Modifier
                .size(76.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(
                  Brush.linearGradient(
                    colors = listOf(Color(0xFF8B5CF6), Color(0xFFA855F7), Color(0xFFF5C396))
                  )
                ),
              contentAlignment = Alignment.Center
            ) {
              Text(
                text = "S",
                color = Color.White,
                fontSize = 38.sp,
                fontWeight = FontWeight.ExtraBold
              )
            }
            Spacer(modifier = Modifier.height(20.dp))
            Text(
              text = "Schmoopie",
              color = Color(0xFFF4F4FA),
              fontSize = 26.sp,
              fontWeight = FontWeight.Bold
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
              text = "Shared Moments",
              color = Color(0xFFA1A1B8),
              fontSize = 14.sp
            )
            Spacer(modifier = Modifier.height(24.dp))
            CircularProgressIndicator(
              modifier = Modifier.size(26.dp),
              strokeWidth = 2.5.dp,
              color = Color(0xFFA855F7)
            )
          }
        }
      }

      // Offline / Error Recovery Screen
      if (errorMessage != null) {
        Box(
          modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0A0A12))
            .padding(32.dp),
          contentAlignment = Alignment.Center
        ) {
          Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
          ) {
            Text(
              text = "Couldn't reach Schmoopie",
              style = MaterialTheme.typography.headlineSmall,
              color = Color.White,
              fontWeight = FontWeight.Bold,
              textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(
              text = errorMessage,
              style = MaterialTheme.typography.bodyMedium,
              color = Color(0xFFA1A1B8),
              textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(24.dp))
            Button(
              onClick = onRetry,
              shape = RoundedCornerShape(999.dp),
              colors = ButtonDefaults.buttonColors(
                containerColor = Color(0xFF8B5CF6),
                contentColor = Color.White
              )
            ) {
              Text("Retry Connection", modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp))
            }
          }
        }
      }
    }
  }
}
