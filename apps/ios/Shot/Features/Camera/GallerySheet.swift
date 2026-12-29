import SwiftUI
import Photos
import AVFoundation

/// Галерея телефона внутри приложения: сетка 3 в ряд, выбор по порядку — по макету CreateGallery
struct GallerySheet: View {
    let mode: CreateMode
    var onDone: ([PickedMedia]) -> Void

    @StateObject private var lib = GalleryModel()
    @State private var selected: [String] = []
    @State private var loading = false
    @State private var error: String?

    private var maxCount: Int { mode == .post ? 10 : 1 }
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 2), count: 3)

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Недавние").font(Typo.display(17))
                Spacer()
                Text(mode == .post ? "Выбрано \(selected.count) из 10" : "Одно фото или видео")
                    .font(Typo.text(13, .bold)).foregroundStyle(Palette.muted)
            }
            .padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 10)

            content.frame(maxHeight: .infinity)

            Button { Task { await next() } } label: {
                ZStack {
                    if loading { ProgressView().tint(Palette.onAcc) } else { Text(selected.isEmpty ? "Выберите фото или видео" : "Далее · \(selected.count)") }
                }
                .font(Typo.text(15, .heavy))
                .foregroundStyle(selected.isEmpty ? Palette.faint : Palette.onAcc)
                .frame(maxWidth: .infinity, minHeight: 52)
                .background(selected.isEmpty ? Palette.panel2 : Palette.acc, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .disabled(selected.isEmpty || loading)
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 8)
        }
        .background(Palette.panel)
        .foregroundStyle(Palette.text)
        .errorBanner($error)
        .task { await lib.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch lib.status {
        case .loading:
            ProgressView().tint(Palette.muted)
        case .denied:
            VStack(spacing: 10) {
                Text("Нет доступа к фото").font(Typo.display(16))
                Text("Разреши доступ в Настройках, чтобы выбрать фото и видео").font(Typo.text(14)).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                Button("Открыть Настройки") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }
                    .font(Typo.text(14, .bold)).foregroundStyle(Palette.accInk).padding(.top, 4)
            }
            .padding(32)
        case .ready:
            if lib.assets.isEmpty {
                Text("В галерее пока пусто").font(Typo.text(14)).foregroundStyle(Palette.muted)
            } else {
                ScrollView {
                    LazyVGrid(columns: columns, spacing: 2) {
                        ForEach(lib.assets, id: \.localIdentifier) { a in tile(a) }
                    }
                }
            }
        }
    }

    private func tile(_ a: PHAsset) -> some View {
        let idx = selected.firstIndex(of: a.localIdentifier)
        return Button { toggle(a) } label: {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay { AssetThumb(asset: a, manager: lib.manager) }
                .clipped()
                .overlay {
                    if idx != nil { Rectangle().strokeBorder(Palette.acc, lineWidth: 3).background(Color.black.opacity(0.15)) }
                }
                .overlay(alignment: .topTrailing) {
                    ZStack {
                        if let idx {
                            Circle().fill(Palette.acc)
                            Text("\(idx + 1)").font(Typo.text(12, .heavy)).foregroundStyle(Palette.onAcc)
                        } else {
                            Circle().strokeBorder(.white.opacity(0.9), lineWidth: 1.5).background(Circle().fill(.black.opacity(0.15)))
                        }
                    }
                    .frame(width: 22, height: 22)
                    .padding(6)
                }
                .overlay(alignment: .bottomLeading) {
                    if a.mediaType == .video {
                        Text(Fmt.duration(Int(a.duration.rounded())))
                            .font(Typo.text(11, .heavy)).foregroundStyle(.white)
                            .shadow(color: .black.opacity(0.6), radius: 3)
                            .padding(6)
                    }
                }
        }
        .buttonStyle(.plain)
        .accessibilityLabel((a.mediaType == .video ? "Видео" : "Фото") + (idx.map { ", выбрано \($0 + 1)" } ?? ""))
    }

    private func toggle(_ a: PHAsset) {
        let id = a.localIdentifier
        if let i = selected.firstIndex(of: id) { selected.remove(at: i); return }
        if maxCount == 1 { selected = [id]; return }
        // видео — отдельно от фото
        let isVideo = a.mediaType == .video
        let hasVideo = selected.contains { id in lib.assets.first { $0.localIdentifier == id }?.mediaType == .video }
        if isVideo && !selected.isEmpty || hasVideo {
            error = "Видео публикуется отдельно — выберите одно видео или только фото"
            return
        }
        guard selected.count < maxCount else { error = "Не больше 10 фото"; return }
        selected.append(id)
    }

    private func next() async {
        loading = true
        defer { loading = false }
        do {
            let assets = selected.compactMap { id in lib.assets.first { $0.localIdentifier == id } }
            var out: [PickedMedia] = []
            for a in assets { out.append(try await lib.media(for: a)) }
            onDone(out)
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// Миниатюра из галереи
private struct AssetThumb: View {
    let asset: PHAsset
    let manager: PHCachingImageManager
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            Palette.panel2
            if let image { Image(uiImage: image).resizable().scaledToFill() }
        }
        .task(id: asset.localIdentifier) {
            let opts = PHImageRequestOptions()
            opts.deliveryMode = .opportunistic
            opts.isNetworkAccessAllowed = true
            let size = CGSize(width: 300, height: 300)
            manager.requestImage(for: asset, targetSize: size, contentMode: .aspectFill, options: opts) { img, _ in
                if let img { image = img }
            }
        }
    }
}

