import { useNavigation } from "@react-navigation/native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type Plan, PlanCard } from "@/components/PlanCard";
import { colors, radius, spacing, type } from "@/theme/tokens";
import { useSubscription } from "../state/subscription";

const PLANS: Plan[] = [
  { id: "yearly", name: "Yearly", price: "$59.99", note: "Just $5 a month, billed once a year" },
  { id: "monthly", name: "Monthly", price: "$7.99", note: "Cancel any time" },
];

const FEATURES = [
  "Unlimited habits",
  "Streaks and weekly insights",
  "Gentle daily reminders",
  "Shared goals with a friend",
];

export default function Paywall() {
  const navigation = useNavigation();
  const subscription = useSubscription();
  const [selected, setSelected] = useState("yearly");
  return (
    <SafeAreaView style={styles.screen}>
      <Pressable accessibilityLabel="Close" onPress={() => navigation.goBack()} style={styles.close}>
        <Text style={[type.label, { color: colors.text }]}>Close</Text>
      </Pressable>
      <Text style={styles.title}>Habits that stick</Text>
      <View style={styles.features}>
        {FEATURES.map((feature) => (
          <Text key={feature} style={[type.body, { color: colors.text }]}>
            • {feature}
          </Text>
        ))}
      </View>
      <View style={styles.plans}>
        {PLANS.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            selected={plan.id === selected}
            onSelect={() => setSelected(plan.id)}
          />
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => subscription.buy(selected)} style={styles.button}>
        <Text style={[type.label, { color: colors.onAccent }]}>Try Pro free for 7 days</Text>
      </Pressable>
      <Text style={styles.restore}>Restore purchases</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1, gap: spacing.lg, padding: spacing.lg },
  close: { alignSelf: "flex-end" },
  title: { ...type.title, color: colors.text },
  features: { gap: spacing.sm },
  plans: { gap: spacing.md },
  button: {
    alignItems: "center",
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  restore: { ...type.body, color: colors.muted, textAlign: "center" },
});
