import Foundation
import WebKit

/// No app groups, iCloud containers or external file reads. This directory is
/// private to this installation and deliberately excluded from device backups.
struct LocalStore {
    let directory: URL
    private var state: URL { directory.appendingPathComponent("training.json") }
    static let importLimit = 512 * 1024

    init() {
        directory = URL.applicationSupportDirectory.appending(component: "OpenFitness", directoryHint: .isDirectory)
    }

    func prepare() throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
            attributes: [.protectionKey: FileProtectionType.completeUnlessOpen])
        var location = directory
        var settings = URLResourceValues()
        settings.isExcludedFromBackup = true
        try location.setResourceValues(settings)
    }

    func read() -> String {
        do {
            return try String(contentsOf: state, encoding: .utf8)
        } catch CocoaError.fileReadNoSuchFile {
            return ""
        } catch {
            // Fail closed. The shared client will show a recovery message and disable writes.
            return "!unreadable"
        }
    }

    func save(_ text: String) -> Bool {
        guard let data = text.data(using: .utf8),
              let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              root["version"] as? Int == 1,
              root["days"] is [String: Any], root["settings"] is [String: Any] else { return false }
        do {
            try prepare()
            try data.write(to: state, options: [.atomic, .completeFileProtectionUnlessOpen])
            return true
        } catch { return false }
    }

    func photo(_ name: String) -> URL? {
        guard name.hasSuffix(".jpg"), UUID(uuidString: String(name.dropLast(4))) != nil else { return nil }
        return directory.appendingPathComponent(name)
    }

    func storePhoto(_ jpg: Data) throws -> String {
        try prepare()
        let name = UUID().uuidString.lowercased() + ".jpg"
        try jpg.write(to: directory.appendingPathComponent(name), options: [.atomic, .completeFileProtectionUnlessOpen])
        return name
    }
}

/// Serve bundled resources and the selected local photos on a single origin.
/// All responses are delivered synchronously on WebKit's handler queue, so
/// there is no deferred callback to a scheme task after its cancellation.
final class LocalContent: NSObject, WKURLSchemeHandler {
    static let scheme = "openfitness"
    static let index = URL(string: "openfitness://local/index.html")!
    private let folder = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true)
    private let store = LocalStore()
    private let mimeTypes = [
        "js": "application/javascript", "css": "text/css", "html": "text/html",
        "json": "application/json", "txt": "text/plain", "md": "text/plain",
        "glb": "model/gltf-binary", "png": "image/png", "jpg": "image/jpeg",
        "svg": "image/svg+xml", "webp": "image/webp", "woff2": "font/woff2",
        "bin": "application/octet-stream", "wasm": "application/wasm"
    ]

    static func allowed(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.scheme == scheme && url.host == "local" && url.user == nil &&
            url.password == nil && url.port == nil
    }

    private func target(_ url: URL) -> URL? {
        let path = url.path(percentEncoded: false)
        let components = path.split(separator: "/")
        guard !components.isEmpty, !path.contains("\\"), !path.contains("\0"),
              !components.contains(where: { $0.hasPrefix(".") }) else { return nil }
        if components.first == "private" {
            guard components.count == 2 else { return nil }
            return store.photo(String(components[1]))
        }
        let file = folder.appendingPathComponent(components.joined(separator: "/")).resolvingSymlinksInPath()
        guard file.path.hasPrefix(folder.resolvingSymlinksInPath().path + "/") else { return nil }
        return file
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, Self.allowed(url), task.request.httpMethod == "GET",
              let file = target(url), let mime = mimeTypes[file.pathExtension.lowercased()],
              let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let text = mime.hasPrefix("text/") || ["js", "json", "svg"].contains(file.pathExtension)
        // A plain URLResponse gives fetch() status 0, which breaks response.ok.
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
            headerFields: [
                "Content-Type": mime + (text ? "; charset=utf-8" : ""),
                "Content-Length": String(data.count),
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff"
            ]) else {
            task.didFailWithError(URLError(.badServerResponse))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
