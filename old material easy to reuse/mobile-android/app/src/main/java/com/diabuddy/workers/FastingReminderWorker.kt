package com.diabuddy.workers

import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.diabuddy.notifications.DiaBuddyNotificationChannels

class FastingReminderWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        val notification = NotificationCompat.Builder(applicationContext, DiaBuddyNotificationChannels.REMINDER)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("DiaBuddy Reminder")
            .setContentText("Time for your glucose check during fasting window.")
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()

        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(1201, notification)
        return Result.success()
    }
}

