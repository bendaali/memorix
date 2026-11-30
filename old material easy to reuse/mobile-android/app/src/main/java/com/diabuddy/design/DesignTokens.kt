package com.diabuddy.design

data class ColorToken(val name: String, val hex: String)

object DiaBuddyTokens {
    val colors: List<ColorToken> = listOf(
        ColorToken("primary-900", "#2D2A8C"),
        ColorToken("primary-700", "#4A47B8"),
        ColorToken("lavender-100", "#D6D3F4"),
        ColorToken("lavender-200", "#B8B4E8"),
        ColorToken("accent-pink", "#FF5AAE"),
        ColorToken("sky-soft", "#9DD7FF"),
        ColorToken("neutral-0", "#FFFFFF"),
    )

    const val latinFontFamily: String = "Nunito"
    const val arabicFontFamily: String = "Noto Sans Arabic"
}

