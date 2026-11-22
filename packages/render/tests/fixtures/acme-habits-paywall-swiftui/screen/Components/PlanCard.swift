import SwiftUI

struct Plan: Identifiable {
    let id: String
    let title: String
    let price: String
    let note: String
}

struct PlanCard: View {
    let plan: Plan
    let selected: Bool

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                Text(plan.title).font(.headline).foregroundStyle(Tokens.text)
                Text(plan.note).font(.subheadline).foregroundStyle(Tokens.mutedText)
            }
            Spacer()
            Text(plan.price).font(.title3.bold()).foregroundStyle(Tokens.text)
        }
        .padding(Tokens.spacing)
        .background(Tokens.card, in: RoundedRectangle(cornerRadius: Tokens.radius))
        .overlay(
            RoundedRectangle(cornerRadius: Tokens.radius)
                .stroke(selected ? Tokens.accent : Color.clear, lineWidth: 2)
        )
    }
}
