package com.diabuddy.ui

import android.content.Context
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import app.rive.runtime.kotlin.RiveAnimationView
import app.rive.runtime.kotlin.core.Alignment as RiveAlignment
import app.rive.runtime.kotlin.core.Fit
import app.rive.runtime.kotlin.core.Loop
import com.diabuddy.chat.EmotionFormatter
import com.diabuddy.runtime.DeviceProfileDetector

private object Route {
    const val Home = "home"
    const val Glucose = "glucose"
    const val Chat = "chat"
}

private const val COACH_RIVE_ASSET_PATH = "animations/coach_mascot.riv"
private const val COACH_STATE_MACHINE = "CoachMachine"
private const val INPUT_LISTENING = "isListening"
private const val INPUT_THINKING = "isThinking"
private const val INPUT_TALKING = "isTalking"

private enum class CoachVoiceState {
    Listening,
    Thinking,
    Talking,
}

@Composable
fun DiaBuddyApp() {
    val context = LocalContext.current
    val runtimeConfig = remember { DeviceProfileDetector(context).detect() }
    val navController = rememberNavController()
    val navBackStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = navBackStackEntry?.destination?.route

    DiaBuddyTheme {
        val bgBrush = Brush.verticalGradient(
            listOf(
                MaterialTheme.colorScheme.background,
                MaterialTheme.colorScheme.surface,
            ),
        )
        Surface(modifier = Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(bgBrush)
                    .padding(16.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Header(runtimeConfig.profile.name)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    NavChip("Journey", currentRoute == Route.Home, modifier = Modifier.weight(1f)) {
                        navController.navigate(Route.Home) {
                            popUpTo(navController.graph.findStartDestination().id)
                            launchSingleTop = true
                        }
                    }
                    NavChip("Glucose", currentRoute == Route.Glucose, modifier = Modifier.weight(1f)) {
                        navController.navigate(Route.Glucose) { launchSingleTop = true }
                    }
                    NavChip("Coach", currentRoute == Route.Chat, modifier = Modifier.weight(1f)) {
                        navController.navigate(Route.Chat) { launchSingleTop = true }
                    }
                }
                NavHost(navController = navController, startDestination = Route.Home) {
                    composable(Route.Home) { HomeScreen(runtimeConfig.profile.name) }
                    composable(Route.Glucose) { GlucoseEntryScreen() }
                    composable(Route.Chat) { ChatScreen(runtimeConfig.enableHeavyAnimation) }
                }
            }
        }
    }
}

@Composable
private fun Header(profile: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
        ),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                text = "DiaBuddy Daily Quest",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = "Stay in streak mode, stay safe during fasting windows.",
                style = MaterialTheme.typography.bodySmall,
            )
            Text("Performance profile: $profile", style = MaterialTheme.typography.labelLarge)
        }
    }
}

@Composable
private fun NavChip(title: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val bg = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant
    val fg = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
    Box(
        modifier = Modifier
            .then(modifier)
            .shadow(2.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(bg)
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), RoundedCornerShape(18.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text = title, color = fg, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun HomeScreen(profile: String) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Ramadan Safety Mode", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("Conservative guardrails active with fasting-aware reminders.")
                Text("Profile: $profile", style = MaterialTheme.typography.labelLarge)
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Today's Path", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                JourneyNode("1", "Suhoor check", true)
                JourneyNode("2", "Mid-day reading", true)
                JourneyNode("3", "Iftar safety chat", false)
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Streak Boost", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("Log one more glucose reading to complete today.")
            }
        }
    }
}

