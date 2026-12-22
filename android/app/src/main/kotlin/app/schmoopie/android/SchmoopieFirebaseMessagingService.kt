package app.schmoopie.android

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class SchmoopieFirebaseMessagingService : FirebaseMessagingService() {

  override fun onNewToken(token: String) {
    super.onNewToken(token)
    saveCachedToken(applicationContext, token)
    onTokenRefreshedListener?.invoke(token)
  }

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    super.onMessageReceived(remoteMessage)
    ensureNotificationChannel(applicationContext)

    val title = remoteMessage.notification?.title
      ?: remoteMessage.data["title"]
      ?: "Schmoopie"
    val body = remoteMessage.notification?.body
      ?: remoteMessage.data["body"]
      ?: "You have a new shared moment!"
    val href = remoteMessage.data["href"]
      ?.takeIf { it.startsWith("/") }
      ?: "/dashboard"

    showSystemNotification(title = title, body = body, href = href)
  }

  private fun showSystemNotification(title: String, body: String, href: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        this,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) return
    }

    val intent = Intent(this, MainActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra(EXTRA_NOTIFICATION_HREF, href)
    }

    val pendingIntent = PendingIntent.getActivity(
      this,
      (System.currentTimeMillis() and 0xFFFFFF).toInt(),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setColor(0xFFA855F7.toInt())
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setDefaults(NotificationCompat.DEFAULT_ALL)
      .setAutoCancel(true)
      .setContentIntent(pendingIntent)
      .build()

    try {
      NotificationManagerCompat.from(this)
        .notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification)
    } catch (_: SecurityException) {
      // Permission was revoked between check and notify
    }
  }

  companion object {
    const val CHANNEL_ID = "schmoopie_alerts"
    const val EXTRA_NOTIFICATION_HREF = "schmoopie_href"
    private const val PREFS_NAME = "schmoopie_push_prefs"
    private const val KEY_FCM_TOKEN = "fcm_token"

    @Volatile
    var onTokenRefreshedListener: ((String) -> Unit)? = null

    fun saveCachedToken(context: Context, token: String) {
      context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_FCM_TOKEN, token)
        .apply()
    }

    fun getCachedToken(context: Context): String {
      return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        .getString(KEY_FCM_TOKEN, "")
        .orEmpty()
    }

    fun ensureNotificationChannel(context: Context) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
          ?: return
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Schmoopie Alerts",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Messages, moments, date invites, and updates from your Schmoopie."
          enableLights(true)
          lightColor = 0xFFA855F7.toInt()
          enableVibration(true)
        }
        manager.createNotificationChannel(channel)
      }
    }
  }
}
