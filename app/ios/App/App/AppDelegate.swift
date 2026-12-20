import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // A shake rolls the dice; it must never bring up "Undo Typing".
        application.applicationSupportsShakeToEdit = false
        return true
    }
}
