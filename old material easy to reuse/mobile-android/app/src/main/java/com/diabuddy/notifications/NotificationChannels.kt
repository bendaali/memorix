package com.diabuddy.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build

object DiaBuddyNotificationChannels {
    const val CRITICAL = "critical_alerts"
    const val REMINDER = "treatment_reminders"
    const val MOTIVATION = "motivation_updates"

    fun register(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channels = listOf(
            NotificationChannel(CRITICAL, "Critical Alerts", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Hypoglycemia/hyperglycemia risk alerts and fasting safety notices."
            },
            NotificationChannel(REMINDER, "Reminders", NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = "Medication, insulin, and glucose check reminders."
            },
            NotificationChannel(MOTIVATION, "Motivation", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Gamification progress, streaks, and positive coaching."
            },
        )
        manager.createNotificationChannels(channels)
    }
}

