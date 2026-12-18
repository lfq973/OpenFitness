import UIKit
import WebKit
import PhotosUI
import UniformTypeIdentifiers

/// A single, trusted, local document. The host never navigates to external URLs.
/// Script dialogs are intercepted for synchronous return values matching Android.
final class TrainingController: UIViewController, WKUIDelegate, WKNavigationDelegate {
    private var web: WKWebView!
    private let loading = UIButton(type: .system)
    private let store = LocalStore()
    private let pulse = Pulse()
    private var keepAwake = false
    private var resumed = false
    private var fileOperation: FileOperation?
    private var photoToken: String?

    private static let bridge = #"""
    (() => {
      const call = (name, ...args) => window.prompt("OpenFitness:" + name, JSON.stringify(args));
      const api = Object.freeze({
        read: () => call("read") ?? "!unavailable",
        persist: text => call("persist", text) === "1",
        timer: () => call("timer"),
        command: (name, seconds, label, key) => { call("command", name, seconds, label, key); },
        awake: active => { call("awake", !!active); },
        muted: () => call("muted") === "1",
        haptic: () => { call("haptic"); },
        pick: token => { call("pick", token); },
        discard: file => { call("discard", file); },
        importPlan: () => { call("importPlan"); },
        exportPlan: (text, filename) => { call("exportPlan", text, filename); }
      });
      Object.defineProperty(window, "HomeDevice", { value: api });
    })();
    """#

    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.setURLSchemeHandler(LocalContent(), forURLScheme: LocalContent.scheme)
        config.userContentController.addUserScript(WKUserScript(source: Self.bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        web.isOpaque = false
        view.backgroundColor = UIColor(red: 16/255, green: 17/255, blue: 20/255, alpha: 1)
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.scrollView.keyboardDismissMode = .interactive
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: guide.topAnchor),
            web.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
        ])
        loading.translatesAutoresizingMaskIntoConstraints = false
        loading.titleLabel?.font = .italicSystemFont(ofSize: 24)
        loading.setTitleColor(UIColor(red: 1, green: 113/255, blue: 61/255, alpha: 1), for: .normal)
        loading.addTarget(self, action: #selector(loadPage), for: .touchUpInside)
        view.addSubview(loading)
        NSLayoutConstraint.activate([
            loading.centerXAnchor.constraint(equalTo: guide.centerXAnchor),
            loading.centerYAnchor.constraint(equalTo: guide.centerYAnchor)
        ])
        loadPage()
    }

    @objc private func loadPage() {
        loading.setTitle(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String, for: .normal)
        loading.isHidden = false
        loading.isUserInteractionEnabled = false
        web.load(URLRequest(url: LocalContent.index, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loading.isHidden = true
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loading.setTitle("未能加载，请点此重试", for: .normal)
        loading.isHidden = false
        loading.isUserInteractionEnabled = true
    }

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = action.targetFrame?.isMainFrame == true && action.request.url == LocalContent.index
        decisionHandler(local ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        keepAwake = false
        UIApplication.shared.isIdleTimerDisabled = false
        loadPage()
    }

    func setActive(_ active: Bool) {
        UIApplication.shared.isIdleTimerDisabled = active && keepAwake
        web?.callAsyncJavaScript("window.setVisible?.(active,resumed)", arguments: [
            "active": active, "resumed": active && resumed
        ], in: nil, in: .page) { _ in }
        if !active { resumed = true }
    }

    func stop() {
        pulse.command("stop")
        UIApplication.shared.isIdleTimerDisabled = false
    }

    func webView(_ view: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler reply: @escaping (String?) -> Void) {
        guard frame.isMainFrame, LocalContent.allowed(frame.request.url),
              prompt.hasPrefix("OpenFitness:"), let params = defaultText?.data(using: .utf8),
              let args = try? JSONSerialization.jsonObject(with: params) as? [Any] else {
            reply(nil)
            return
        }
        func string(_ index: Int) -> String {
            args.indices.contains(index) ? args[index] as? String ?? "" : ""
        }
        switch prompt {
        case "OpenFitness:read": reply(store.read())
        case "OpenFitness:persist": reply(store.save(string(0)) ? "1" : "0")
        case "OpenFitness:muted": reply(pulse.muted ? "1" : "0")
        case "OpenFitness:timer": reply(pulse.snapshot())
        case "OpenFitness:command":
            let seconds = args.count > 1 ? args[1] as? Int ?? 0 : 0
            pulse.command(string(0), seconds: seconds, label: string(2), key: string(3))
            reply("")
        case "OpenFitness:awake":
            keepAwake = args.first as? Bool == true
            UIApplication.shared.isIdleTimerDisabled = keepAwake && UIApplication.shared.applicationState == .active
            reply("")
        case "OpenFitness:haptic":
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            reply("")
        case "OpenFitness:pick":
            reply("")
            showPhotoPicker(token: string(0))
        case "OpenFitness:discard":
            if let file = store.photo(string(0)) { try? FileManager.default.removeItem(at: file) }
            reply("")
        case "OpenFitness:importPlan":
            reply("")
            openPlan()
        case "OpenFitness:exportPlan":
            reply("")
            exportPlan(string(0), filename: string(1))
        default:
            reply(nil)
        }
    }

    // Callback names are constants. WebKit binds each argument separately, so
    // arbitrary imported strings are never interpolated into executable code.
    private func callback(_ function: String, _ args: [String]) {
        web.callAsyncJavaScript("return window[fn]?.(...args)", arguments: [
            "fn": function, "args": args
        ], in: nil, in: .page) { _ in }
    }
}

extension TrainingController: UIDocumentPickerDelegate {
    private enum FileOperation {
        case read
        case write(URL)
    }

    private func openPlan() {
        guard fileOperation == nil, presentedViewController == nil else {
            callback("onPlanFile", ["", "cancel"])
            return
        }
        fileOperation = .read
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json], asCopy: false)
        picker.allowsMultipleSelection = false
        picker.delegate = self
        present(picker, animated: true)
    }

    private func exportPlan(_ text: String, filename: String) {
        guard fileOperation == nil, presentedViewController == nil else {
            callback("onPlanExport", ["cancel"])
            return
        }
        let bytes = Data(text.utf8)
        guard bytes.count <= LocalStore.importLimit,
              (try? JSONSerialization.jsonObject(with: bytes)) is [String: Any] else {
            callback("onPlanExport", ["导出内容须为 512 KiB 以内的 JSON 计划。"])
            return
        }
        let base = (filename as NSString).deletingPathExtension
        let name = String(base.filter { $0.isLetter || $0.isNumber || "-_ ".contains($0) }.prefix(48))
        let folder = URL.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        let url = folder.appendingPathComponent((name.isEmpty ? "OpenFitness" : name) + ".json")
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try bytes.write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
            fileOperation = .write(folder)
            let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
            picker.delegate = self
            present(picker, animated: true)
        } catch {
            try? FileManager.default.removeItem(at: folder)
            callback("onPlanExport", ["导出失败，请检查本机空间。"])
        }
    }

    func documentPickerWasCancelled(_ picker: UIDocumentPickerViewController) {
        documentPicker(picker, didPickDocumentsAt: [])
    }

    func documentPicker(_ picker: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let operation = fileOperation else { return }
        fileOperation = nil
        switch operation {
        case .write(let directory):
            try? FileManager.default.removeItem(at: directory)
            callback("onPlanExport", [urls.isEmpty ? "cancel" : ""])
        case .read:
            guard let url = urls.first, url.isFileURL else {
                callback("onPlanFile", ["", "cancel"])
                return
            }
            Task { [weak self] in
                let text = await Self.readPlan(url)
                self?.callback("onPlanFile", [text ?? "", text == nil ? "请使用不超过 512 KiB 的 UTF-8 JSON 计划文件。" : ""])
            }
        }
    }

    private nonisolated static func readPlan(_ url: URL) async -> String? {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        var result: String?
        var error: NSError?
        NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &error) { item in
            guard (try? item.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true,
                  let file = try? FileHandle(forReadingFrom: item) else { return }
            defer { try? file.close() }
            guard let data = try? file.read(upToCount: LocalStore.importLimit + 1),
                  data.count <= LocalStore.importLimit, !data.isEmpty else { return }
            result = String(data: data, encoding: .utf8)
        }
        return result
    }
}

extension TrainingController: PHPickerViewControllerDelegate {
    private func showPhotoPicker(token: String) {
        guard token.range(of: #"^\d{4}-\d\d-\d\d_(front|side|back)$"#, options: .regularExpression) != nil,
              presentedViewController == nil else { return }
        photoToken = token
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = 1
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        present(picker, animated: true)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let token = photoToken else { return }
        photoToken = nil
        guard let provider = results.first?.itemProvider else {
            callback("onPhoto", [token, "", ""])
            return
        }
        let storage = store
        provider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { [weak self] url, _ in
            let name = url.flatMap { Self.thumbnail($0) }.flatMap { try? storage.storePhoto($0) }
            Task { @MainActor in
                self?.callback("onPhoto", [token, name ?? "", name == nil ? "未能保存照片，请重试。" : ""])
            }
        }
    }

    private nonisolated static func thumbnail(_ sourceURL: URL) -> Data? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: 1800,
            kCGImageSourceCreateThumbnailWithTransform: true
        ]
        guard let source = CGImageSourceCreateWithURL(sourceURL as CFURL, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        // Re-encode only pixels, never retain EXIF, location or original path.
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.88)
    }
}
