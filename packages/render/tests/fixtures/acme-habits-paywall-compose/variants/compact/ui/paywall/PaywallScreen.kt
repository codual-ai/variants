package com.acmehabits.ui.paywall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import com.acmehabits.R
import com.acmehabits.billing.Subscription
import com.acmehabits.ui.components.Plan
import com.acmehabits.ui.components.PlanCard
import com.acmehabits.ui.theme.AcmeColors
import com.acmehabits.ui.theme.AcmeRadius
import com.acmehabits.ui.theme.AcmeSpacing
import com.acmehabits.ui.theme.AcmeTheme
import com.acmehabits.ui.theme.AcmeType

private val PLANS = listOf(
    Plan("yearly", "Yearly", "$59.99", "Just $5 a month, billed once a year"),
    Plan("monthly", "Monthly", "$7.99", "Cancel any time"),
)

private val FEATURES = listOf("Unlimited habits", "Streaks and weekly insights", "Gentle daily reminders")

@Composable
fun PaywallScreen(subscription: Subscription? = null, onClose: () -> Unit = {}) {
    var selected by remember { mutableStateOf("yearly") }
    AcmeTheme {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(AcmeColors.background)
                .padding(AcmeSpacing.md),
            verticalArrangement = Arrangement.spacedBy(AcmeSpacing.md),
        ) {
            Box(Modifier.fillMaxWidth()) {
                TextButton(onClick = onClose, modifier = Modifier.align(Alignment.CenterEnd)) {
                    Text("Close", style = AcmeType.label, color = AcmeColors.text)
                }
            }
            Text("Build better days with Acme Habits Pro", style = AcmeType.title, color = AcmeColors.text)
            Column(verticalArrangement = Arrangement.spacedBy(AcmeSpacing.sm)) {
                FEATURES.forEach { Text("• $it", style = AcmeType.body, color = AcmeColors.text) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(AcmeSpacing.sm)) {
                PLANS.forEach { plan ->
                    PlanCard(plan, selected = plan.id == selected, onSelect = { selected = plan.id }, modifier = Modifier.weight(1f))
                }
            }
            Button(
                onClick = {},
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AcmeRadius.lg),
                colors = ButtonDefaults.buttonColors(containerColor = AcmeColors.accent),
            ) {
                Text("Start your free week", style = AcmeType.label, color = AcmeColors.onAccent)
            }
            Text(
                stringResource(R.string.restore_purchases),
                style = AcmeType.body,
                color = AcmeColors.muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Preview
@Composable
private fun PaywallScreenPreview() {
    PaywallScreen()
}
