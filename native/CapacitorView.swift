// Ersätter Capacitors CapacitorView.swift (kopieras in av script/setup-native.mjs).
// Pluginet Qsing håller skärmen tänd när en låt är öppen och läser en mapp som användaren har valt i Filer.

import SwiftUI
import UIKit
import UniformTypeIdentifiers
import AuthenticationServices
import AVFoundation
import Security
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
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "google", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secretSet", returnType: CAPPluginReturnPromise),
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

    // MARK: - Ljud

    private let sound = QsingSound()

    @objc func play(_ call: CAPPluginCall) {
        let list = call.getArray("notes", JSObject.self) ?? []
        let notes: [QsingSound.Note] = list.map { item in
            QsingSound.Note(
                kind: item["k"] as? String ?? "n",
                midi: (item["m"] as? NSNumber)?.intValue ?? 60,
                at: (item["t"] as? NSNumber)?.doubleValue ?? 0,
                volume: (item["v"] as? NSNumber)?.floatValue ?? 0.5
            )
        }
        sound.play(notes) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    // MARK: - Google Drive

    /// Egen session utan cache, så att inget från Drive sparas på disk
    private let web = URLSession(configuration: .ephemeral)

    /// Hämtar från Google. Bara de två adresser som behövs är tillåtna.
    @objc func google(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), url.scheme == "https",
              let host = url.host, ["oauth2.googleapis.com", "www.googleapis.com"].contains(host) else {
            call.reject("Otillåten adress")
            return
        }
        var request = URLRequest(url: url, timeoutInterval: 40)
        if let token = call.getString("token") {
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        }
        if let body = call.getString("body") {
            request.httpMethod = "POST"
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            request.httpBody = body.data(using: .utf8)
        }
        web.dataTask(with: request) { data, response, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            call.resolve([
                "status": (response as? HTTPURLResponse)?.statusCode ?? 0,
                "data": (data ?? Data()).base64EncodedString()
            ])
        }.resume()
    }

    // MARK: - Nyckelring

    private func secretQuery(_ key: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "se.kusing.qsing",
            kSecAttrAccount as String: key
        ]
    }

    @objc func secretGet(_ call: CAPPluginCall) {
        var query = secretQuery(call.getString("key") ?? "")
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8) {
            call.resolve(["value": value])
        } else {
            call.resolve(["value": ""])
        }
    }

    @objc func secretSet(_ call: CAPPluginCall) {
        let query = secretQuery(call.getString("key") ?? "")
        SecItemDelete(query as CFDictionary)
        let value = call.getString("value") ?? ""
        if value.isEmpty {
            call.resolve()
            return
        }
        var item = query
        item[kSecValueData as String] = Data(value.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        if status == errSecSuccess { call.resolve() } else { call.reject("Nyckelringen svarade med fel \(status)") }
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

/// Spelar strängar och metronomslag. Kategorin playback hörs även i ljudlöst läge,
/// och mixWithOthers gör att Spotify kan spela samtidigt.
final class QsingSound {
    struct Note {
        let kind: String
        let midi: Int
        /// Tid i millisekunder sedan 1970, samma klocka som Date.now() i webbdelen
        let at: Double
        let volume: Float
    }

    private struct Voice {
        let samples: [Float]
        let start: UInt64
        let volume: Float
        var position = 0
    }

    private let queue = DispatchQueue(label: "se.kusing.qsing.ljud", qos: .userInteractive)
    private let lock = NSLock()
    private let engine = AVAudioEngine()
    private var source: AVAudioSourceNode?
    private var rate = 48_000.0
    private var cache: [String: [Float]] = [:]
    private var voices: [Voice] = []
    private var pause: DispatchWorkItem?

    func play(_ notes: [Note], done: @escaping (Error?) -> Void) {
        queue.async {
            do {
                try self.start()
            } catch {
                done(error)
                return
            }
            let ready = notes.map { ($0, self.samples($0)) }
            let nowHost = mach_absolute_time()
            let nowMs = Date().timeIntervalSince1970 * 1000
            let new = ready.map { note, data -> Voice in
                let wait = max(0, min(5, (note.at - nowMs) / 1000))
                return Voice(samples: data, start: nowHost + AVAudioTime.hostTime(forSeconds: wait), volume: note.volume)
            }
            self.lock.lock()
            self.voices.append(contentsOf: new)
            if self.voices.count > 40 { self.voices.removeFirst(self.voices.count - 40) }
            self.lock.unlock()
            self.pauseLater()
            done(nil)
        }
    }

    private func start() throws {
        let session = AVAudioSession.sharedInstance()
        if session.category != .playback || !session.categoryOptions.contains(.mixWithOthers) {
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        }
        if engine.isRunning { return }
        try session.setActive(true)
        if source == nil {
            let hardware = engine.outputNode.outputFormat(forBus: 0).sampleRate
            if hardware > 0 { rate = hardware }
            guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else {
                throw NSError(domain: "Qsing", code: 2, userInfo: [NSLocalizedDescriptionKey: "Ljudformatet stöds inte"])
            }
            let ticksPerFrame = Double(AVAudioTime.hostTime(forSeconds: 1)) / rate
            let node = AVAudioSourceNode(format: format) { [weak self] _, time, frames, list in
                let buffers = UnsafeMutableAudioBufferListPointer(list)
                let count = Int(frames)
                for buffer in buffers {
                    if let data = buffer.mData { memset(data, 0, Int(buffer.mDataByteSize)) }
                }
                guard let self = self, let out = buffers.first?.mData?.assumingMemoryBound(to: Float.self) else { return noErr }
                let stamp = time.pointee.mHostTime
                self.mix(into: out, count: count, now: stamp > 0 ? stamp : mach_absolute_time(), ticksPerFrame: ticksPerFrame)
                return noErr
            }
            engine.attach(node)
            engine.connect(node, to: engine.mainMixerNode, format: format)
            source = node
        }
        engine.prepare()
        try engine.start()
    }

    private func mix(into out: UnsafeMutablePointer<Float>, count: Int, now: UInt64, ticksPerFrame: Double) {
        lock.lock()
        defer { lock.unlock() }
        for index in voices.indices {
            var offset = 0
            let start = voices[index].start
            if voices[index].position == 0 && start > now {
                offset = Int(Double(start - now) / ticksPerFrame)
                if offset >= count { continue }
            }
            let position = voices[index].position
            let volume = voices[index].volume
            let frames = min(count - offset, voices[index].samples.count - position)
            if frames <= 0 { continue }
            voices[index].samples.withUnsafeBufferPointer { data in
                for frame in 0..<frames { out[offset + frame] += data[position + frame] * volume }
            }
            voices[index].position = position + frames
        }
        voices.removeAll { $0.position >= $0.samples.count }
        for frame in 0..<count { out[frame] = tanhf(out[frame] * 1.3) }
    }

    /// Stänger av ljudmotorn när det varit tyst en stund, för batteriets skull.
    private func pauseLater() {
        pause?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.engine.pause() }
        pause = item
        queue.asyncAfter(deadline: .now() + 8, execute: item)
    }

    private func samples(_ note: Note) -> [Float] {
        let key = note.kind == "n" ? "n\(note.midi)" : note.kind
        if let ready = cache[key] { return ready }
        let made = note.kind == "n" ? string(note.midi) : click(note.kind == "a" ? 1580 : 1050)
        cache[key] = made
        return made
    }

    private func click(_ frequency: Double) -> [Float] {
        let count = Int(rate * 0.07)
        return (0..<count).map { index in
            let time = Double(index) / rate
            return Float(sin(2 * .pi * frequency * time) * min(1, time / 0.002) * exp(-time * 75))
        }
    }

    /// Knäppt sträng enligt Karplus-Strong
    private func string(_ midi: Int) -> [Float] {
        let frequency = 440 * pow(2, Double(midi - 69) / 12)
        let period = rate / frequency - 0.5
        let whole = Int(period)
        let part = Float(period - Double(whole))
        let count = Int(rate * 2.6)
        var ring = [Float](repeating: 0, count: count)
        var low: Float = 0
        for index in 0...whole {
            low = low * 0.45 + Float.random(in: -1...1) * 0.55
            ring[index] = low
        }
        for index in (whole + 1)..<count {
            let one = ring[index - whole]
            let two = ring[index - whole - 1]
            let three = ring[max(0, index - whole - 2)]
            ring[index] = 0.4982 * ((1 - part) * one + part * two + (1 - part) * two + part * three)
        }
        let fade = 4000
        for index in (count - fade)..<count { ring[index] *= Float(count - index) / Float(fade) }
        return ring
    }
}
