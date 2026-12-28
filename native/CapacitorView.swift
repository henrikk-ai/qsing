// Ersätter Capacitors CapacitorView.swift (kopieras in av script/setup-native.mjs).
// Lägger till pluginet Qsing, som håller skärmen tänd medan en låt är öppen.

import SwiftUI
import UIKit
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
public class QsingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QsingPlugin"
    public let jsName = "Qsing"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise)
    ]

    @objc func keepAwake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }
}
