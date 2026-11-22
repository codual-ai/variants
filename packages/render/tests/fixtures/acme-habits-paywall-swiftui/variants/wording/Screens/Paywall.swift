import SwiftUI

struct Paywall: View {
    private let plans = [
        Plan(id: "yearly", title: "Yearly", price: "$39.99", note: "7 days free, then billed yearly"),
        Plan(id: "monthly", title: "Monthly", price: "$5.99", note: "Billed every month"),
    ]
    @State private var selected = "yearly"

    var body: some View {
        VStack(spacing: Tokens.spacing) {
            StreakBadge()
                .frame(height: 64)
            Text("Your streak deserves more")
                .font(.largeTitle.bold())
                .multilineTextAlignment(.center)
                .foregroundStyle(Tokens.text)
            Text("Unlock unlimited habits, reminders and insights with Acme Habits Plus.")
                .font(.body)
                .multilineTextAlignment(.center)
                .foregroundStyle(Tokens.mutedText)
            ForEach(plans) { plan in
                PlanCard(plan: plan, selected: plan.id == selected)
            }
            Spacer()
            Button("Try Plus free for 7 days") {}
                .font(.headline)
                .frame(maxWidth: .infinity)
                .padding()
                .background(Tokens.accent, in: Capsule())
                .foregroundStyle(.white)
        }
        .padding(24)
        .background(Tokens.background)
    }
}
