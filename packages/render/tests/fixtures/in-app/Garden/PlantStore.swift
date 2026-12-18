import Observation

/// What the screen needs of the app, which a stub can't stand in for.
@Observable
final class PlantStore {
    var plants = ["Fern", "Ivy", "Monstera"]

    func summary(for plant: String) -> String { "\(plant) needs water" }
}
