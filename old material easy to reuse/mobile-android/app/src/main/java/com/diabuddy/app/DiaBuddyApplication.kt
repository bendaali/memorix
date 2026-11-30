package com.diabuddy.app

import android.app.Application
import com.diabuddy.notifications.DiaBuddyNotificationChannels
import com.diabuddy.reminders.ReminderScheduler

class DiaBuddyApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        DiaBuddyNotificationChannels.register(this)
        ReminderScheduler.scheduleRecurringGlucoseReminder(this)
    }
}

