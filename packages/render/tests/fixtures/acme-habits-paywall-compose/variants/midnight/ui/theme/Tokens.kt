package com.acmehabits.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object AcmeColors {
    val background = Color(0xFF101826)
    val surface = Color(0xFF1B2638)
    val text = Color(0xFFF4F1EA)
    val muted = Color(0xFF9AA6B8)
    val accent = Color(0xFF5EC8A8)
    val onAccent = Color(0xFF0B1320)
    val border = Color(0xFF2C3A50)
}

object AcmeSpacing {
    val xs = 4.dp
    val sm = 8.dp
    val md = 16.dp
    val lg = 24.dp
}

object AcmeRadius {
    val md = 12.dp
    val lg = 20.dp
}

object AcmeType {
    val title = TextStyle(fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, lineHeight = 36.sp)
    val body = TextStyle(fontSize = 16.sp, lineHeight = 22.sp)
    val label = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
}

@Composable
fun AcmeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(primary = AcmeColors.accent, background = AcmeColors.background),
        content = content,
    )
}
