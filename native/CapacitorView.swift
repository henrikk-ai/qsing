// Ersätter Capacitors CapacitorView.swift (kopieras in av script/setup-native.mjs).
// Pluginet Qsing håller skärmen tänd när en låt är öppen och läser en mapp som användaren har valt i Filer.

import SwiftUI
import UIKit
import UniformTypeIdentifiers
import AuthenticationServices
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        QsingBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class QsingBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(QsingPlugin())
    }
}

@objc(QsingPlugin)
public class QsingPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "QsingPlugin"
    public let jsName = "Qsing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSpotify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readFolderFile", returnType: CAPPluginReturnPromise)
    ]

    private let bookmarkKey = "qsing.folder"
    private let types: Set<String> = ["pdf", "json", "txt", "pro", "cho", "chordpro", "crd", "png", "jpg", "jpeg", "heic"]
    private var pickCall: CAPPluginCall?
    private var authSession: ASWebAuthenticationSession?

    @objc func keepAwake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }

    // MARK: - Inloggning (Spotify)

    @objc func webAuth(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), url.scheme == "https", let scheme = call.getString("scheme") else {
            call.reject("Saknar inloggningsadress")
            return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] back, error in
                self?.authSession = nil
                if let back = back {
                    call.resolve(["url": back.absoluteString])
                } else if let e = error as NSError?, e.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                    call.reject("avbrutet")
                } else {
                    call.reject(error?.localizedDescription ?? "Inloggningen misslyckades")
                }
            }
            session.presentationContextProvider = self
            self.authSession = session
            if !session.start() {
                self.authSession = nil
                call.reject("Kunde inte öppna inloggningen")
            }
        }
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    /// Växlar till Spotify-appen, så att den vaknar och kan styras.
    @objc func openSpotify(_ call: CAPPluginCall) {
        guard let text = call.getString("uri"), text.hasPrefix("spotify:"), let url = URL(string: text) else {
            call.reject("Ogiltig adress")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { ok in
                if ok { call.resolve() } else { call.reject("Spotify är inte installerat") }
            }
        }
    }

    // MARK: - Låtmapp

    @objc func pickFolder(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.pickCall?.reject("avbrutet")
            self.pickCall = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            picker.allowsMultipleSelection = false
            guard let host = self.bridge?.viewController else {
                self.pickCall = nil
                call.reject("Kunde inte visa mappar")
                return
            }
            host.present(picker, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickCall?.reject("avbrutet")
        pickCall = nil
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pickCall else { return }
        pickCall = nil
        guard let url = urls.first, url.startAccessingSecurityScopedResource() else {
            call.reject("Ingen åtkomst till mappen")
            return
        }
        defer { url.stopAccessingSecurityScopedResource() }
        do {
            try saveBookmark(url)
            call.resolve(["name": url.lastPathComponent])
        } catch {
            call.reject(error.localizedDescription)
        }
    }

    private func saveBookmark(_ url: URL) throws {
        let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
        UserDefaults.standard.set(data, forKey: bookmarkKey)
    }

    /// Kör `work` med tillfällig åtkomst till den valda mappen. Bara läsning, inget ändras i mappen.
    private func withFolder<T>(_ work: (URL) throws -> T) throws -> T {
        guard let data = UserDefaults.standard.data(forKey: bookmarkKey) else { throw folderError("Ingen mapp är vald") }
        var stale = false
        let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
        guard url.startAccessingSecurityScopedResource() else { throw folderError("Ingen åtkomst till mappen") }
        defer { url.stopAccessingSecurityScopedResource() }
        if stale { try? saveBookmark(url) }
        return try work(url)
    }

    private func folderError(_ text: String) -> NSError {
        NSError(domain: "Qsing", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
    }

    @objc func listFolder(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let result: [String: Any] = try self.withFolder { folder in
                    let fm = FileManager.default
                    guard fm.fileExists(atPath: folder.path), let list = fm.enumerator(atPath: folder.path) else {
                        throw self.folderError("Mappen finns inte längre")
                    }
                    var files: [[String: Any]] = []
                    var waiting = 0
                    for case let path as String in list {
                        let name = (path as NSString).lastPathComponent
                        // Filer som ännu inte hämtats från iCloud ligger som ".namn.pdf.icloud"
                        if name.hasPrefix(".") {
                            if name.hasSuffix(".icloud") {
                                try? fm.startDownloadingUbiquitousItem(at: folder.appendingPathComponent(path))
                                waiting += 1
                            }
                            continue
                        }
                        guard self.types.contains((name as NSString).pathExtension.lowercased()) else { continue }
                        let info = list.fileAttributes
                        guard (info?[.type] as? FileAttributeType) == .typeRegular else { continue }
                        let size = (info?[.size] as? NSNumber)?.intValue ?? 0
                        files.append(["path": path, "size": size])
                    }
                    return ["name": folder.lastPathComponent, "files": files, "waiting": waiting]
                }
                call.resolve(result)
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func readFolderFile(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), !path.split(separator: "/").contains("..") else {
            call.reject("Ogiltig sökväg")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let data: Data = try self.withFolder { folder in
                    var problem: NSError?
                    var result: Result<Data, Error> = .failure(self.folderError("Filen gick inte att läsa"))
                    // Koordinerad läsning hämtar filen från iCloud vid behov
                    NSFileCoordinator().coordinate(readingItemAt: folder.appendingPathComponent(path), options: [], error: &problem) { url in
                        result = Result { try Data(contentsOf: url) }
                    }
                    if let problem = problem { throw problem }
                    return try result.get()
                }
                call.resolve(["data": data.base64EncodedString()])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }
}
