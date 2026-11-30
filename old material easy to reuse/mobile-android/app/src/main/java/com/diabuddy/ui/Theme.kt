package com.diabuddy.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DiaBuddyLightColors = lightColorScheme(
    primary = Color(0xFF2D2A8C),
    secondary = Color(0xFF4A47B8),
    tertiary = Color(0xFFFF5AAE),
    background = Color(0xFFD6D3F4),
    surface = Color(0xFFFFFFFF),
    onPrimary = Color(0xFFFFFFFF),
    onSecondary = Color(0xFFFFFFFF),
    onBackground = Color(0xFF181737),
    onSurface = Color(0xFF181737),
)

private val DiaBuddyDarkColors = darkColorScheme(
    primary = Color(0xFFB8B4E8),
    secondary = Color(0xFF9DD7FF),
    tertiary = Color(0xFFFF5AAE),
    background = Color(0xFF1A194B),
    surface = Color(0xFF22205E),
    onPrimary = Color(0xFF181737),
    onSecondary = Color(0xFF181737),
    onBackground = Color(0xFFEDEBFF),
    onSurface = Color(0xFFEDEBFF),
)

@Composable
fun DiaBuddyTheme(
    darkTheme: Boolean = false,
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DiaBuddyDarkColors else DiaBuddyLightColors,
        content = content,
    )
}

