import SwiftUI
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

/// Что публикуем: пост или история
enum CreateMode: String, Identifiable, CaseIterable {
    case post, story
    var id: String { rawValue }
    var label: String { self == .post ? "Публикация" : "История" }
    var publish: String { "Опубликовать" }
}

/// Фото или видео, готовое к загрузке
struct PickedMedia: Identifiable {
    let id = UUID()
    let preview: UIImage
    /// Фото: сжатый JPEG
    let photoData: Data?
    /// Видео: файл во временной папке
    let videoURL: URL?
    let durationSec: Int?
    var isVideo: Bool { videoURL != nil }
}

/// Видео из галереи — копия файла во временной папке
struct PickedMovie: Transferable {
    let url: URL
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(contentType: .movie) { SentTransferredFile($0.url) } importing: { received in
            let ext = received.file.pathExtension.isEmpty ? "mov" : received.file.pathExtension
            let dest = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).\(ext)")
            try FileManager.default.copyItem(at: received.file, to: dest)
            return Self(url: dest)
        }
    }
}

struct MediaError: LocalizedError {
    let errorDescription: String?
}

/// Подготовка снимков и файлов из галереи
enum MediaLoader {
    static let maxVideoSec = 60.0

    static func photo(_ img: UIImage) -> PickedMedia? {
        let resized = img.resizedToFit(2048)
        guard let jpeg = resized.jpegData(compressionQuality: 0.85) else { return nil }
        return PickedMedia(preview: resized, photoData: jpeg, videoURL: nil, durationSec: nil)
    }

    static func video(_ url: URL) async throws -> PickedMedia {
        let asset = AVURLAsset(url: url)
        let seconds = try await asset.load(.duration).seconds
        if seconds > maxVideoSec + 1 { throw MediaError(errorDescription: "Видео длиннее 60 секунд — обрежьте его в «Фото»") }
        let gen = AVAssetImageGenerator(asset: asset)
        gen.appliesPreferredTrackTransform = true
        gen.maximumSize = CGSize(width: 1080, height: 1080)
        let (cg, _) = try await gen.image(at: CMTime(seconds: min(0.5, seconds / 2), preferredTimescale: 600))
        return PickedMedia(preview: UIImage(cgImage: cg), photoData: nil, videoURL: url, durationSec: max(1, Int(seconds.rounded())))
    }

    static func load(_ items: [PhotosPickerItem]) async throws -> [PickedMedia] {
        var out: [PickedMedia] = []
        for item in items {
            if item.supportedContentTypes.contains(where: { $0.conforms(to: .movie) }) {
                guard let movie = try await item.loadTransferable(type: PickedMovie.self) else { continue }
                out.append(try await video(movie.url))
            } else if let data = try await item.loadTransferable(type: Data.self), let img = UIImage(data: data), let m = photo(img) {
                out.append(m)
            }
        }
        if out.contains(where: \.isVideo) && out.count > 1 { throw MediaError(errorDescription: "Видео публикуется отдельно — выберите одно видео или только фото") }
        return out
    }
}

/// Экран подписи: загрузка файлов и публикация
@MainActor
final class ComposeModel: ObservableObject {
    @Published var mode: CreateMode
    @Published var media: [PickedMedia]
    @Published var caption = ""
    /// Отмеченное заведение: по умолчанию то, где гость сейчас
    @Published var place: FeedPlace?
    @Published var forFollowers: Bool
    @Published var publishing = false
    @Published var progress = ""
    @Published var error: String?

    private let api = APIClient.shared

    init(mode: CreateMode, media: [PickedMedia]) {
        self.mode = mode
        self.media = mode == .story ? Array(media.prefix(1)) : media
        forFollowers = mode == .story
    }

    var canPublish: Bool { !media.isEmpty && !publishing }

    func setMode(_ m: CreateMode) {
        guard m != mode else { return }
        mode = m
        forFollowers = m == .story
        if m == .story { media = Array(media.prefix(1)) }
    }

    func loadPlace() async {
        guard place == nil else { return }
        if let c: ComposeInfo = try? await api.get("app/posts/compose"), place == nil { place = c.place }
    }

    func remove(_ m: PickedMedia) { media.removeAll { $0.id == m.id } }

    /// Загрузить файлы в хранилище и опубликовать. true — успешно
    func publish(overlays: [StoryOverlay] = []) async -> Bool {
        guard canPublish else { return false }
        publishing = true
        defer { publishing = false; progress = "" }
        struct Upload: Encodable { let contentType: String; let size: Int }
        struct MediaIn: Encodable { let key: String; let type: String; let previewKey: String? }
        struct Body: Encodable {
            let kind: String
            let media: [MediaIn]
            let durationSec: Int?
            let caption: String?
            let venueId: String?
            let overlays: [StoryOverlay]?
            let withPlace: Bool
            let audience: String
        }
        do {
            var uploaded: [MediaIn] = []
            for (i, m) in media.enumerated() {
                progress = media.count > 1 ? "Загрузка \(i + 1) из \(media.count)…" : "Загрузка…"
                if let url = m.videoURL {
                    let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
                    let type = url.pathExtension.lowercased() == "mov" ? "video/quicktime" : "video/mp4"
                    let t: UploadTicket = try await api.post("app/media/upload", Upload(contentType: type, size: size))
                    try await api.upload(file: url, to: t.uploadUrl, contentType: type)
                    let thumb = m.preview.resizedToFit(1080).jpegData(compressionQuality: 0.8) ?? Data()
                    let pt: UploadTicket = try await api.post("app/media/upload", Upload(contentType: "image/jpeg", size: thumb.count))
                    try await api.upload(thumb, to: pt.uploadUrl, contentType: "image/jpeg")
                    uploaded.append(MediaIn(key: t.key, type: "video", previewKey: pt.key))
                } else if let data = m.photoData {
                    let t: UploadTicket = try await api.post("app/media/upload", Upload(contentType: "image/jpeg", size: data.count))
                    try await api.upload(data, to: t.uploadUrl, contentType: "image/jpeg")
                    uploaded.append(MediaIn(key: t.key, type: "photo", previewKey: nil))
                }
            }
            progress = "Публикуем…"
            // у истории подпись — тексты со слоёв (для поиска и доступности)
            let storyText = overlays.compactMap { $0.isText ? $0.text : nil }.joined(separator: " · ")
            let text = (mode == .story ? storyText : caption).trimmingCharacters(in: .whitespacesAndNewlines)
            let _: CreatedID = try await api.post("app/posts", Body(
                kind: mode == .story ? "story" : "post",
                media: uploaded,
                durationSec: media.first?.durationSec,
                caption: text.isEmpty ? nil : text,
                venueId: place?.id,
                overlays: mode == .story && !overlays.isEmpty ? overlays : nil,
                withPlace: false,
                audience: forFollowers ? "followers" : "everyone"
            ))
            NotificationCenter.default.post(name: .postCreated, object: nil)
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }
}

extension UIImage {
    /// Уменьшить так, чтобы большая сторона была не больше side
    func resizedToFit(_ side: CGFloat) -> UIImage {
        let scale = min(1, side / max(size.width, size.height))
        guard scale < 1 else { return self }
        let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in draw(in: CGRect(origin: .zero, size: target)) }
    }
}
