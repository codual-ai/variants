import SwiftUI
import UIKit
import VarianceScreens

// Variance's render host, launched with `-VarianceRequestURL <url> -VarianceSignalURL <url>`. It polls the first
// for the variant to show, shows it, and posts "rendered" to the second once that render has been drawn.
@main
struct VarianceHostApp: App {
    @StateObject private var requests = RequestPoller(source: launchURL("VarianceRequestURL"))
    private let signal = launchURL("VarianceSignalURL")

    var body: some Scene {
        WindowGroup {
            if let request = requests.current {
                HostScreen(request: request, signal: signal).id(request.renderId)
            } else {
                Color.clear
            }
        }
    }
}

private func launchURL(_ key: String) -> URL? {
    UserDefaults.standard.string(forKey: key).flatMap(URL.init(string:))
}

struct RenderRequest: Decodable, Equatable {
    let variant: String
    let renderId: String
}

/// Asks for the current request every 50 ms, with one ask in flight at a time.
@MainActor
final class RequestPoller: ObservableObject {
    @Published private(set) var current: RenderRequest?
    private let source: URL?
    private var polling = false

    init(source: URL?) {
        self.source = source
        Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.poll() }
        }
    }

    private func poll() {
        guard let source, !polling else { return }
        polling = true
        URLSession.shared.dataTask(with: source) { data, _, _ in
            let request = data.flatMap { try? JSONDecoder().decode(RenderRequest.self, from: $0) }
            Task { @MainActor in
                self.polling = false
                if let request, request != self.current { self.current = request }
            }
        }.resume()
    }
}

struct HostScreen: View {
    let request: RenderRequest
    let signal: URL?

    var body: some View {
        if let screen = VarianceScreens.screen(request.variant) {
            screen.onAppear { FrameWaiter.afterFrames(2) { report(["status": "rendered"]) } }
        } else {
            Color.clear.onAppear {
                report(["status": "error", "message": "The host has no variant named \(request.variant)."])
            }
        }
    }

    private func report(_ outcome: [String: String]) {
        guard let signal else { return }
        var post = URLRequest(url: signal)
        post.httpMethod = "POST"
        post.setValue("application/json", forHTTPHeaderField: "Content-Type")
        post.httpBody = try? JSONSerialization.data(withJSONObject: outcome.merging(["renderId": request.renderId]) { $1 })
        URLSession.shared.dataTask(with: post).resume()
    }
}

/// Calls back once the screen has had `frames` display frames, so it is on screen, not just laid out.
final class FrameWaiter: NSObject {
    private var link: CADisplayLink?
    private var left: Int
    private let done: () -> Void

    private init(frames: Int, done: @escaping () -> Void) {
        left = frames
        self.done = done
    }

    static func afterFrames(_ frames: Int, done: @escaping () -> Void) {
        let waiter = FrameWaiter(frames: frames, done: done)
        // The display link holds the waiter until the waiter invalidates it.
        waiter.link = CADisplayLink(target: waiter, selector: #selector(tick))
        waiter.link?.add(to: .main, forMode: .common)
    }

    @objc private func tick() {
        left -= 1
        guard left <= 0 else { return }
        link?.invalidate()
        link = nil
        done()
    }
}
