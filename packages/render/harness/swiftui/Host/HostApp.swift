import SwiftUI
import UIKit
import VariantsScreens

// Codual's render host, launched with `-VariantsRequestURL <url> -VariantsSignalURL <url>`. It asks the first
// for the variant to show, shows it, and posts "rendered" to the second once that render has been drawn.
@main
struct VariantsHostApp: App {
    @StateObject private var requests = RequestWaiter(source: launchURL("VariantsRequestURL"))
    private let signal = launchURL("VariantsSignalURL")

    init() {
        ScreenElements.enableAccessibility()
    }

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

/// Asks for the next request, saying which render it shows: Codual answers once there's a different one, or with
/// nothing after a while, and it asks again. One ask is in flight at a time.
@MainActor
final class RequestWaiter: ObservableObject {
    @Published private(set) var current: RenderRequest?

    init(source: URL?) {
        guard let source else { return }
        // Runs for the app's life, and ends if the waiter is ever gone.
        Task { [weak self] in
            while !Task.isCancelled, let shown = self?.shownRenderId {
                let answer = await nextAnswer(from: source, shown: shown)
                await self?.handle(answer)
            }
        }
    }

    /// The render the app shows now, or empty before the first.
    private var shownRenderId: String { current?.renderId ?? "" }

    private func handle(_ answer: Answer) async {
        switch answer {
        case .render(let request):
            if request != current { current = request }
        case .nothingNew:
            break
        case .failed:
            // So a server that isn't there yet isn't asked in a tight loop.
            try? await Task.sleep(for: retryDelay)
        }
    }
}

/// Codual's answer to one ask for the next render.
enum Answer {
    case render(RenderRequest)
    case nothingNew
    /// No answer, or one that can't be read.
    case failed
}

/// After a failed ask, before the next.
private let retryDelay = Duration.milliseconds(500)
/// Longer than Codual holds an ask, so an ask is never given up while it waits for a render.
private let askTimeout: TimeInterval = 60

/// Asks `source` for the render to show after `shown` (empty for none), and waits for the answer.
private func nextAnswer(from source: URL, shown: String) async -> Answer {
    guard var parts = URLComponents(url: source, resolvingAgainstBaseURL: false) else { return .failed }
    parts.queryItems = [URLQueryItem(name: "after", value: shown)]
    guard let url = parts.url else { return .failed }
    var request = URLRequest(url: url)
    request.timeoutInterval = askTimeout
    guard let (data, response) = try? await URLSession.shared.data(for: request) else { return .failed }
    switch (response as? HTTPURLResponse)?.statusCode {
    case 200:
        guard let render = try? JSONDecoder().decode(RenderRequest.self, from: data) else { return .failed }
        return .render(render)
    case 204:
        return .nothingNew
    default:
        return .failed
    }
}

struct HostScreen: View {
    let request: RenderRequest
    let signal: URL?

    var body: some View {
        if let screen = VariantsScreens.screen(request.variant) {
            screen.onAppear {
                FrameWaiter.afterFrames(2) {
                    ScreenElements.whenSettled { report(["status": "rendered", "elements": $0]) }
                }
            }
        } else {
            Color.clear.onAppear {
                report(["status": "error", "message": "The host has no variant named \(request.variant)."])
            }
        }
    }

    private func report(_ outcome: [String: Any]) {
        guard let signal else { return }
        var post = URLRequest(url: signal)
        post.httpMethod = "POST"
        post.setValue("application/json", forHTTPHeaderField: "Content-Type")
        post.httpBody = try? JSONSerialization.data(withJSONObject: outcome.merging(["renderId": request.renderId]) { $1 })
        URLSession.shared.dataTask(with: post).resume()
    }
}

/// The accessibility elements on screen, as the host reports them: frames in screenshot pixels, at most `limit`.
enum ScreenElements {
    private static let limit = 200
    /// As long as a label or identifier may be, so a long paragraph is cut short rather than dropped.
    private static let textLimit = 200
    private static let settleInterval = 0.25
    private static let settleTries = 40

    /// The elements once two looks a quarter second apart agree, so an entrance animation has finished; at most
    /// about 10 s, like the screenshot's own wait.
    static func whenSettled(
        after previous: [[String: Any]]? = nil,
        triesLeft: Int = settleTries,
        done: @escaping ([[String: Any]]) -> Void
    ) {
        let current = onScreen()
        let isSettled = previous.map { ($0 as NSArray).isEqual(to: current) } ?? false
        if isSettled || triesLeft == 0 {
            done(current)
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + settleInterval) {
            whenSettled(after: current, triesLeft: triesLeft - 1, done: done)
        }
    }

    /// SwiftUI builds its accessibility elements only while accessibility automation is on, as under UI tests.
    static func enableAccessibility() {
        guard let library = dlopen("/usr/lib/libAccessibility.dylib", RTLD_NOW),
              let setEnabled = dlsym(library, "_AXSSetAutomationEnabled") else { return }
        typealias SetEnabled = @convention(c) (Int32) -> Void
        unsafeBitCast(setEnabled, to: SetEnabled.self)(1)
    }

    static func onScreen() -> [[String: Any]] {
        let windows = UIApplication.shared.connectedScenes.flatMap { ($0 as? UIWindowScene)?.windows ?? [] }
        guard let window = windows.first(where: \.isKeyWindow) ?? windows.first else { return [] }
        var found: [[String: Any]] = []
        visit(window, screen: window.screen, into: &found)
        return found
    }

    private static func visit(_ node: NSObject, screen: UIScreen, into found: inout [[String: Any]]) {
        guard found.count < limit, isShown(node) else { return }
        if node.isAccessibilityElement, node.accessibilityFrame.intersects(screen.bounds) {
            found.append(describe(node, scale: screen.scale))
            return
        }
        for child in children(of: node) { visit(child, screen: screen, into: &found) }
    }

    private static func isShown(_ node: NSObject) -> Bool {
        if node.accessibilityElementsHidden { return false }
        guard let view = node as? UIView else { return true }
        return !view.isHidden && view.alpha > 0.01
    }

    // SwiftUI builds its accessibility elements when asked for them, so they're read through the container calls.
    private static func children(of node: NSObject) -> [NSObject] {
        let count = node.accessibilityElementCount()
        if count > 0, count != NSNotFound {
            return (0..<count).compactMap { node.accessibilityElement(at: $0) as? NSObject }
        }
        return (node as? UIView)?.subviews ?? []
    }

    private static func describe(_ node: NSObject, scale: CGFloat) -> [String: Any] {
        let frame = node.accessibilityFrame
        var element: [String: Any] = [
            "frame": [
                "x": frame.minX * scale, "y": frame.minY * scale,
                "width": frame.width * scale, "height": frame.height * scale,
            ],
            "role": role(of: node.accessibilityTraits),
        ]
        if let label = node.accessibilityLabel, !label.isEmpty { element["label"] = String(label.prefix(textLimit)) }
        let identifier = (node as? UIAccessibilityIdentification)?.accessibilityIdentifier
        if let identifier, !identifier.isEmpty { element["identifier"] = String(identifier.prefix(textLimit)) }
        return element
    }

    private static func role(of traits: UIAccessibilityTraits) -> String {
        if traits.contains(.button) { return "button" }
        if traits.contains(.header) { return "header" }
        if traits.contains(.image) { return "image" }
        if traits.contains(.staticText) { return "text" }
        return "other"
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
