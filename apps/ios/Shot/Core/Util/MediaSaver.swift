import Photos
import UIKit

/// Сохранение фото и видео в «Фото»
enum MediaSaver {
    static func save(url: URL, video: Bool) async throws {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
            throw MediaError(errorDescription: "Разреши сохранять в «Фото» в Настройках")
        }
        let (tmp, _) = try await URLSession.shared.download(from: url)
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + (url.pathExtension.isEmpty ? (video ? "mp4" : "jpg") : url.pathExtension))
        try? FileManager.default.removeItem(at: file)
        try FileManager.default.moveItem(at: tmp, to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        try await PHPhotoLibrary.shared().performChanges {
            if video {
                PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: file)
            } else {
                PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: file)
            }
        }
    }
}
