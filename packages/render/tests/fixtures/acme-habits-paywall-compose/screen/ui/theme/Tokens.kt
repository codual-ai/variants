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
    val background = Color(0xFFFFF8F1)
    val surface = Color(0xFFFFFFFF)
    val text = Color(0xFF1D1A16)
    val muted = Color(0xFF6F665C)
    val accent = Color(0xFFE8602C)
    val onAccent = Color(0xFFFFFFFF)
    val border = Color(0xFFEADFD3)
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
