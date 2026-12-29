import AVFoundation
import SwiftUI
import UIKit

/// Камера: превью, фото, видео до 20 секунд, смена камеры, вспышка
final class CameraModel: NSObject, ObservableObject {
    enum Status { case idle, ready, denied, unavailable }

    static let maxVideoSec: Double = 20

    @Published var status: Status = .idle
    @Published var isFront = false
    @Published var flashOn = false
    @Published var recording = false

    let session = AVCaptureSession()
    private let photoOutput = AVCapturePhotoOutput()
    private let movieOutput = AVCaptureMovieFileOutput()
    private let queue = DispatchQueue(label: "shot.camera")
    private var videoInput: AVCaptureDeviceInput?
    private var configured = false
    private var photoDone: ((UIImage?) -> Void)?
    /// Видео записано (по отпусканию кнопки или по лимиту 20 с)
    var onMovie: ((URL?) -> Void)?

    @MainActor
    func start() async {
        var video = AVCaptureDevice.authorizationStatus(for: .video)
        if video == .notDetermined { video = await AVCaptureDevice.requestAccess(for: .video) ? .authorized : .denied }
        guard video == .authorized else { status = .denied; return }
        if AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined { _ = await AVCaptureDevice.requestAccess(for: .audio) }
        let ok: Bool = await withCheckedContinuation { c in
            queue.async {
                let ok = self.configured || self.configure()
                if ok && !self.session.isRunning { self.session.startRunning() }
                c.resume(returning: ok)
            }
        }
        status = ok ? .ready : .unavailable
    }

    func stop() {
        queue.async { if self.session.isRunning { self.session.stopRunning() } }
    }

    private func device(front: Bool) -> AVCaptureDevice? {
        let pos: AVCaptureDevice.Position = front ? .front : .back
        let types: [AVCaptureDevice.DeviceType] = front ? [.builtInWideAngleCamera] : [.builtInDualWideCamera, .builtInDualCamera, .builtInWideAngleCamera]
        return AVCaptureDevice.DiscoverySession(deviceTypes: types, mediaType: .video, position: pos).devices.first
    }

    private func configure() -> Bool {
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.sessionPreset = .high
        guard let dev = device(front: false), let input = try? AVCaptureDeviceInput(device: dev), session.canAddInput(input) else { return false }
        session.addInput(input)
        videoInput = input
        if let mic = AVCaptureDevice.default(for: .audio), let a = try? AVCaptureDeviceInput(device: mic), session.canAddInput(a) { session.addInput(a) }
        if session.canAddOutput(photoOutput) { session.addOutput(photoOutput) }
        if session.canAddOutput(movieOutput) {
            session.addOutput(movieOutput)
            movieOutput.maxRecordedDuration = CMTime(seconds: Self.maxVideoSec, preferredTimescale: 600)
        }
        configured = true
        return true
    }

    func flip() {
        let toFront = !isFront
        queue.async {
            guard let dev = self.device(front: toFront), let input = try? AVCaptureDeviceInput(device: dev) else { return }
            self.session.beginConfiguration()
            if let old = self.videoInput { self.session.removeInput(old) }
            if self.session.canAddInput(input) {
                self.session.addInput(input)
                self.videoInput = input
            } else if let old = self.videoInput {
                self.session.addInput(old)
            }
            self.session.commitConfiguration()
            DispatchQueue.main.async { self.isFront = toFront }
        }
    }

    /// Ориентация и зеркало фронталки для снимков
    private func prepare(_ connection: AVCaptureConnection?) {
        guard let c = connection else { return }
        if c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }
        if c.isVideoMirroringSupported { c.automaticallyAdjustsVideoMirroring = false; c.isVideoMirrored = isFront }
    }

    func capturePhoto(_ done: @escaping (UIImage?) -> Void) {
        let front = isFront, flash = flashOn
        queue.async {
            self.prepare(self.photoOutput.connection(with: .video))
            let settings = AVCapturePhotoSettings()
            if flash, !front, self.photoOutput.supportedFlashModes.contains(.on) { settings.flashMode = .on }
            self.photoDone = done
            self.photoOutput.capturePhoto(with: settings, delegate: self)
        }
    }

    func startRecording() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).mov")
        let torch = flashOn && !isFront
        queue.async {
            guard !self.movieOutput.isRecording else { return }
            self.prepare(self.movieOutput.connection(with: .video))
            if torch, let d = self.videoInput?.device, d.hasTorch, (try? d.lockForConfiguration()) != nil { d.torchMode = .on; d.unlockForConfiguration() }
            self.movieOutput.startRecording(to: url, recordingDelegate: self)
            DispatchQueue.main.async { self.recording = true }
        }
    }

    func stopRecording() {
        queue.async { if self.movieOutput.isRecording { self.movieOutput.stopRecording() } }
    }

    private func torchOff() {
        if let d = videoInput?.device, d.hasTorch, d.torchMode == .on, (try? d.lockForConfiguration()) != nil { d.torchMode = .off; d.unlockForConfiguration() }
    }
}

extension CameraModel: AVCapturePhotoCaptureDelegate {
    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let img = photo.fileDataRepresentation().flatMap(UIImage.init(data:))
        let done = photoDone
        photoDone = nil
        DispatchQueue.main.async { done?(img) }
    }
}

extension CameraModel: AVCaptureFileOutputRecordingDelegate {
    func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
        torchOff()
        // по лимиту 20 с приходит «ошибка», но файл записан целиком
        let finished = error == nil || ((error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool ?? false)
        DispatchQueue.main.async {
            self.recording = false
            self.onMovie?(finished ? outputFileURL : nil)
        }
    }
}

/// Превью камеры на весь экран
struct CameraPreview: UIViewRepresentable {
    let session: AVCaptureSession

    final class PreviewView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }

    func makeUIView(context: Context) -> PreviewView {
        let v = PreviewView()
        v.previewLayer.session = session
        v.previewLayer.videoGravity = .resizeAspectFill
        return v
    }

    func updateUIView(_ uiView: PreviewView, context: Context) {}
}
