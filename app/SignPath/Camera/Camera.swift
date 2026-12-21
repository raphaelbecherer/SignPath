import AVFoundation
import Observation
import SwiftUI

/// Kamera-Session. Später hängt hier die Landmark-Erkennung (Vision) als Video-Output dran.
@MainActor
@Observable
final class CameraController {
    enum Status { case unknown, authorized, denied, unavailable }

    var status: Status = .unknown
    var position: AVCaptureDevice.Position = .front

    @ObservationIgnored let session = AVCaptureSession()
    @ObservationIgnored private let queue = DispatchQueue(label: "signpath.camera")

    func start() async {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            break
        case .notDetermined:
            guard await AVCaptureDevice.requestAccess(for: .video) else { status = .denied; return }
        default:
            status = .denied
            return
        }
        guard configure(position) else { status = .unavailable; return }
        status = .authorized
        let session = session
        queue.async { if !session.isRunning { session.startRunning() } }
    }

    func stop() {
        let session = session
        queue.async { session.stopRunning() }
    }

    func switchCamera() {
        let next: AVCaptureDevice.Position = position == .front ? .back : .front
        if configure(next) { position = next }
    }

    private func configure(_ position: AVCaptureDevice.Position) -> Bool {
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
              let input = try? AVCaptureDeviceInput(device: device) else { return false }
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.inputs.forEach { session.removeInput($0) }
        guard session.canAddInput(input) else { return false }
        session.addInput(input)
        if session.canSetSessionPreset(.high) { session.sessionPreset = .high }
        return true
    }
}

/// Kamerabild als SwiftUI-View.
struct CameraPreview: UIViewRepresentable {
    let session: AVCaptureSession

    func makeUIView(context: Context) -> PreviewView {
        let view = PreviewView()
        view.previewLayer.session = session
        view.previewLayer.videoGravity = .resizeAspectFill
        view.isAccessibilityElement = true
        view.accessibilityLabel = "Kamerabild"
        return view
    }

    func updateUIView(_ uiView: PreviewView, context: Context) {}

    final class PreviewView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }
}
