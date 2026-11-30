package com.diabuddy.firebase

import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import com.diabuddy.notifications.DiaBuddyNotificationChannels
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class DiaBuddyFirebaseMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.notification?.title ?: "DiaBuddy Alert"
        val body = message.notification?.body ?: "Please review your latest diabetes safety update."
        val notification = NotificationCompat.Builder(this, DiaBuddyNotificationChannels.CRITICAL)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(2401, notification)
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        // TODO: send token to backend push registration endpoint.
    }
}

