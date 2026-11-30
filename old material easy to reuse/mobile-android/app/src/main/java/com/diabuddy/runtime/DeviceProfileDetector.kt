package com.diabuddy.runtime

import android.app.ActivityManager
import android.content.Context

enum class DeviceProfile {
    LOW,
    MID,
    HIGH,
}

data class RuntimeAccessibilityConfig(
    val profile: DeviceProfile,
    val enableHeavyAnimation: Boolean,
    val enableBlurEffects: Boolean,
    val imageCompressionRatio: Float,
)

class DeviceProfileDetector(private val context: Context) {
    fun detect(): RuntimeAccessibilityConfig {
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val isLowRam = activityManager.isLowRamDevice
        val memoryInfo = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(memoryInfo)
        val totalRamGb = memoryInfo.totalMem / (1024.0 * 1024.0 * 1024.0)

        val profile = when {
            isLowRam || totalRamGb < 3.0 -> DeviceProfile.LOW
            totalRamGb < 6.0 -> DeviceProfile.MID
            else -> DeviceProfile.HIGH
        }

        return when (profile) {
            DeviceProfile.LOW -> RuntimeAccessibilityConfig(
                profile = profile,
                enableHeavyAnimation = false,
                enableBlurEffects = false,
                imageCompressionRatio = 0.65f,
            )
            DeviceProfile.MID -> RuntimeAccessibilityConfig(
                profile = profile,
                enableHeavyAnimation = true,
                enableBlurEffects = false,
                imageCompressionRatio = 0.8f,
            )
            DeviceProfile.HIGH -> RuntimeAccessibilityConfig(
                profile = profile,
                enableHeavyAnimation = true,
                enableBlurEffects = true,
                imageCompressionRatio = 1.0f,
            )
        }
    }
}

