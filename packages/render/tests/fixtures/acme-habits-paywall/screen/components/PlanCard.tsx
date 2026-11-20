import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing, type } from "../theme/tokens";

export interface Plan {
  id: string;
  name: string;
  price: string;
  note: string;
}

export function PlanCard({
  plan,
  selected,
  onSelect,
}: {
  plan: Plan;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onSelect}
      style={[styles.card, selected && styles.selected]}
    >
      <View style={styles.row}>
        <Text style={[type.label, { color: colors.text }]}>{plan.name}</Text>
        <Text style={[type.label, { color: colors.accent }]}>{plan.price}</Text>
      </View>
      <Text style={[type.body, { color: colors.muted }]}>{plan.note}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.md,
  },
  selected: { borderColor: colors.accent, borderWidth: 2 },
  row: { flexDirection: "row", justifyContent: "space-between" },
});
