import UIKit

@main
final class App: UIResponder, UIApplicationDelegate {}

final class AppScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var page: TrainingController? { window?.rootViewController as? TrainingController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = TrainingController()
        window.makeKeyAndVisible()
        self.window = window
    }

    func sceneDidBecomeActive(_ scene: UIScene) { page?.setActive(true) }
    func sceneWillResignActive(_ scene: UIScene) { page?.setActive(false) }
    func sceneDidDisconnect(_ scene: UIScene) { page?.stop() }
}
