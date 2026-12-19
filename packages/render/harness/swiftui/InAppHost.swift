import Combine
import SwiftUI
import UIKit

// Codual's host inside the user's own app, loaded as the app launches. It shows each design in a window over the app,
// from a small library built against the app's own code.

/// The library's initializer, which runs before the app has a screen.
@_cdecl("variants_start")
public func start() {
    Task { @MainActor in InAppHost.shared.start() }
}

@MainActor
private final class InAppHost {
    static let shared = InAppHost()

    private let requests = RequestWaiter(source: launchURL("VariantsRequestURL"))
    private var window: UIWindow?
    private var changes: Set<AnyCancellable> = []

    func start() {
        ScreenElements.enableAccessibility()
        let activations = NotificationCenter.default.publisher(for: UIScene.didActivateNotification)
        // Codual sends the first design only after this, so a crash before it is the app's own.
        activations.first()
            .sink { _ in
                guard let launch = launchArgument("VariantsLaunchID") else { return }
                RenderOutcome.rendered(elements: []).report(as: launch)
            }
            .store(in: &changes)
        // A request may come before the app has a scene to show it in, and the other way round.
        requests.$current
            .combineLatest(activations)
            .compactMap { request, activation in
                guard let request, let scene = activation.object as? UIWindowScene else { return nil }
                return (request, scene)
            }
            .removeDuplicates { $0.0 == $1.0 }
            .sink { [weak self] request, scene in self?.show(request, in: scene) }
            .store(in: &changes)
    }

    private func show(_ request: RenderRequest, in scene: UIWindowScene) {
        guard let makeScreen = screenMaker(in: request.library) else {
            let reason = dlerror().map { String(cString: $0) } ?? "no reason given"
            RenderOutcome.failed("The app couldn't load the design: \(reason)").report(as: request.renderId)
            return
        }
        let window = window ?? UIWindow(windowScene: scene)
        self.window = window
        window.windowLevel = .alert + 1
        window.rootViewController = Unmanaged<UIViewController>.fromOpaque(makeScreen()).takeRetainedValue()
        window.makeKeyAndVisible()
        RenderOutcome.reportWhenDrawn(request)
    }
}

/// The function in a design's library that makes its screen; design-library.ts writes it into every design.
private func screenMaker(in library: String) -> (@convention(c) () -> UnsafeMutableRawPointer)? {
    guard let handle = dlopen(library, RTLD_NOW | RTLD_LOCAL), let symbol = dlsym(handle, "variants_make_screen") else {
        return nil
    }
    return unsafeBitCast(symbol, to: (@convention(c) () -> UnsafeMutableRawPointer).self)
}