@MainActor
final class GalleryModel: ObservableObject {
    enum Status { case loading, ready, denied }
    @Published var status: Status = .loading
    @Published var assets: [PHAsset] = []
    let manager = PHCachingImageManager()

    func load() async {
        var st = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        if st == .notDetermined { st = await PHPhotoLibrary.requestAuthorization(for: .readWrite) }
        guard st == .authorized || st == .limited else { status = .denied; return }
        let opts = PHFetchOptions()
        opts.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        opts.predicate = NSPredicate(format: "mediaType == %d || mediaType == %d", PHAssetMediaType.image.rawValue, PHAssetMediaType.video.rawValue)
        opts.fetchLimit = 500
        let result = PHAsset.fetchAssets(with: opts)
        var list: [PHAsset] = []
        list.reserveCapacity(result.count)
        result.enumerateObjects { a, _, _ in list.append(a) }
        assets = list
        status = .ready
    }

    /// Файл для публикации: фото — JPEG, видео — копия во временной папке
    func media(for asset: PHAsset) async throws -> PickedMedia {
        if asset.mediaType == .video {
            let url = try await videoURL(asset)
            return try await MediaLoader.video(url)
        }
        let data: Data = try await withCheckedThrowingContinuation { c in
            let opts = PHImageRequestOptions()
            opts.isNetworkAccessAllowed = true
            opts.deliveryMode = .highQualityFormat
            PHImageManager.default().requestImageDataAndOrientation(for: asset, options: opts) { data, _, _, _ in
                if let data { c.resume(returning: data) } else { c.resume(throwing: MediaError(errorDescription: "Не удалось открыть фото")) }
            }
        }
        guard let img = UIImage(data: data), let m = MediaLoader.photo(img) else { throw MediaError(errorDescription: "Не удалось открыть фото") }
        return m
    }

    private func videoURL(_ asset: PHAsset) async throws -> URL {
        let av: AVAsset = try await withCheckedThrowingContinuation { c in
            let opts = PHVideoRequestOptions()
            opts.isNetworkAccessAllowed = true
            opts.deliveryMode = .highQualityFormat
            PHImageManager.default().requestAVAsset(forVideo: asset, options: opts) { av, _, _ in
                if let av { c.resume(returning: av) } else { c.resume(throwing: MediaError(errorDescription: "Не удалось открыть видео")) }
            }
        }
        let dest = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).mp4")
        if let urlAsset = av as? AVURLAsset {
            let ext = urlAsset.url.pathExtension.isEmpty ? "mov" : urlAsset.url.pathExtension
            let copy = dest.deletingPathExtension().appendingPathExtension(ext)
            try FileManager.default.copyItem(at: urlAsset.url, to: copy)
            return copy
        }
        // замедленное видео и т. п. — собираем в один mp4
        guard let export = AVAssetExportSession(asset: av, presetName: AVAssetExportPresetHighestQuality) else {
            throw MediaError(errorDescription: "Не удалось подготовить видео")
        }
        export.outputURL = dest
        export.outputFileType = .mp4
        await export.export()
        guard export.status == .completed else { throw MediaError(errorDescription: "Не удалось подготовить видео") }
        return dest
    }
}
