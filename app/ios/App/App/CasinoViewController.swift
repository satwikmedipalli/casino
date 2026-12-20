import Capacitor
import UIKit

/// The game's web view, kept still like an app: no bounce, no page scrolling past the edges.
class CasinoViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ShellPlugin())
        webView?.scrollView.bounces = false
        webView?.scrollView.showsVerticalScrollIndicator = false
        webView?.scrollView.showsHorizontalScrollIndicator = false
    }
}

/// The small things no ready-made plugin covers. Used only by src/native.ts.
class ShellPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ShellPlugin"
    let jsName = "Shell"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise)
    ]

    override func load() {
        NotificationCenter.default.addObserver(forName: .casinoShake, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("shake", data: [:])
        }
    }

    @objc func keepAwake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }
}

extension Notification.Name {
    static let casinoShake = Notification.Name("casinoShake")
}

/// Shakes reach the window whatever has the focus.
class CasinoWindow: UIWindow {
    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        if motion == .motionShake { NotificationCenter.default.post(name: .casinoShake, object: nil) }
        super.motionEnded(motion, with: event)
    }
}
