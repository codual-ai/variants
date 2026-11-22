package com.acmehabits.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.acmehabits.ui.theme.AcmeColors
import com.acmehabits.ui.theme.AcmeRadius
import com.acmehabits.ui.theme.AcmeSpacing
import com.acmehabits.ui.theme.AcmeType

data class Plan(val id: String, val name: String, val price: String, val note: String)

@Composable
fun PlanCard(plan: Plan, selected: Boolean, onSelect: () -> Unit, modifier: Modifier = Modifier) {
    val shape = RoundedCornerShape(AcmeRadius.md)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(AcmeColors.surface, shape)
            .border(if (selected) 2.dp else 1.dp, if (selected) AcmeColors.accent else AcmeColors.border, shape)
            .clickable(onClick = onSelect)
            .padding(AcmeSpacing.md),
        verticalArrangement = Arrangement.spacedBy(AcmeSpacing.xs),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(plan.name, style = AcmeType.label, color = AcmeColors.text)
            Text(plan.price, style = AcmeType.label, color = AcmeColors.accent)
        }
        Text(plan.note, style = AcmeType.body, color = AcmeColors.muted)
    }
}
