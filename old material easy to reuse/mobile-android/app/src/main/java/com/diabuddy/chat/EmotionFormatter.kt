package com.diabuddy.chat

data class ElevenLabsSpeechDirective(
    val emotionTag: String,
    val speechStyle: String,
    val text: String,
)

object EmotionFormatter {
    fun formatForSpeech(rawMessage: String, riskLevel: String): ElevenLabsSpeechDirective {
        return when (riskLevel) {
            "RED" -> ElevenLabsSpeechDirective(
                emotionTag = "urgent_calm",
                speechStyle = "slow_clear_reassuring",
                text = rawMessage,
            )
            "AMBER" -> ElevenLabsSpeechDirective(
                emotionTag = "supportive",
                speechStyle = "warm_guidance",
                text = rawMessage,
            )
            else -> ElevenLabsSpeechDirective(
                emotionTag = "encouraging",
                speechStyle = "friendly_positive",
                text = rawMessage,
            )
        }
    }
}

