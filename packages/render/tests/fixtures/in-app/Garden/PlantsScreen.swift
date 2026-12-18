import SwiftUI

extension Color {
    static let leaf = Color(red: 0.2, green: 0.5, blue: 0.3)
}

struct PlantsScreen: View {
    let store: PlantStore

    var body: some View {
        VStack(spacing: 16) {
            ForEach(store.plants, id: \.self) { plant in
                Text(store.summary(for: plant)).foregroundStyle(Color.leaf)
            }
        }
    }
}

#Preview {
    PlantsScreen(store: PlantStore())
}