@Composable
private fun JourneyNode(step: String, title: String, completed: Boolean) {
    val color = if (completed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant
    val textColor = if (completed) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier
                .size(42.dp)
                .clip(CircleShape)
                .background(color),
            contentAlignment = Alignment.Center,
        ) {
            Text(step, color = textColor, fontWeight = FontWeight.Bold)
        }
        Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun GlucoseEntryScreen() {
    var glucoseValue by remember { mutableStateOf("95") }
    var note by remember { mutableStateOf("Before iftar") }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Quick Glucose Log", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = glucoseValue,
                    onValueChange = { glucoseValue = it },
                    label = { Text("mg/dL") },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Context") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = { /* wired to backend in next integration step */ },
                    modifier = Modifier.fillMaxWidth(),
                    contentPadding = PaddingValues(vertical = 12.dp),
                ) {
                    Text("Save Reading", fontWeight = FontWeight.Bold)
                }
            }
        }
        Text("Tip: keep daily logs to maintain your safety streak.", style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun ChatScreen(animationEnabled: Boolean) {
    var message by remember { mutableStateOf("Nheb conseil lel shour") }
    var risk by remember { mutableStateOf("GREEN") }
    var voiceState by remember { mutableStateOf(CoachVoiceState.Listening) }
    val directive = remember(message, risk) { EmotionFormatter.formatForSpeech(message, risk) }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("Coach Chat", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                AnimatedCoachAvatar(state = voiceState, animationEnabled = animationEnabled)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    StateChip("Listening", voiceState == CoachVoiceState.Listening, Modifier.weight(1f)) {
                        voiceState = CoachVoiceState.Listening
                    }
                    StateChip("Thinking", voiceState == CoachVoiceState.Thinking, Modifier.weight(1f)) {
                        voiceState = CoachVoiceState.Thinking
                    }
                    StateChip("Talking", voiceState == CoachVoiceState.Talking, Modifier.weight(1f)) {
                        voiceState = CoachVoiceState.Talking
                    }
                }
            }
        }

        Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp)) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = message,
                    onValueChange = { message = it },
                    label = { Text("Message") },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = risk,
                    onValueChange = { risk = it },
                    label = { Text("Risk Level (GREEN/AMBER/RED)") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Text("Emotion: ${directive.emotionTag}", style = MaterialTheme.typography.bodyMedium)
                Text("Speech style: ${directive.speechStyle}", style = MaterialTheme.typography.bodyMedium)
            }
        }
        Text("Voice formatting ready for ElevenLabs.", style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun StateChip(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant
    val textColor = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(color)
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = textColor, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun AnimatedCoachAvatar(state: CoachVoiceState, animationEnabled: Boolean) {
    val context = LocalContext.current
    var riveFailed by remember { mutableStateOf(false) }
    val riveBytes = remember(context) { loadCoachRiveBytes(context) }
    val useRive = animationEnabled && riveBytes != null && !riveFailed

    if (useRive) {
        RiveCoachAvatar(
            state = state,
            riveBytes = requireNotNull(riveBytes),
            onFailure = { riveFailed = true },
        )
        return
    }

    FallbackCoachAvatar(state = state, animationEnabled = animationEnabled)
}

@Composable
private fun RiveCoachAvatar(state: CoachVoiceState, riveBytes: ByteArray, onFailure: () -> Unit) {
    AndroidView(
        modifier = Modifier.size(170.dp),
        factory = { viewContext ->
            RiveAnimationView(viewContext, null).apply {
                val loaded = runCatching {
                    setRiveBytes(
                        riveBytes,
                        null,
                        null,
                        COACH_STATE_MACHINE,
                        true,
                        Fit.CONTAIN,
                        RiveAlignment.CENTER,
                        Loop.AUTO,
                    )
                }.isSuccess
                if (!loaded) {
                    onFailure()
                } else if (!syncRiveState(this, state)) {
                    onFailure()
                }
            }
        },
        update = { view ->
            if (!syncRiveState(view, state)) {
                onFailure()
            }
        },
    )
}

private fun syncRiveState(view: RiveAnimationView, state: CoachVoiceState): Boolean {
    return runCatching {
        view.setBooleanState(COACH_STATE_MACHINE, INPUT_LISTENING, state == CoachVoiceState.Listening)
        view.setBooleanState(COACH_STATE_MACHINE, INPUT_THINKING, state == CoachVoiceState.Thinking)
        view.setBooleanState(COACH_STATE_MACHINE, INPUT_TALKING, state == CoachVoiceState.Talking)
    }.isSuccess
}

private fun loadCoachRiveBytes(context: Context): ByteArray? {
    return runCatching {
        context.assets.open(COACH_RIVE_ASSET_PATH).use { input -> input.readBytes() }
    }.getOrNull()
}

@Composable
private fun FallbackCoachAvatar(state: CoachVoiceState, animationEnabled: Boolean) {
    val speakingPulse = if (animationEnabled) {
        rememberInfiniteTransition(label = "speaking-pulse").animateFloat(
            initialValue = 1f,
            targetValue = 1.18f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 900, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "pulse-scale",
        ).value
    } else {
        1f
    }
    val avatarScale by animateFloatAsState(
        targetValue = when (state) {
            CoachVoiceState.Listening -> 1.03f
            CoachVoiceState.Thinking -> 0.98f
            CoachVoiceState.Talking -> 1.0f
        },
        animationSpec = tween(350),
        label = "avatar-scale",
    )
    val dotTransition = rememberInfiniteTransition(label = "thinking-dots")
    val dotOffset by dotTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(900, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "dot-shift",
    )
    val mouthTransition = rememberInfiniteTransition(label = "mouth")
    val talkingMouthWidth by mouthTransition.animateFloat(
        initialValue = 24f,
        targetValue = 44f,
        animationSpec = infiniteRepeatable(
            animation = tween(300, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "mouth-width",
    )

    Box(
        modifier = Modifier
            .size(170.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (state == CoachVoiceState.Talking && animationEnabled) {
            Box(
                modifier = Modifier
                    .size((150 * speakingPulse).dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.18f)),
            )
        }
        Box(
            modifier = Modifier
                .size(130.dp)
                .graphicsLayer(scaleX = avatarScale, scaleY = avatarScale)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.primary)
                .border(4.dp, MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.22f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    Box(
                        modifier = Modifier
                            .size(12.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.onPrimary),
                    )
                    Box(
                        modifier = Modifier
                            .size(12.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.onPrimary),
                    )
                }
                if (state == CoachVoiceState.Thinking && animationEnabled) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        repeat(3) { index ->
                            val phase = ((dotOffset + (index * 0.22f)) % 1f)
                            val alpha = 0.35f + (phase * 0.65f)
                            Box(
                                modifier = Modifier
                                    .size(8.dp)
                                    .offset(y = ((1f - phase) * 2f).dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.onPrimary.copy(alpha = alpha)),
                            )
                        }
                    }
                } else {
                    val width = if (state == CoachVoiceState.Talking && animationEnabled) talkingMouthWidth.dp else 30.dp
                    Box(
                        modifier = Modifier
                            .height(10.dp)
                            .width(width)
                            .clip(RoundedCornerShape(8.dp))
                            .background(MaterialTheme.colorScheme.onPrimary),
                    )
                }
            }
        }
    }
}
