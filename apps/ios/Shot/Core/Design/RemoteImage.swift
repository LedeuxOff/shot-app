import SwiftUI
import UIKit

/// Кэш картинок в памяти (URLCache держит сами ответы)
enum ImageCache {
    static let shared: NSCache<NSURL, UIImage> = {
        let c = NSCache<NSURL, UIImage>()
        c.totalCostLimit = 120 * 1024 * 1024
        return c
    }()
}

/// Заранее скачать картинки в кэш — чтобы следующая сторис открылась без чёрного экрана
enum ImagePrefetch {
    static func load(_ urls: [String?]) {
        for s in urls.compactMap({ $0 }) {
            guard let u = URL(string: s), ImageCache.shared.object(forKey: u as NSURL) == nil else { continue }
            Task.detached(priority: .utility) {
                guard let (data, _) = try? await URLSession.shared.data(from: u), let img = UIImage(data: data) else { return }
                let prepared = await img.byPreparingForDisplay() ?? img
                ImageCache.shared.setObject(prepared, forKey: u as NSURL, cost: data.count)
            }
        }
    }
}

/// Картинка по ссылке с кэшем и заглушкой
struct RemoteImage<Placeholder: View>: View {
    let url: String?
    var mode: ContentMode = .fill
    @ViewBuilder var placeholder: () -> Placeholder
    @State private var image: UIImage?

    init(url: String?, mode: ContentMode = .fill, @ViewBuilder placeholder: @escaping () -> Placeholder) {
        self.url = url
        self.mode = mode
        self.placeholder = placeholder
        let cached = url.flatMap(URL.init(string:)).flatMap { ImageCache.shared.object(forKey: $0 as NSURL) }
        _image = State(initialValue: cached)
    }

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().aspectRatio(contentMode: mode)
            } else {
                placeholder()
            }
        }
        .task(id: url) { await load() }
    }

    @MainActor
    private func load() async {
        guard let s = url, let u = URL(string: s) else { image = nil; return }
        if let hit = ImageCache.shared.object(forKey: u as NSURL) { image = hit; return }
        guard let (data, _) = try? await URLSession.shared.data(from: u), let img = UIImage(data: data) else { return }
        let prepared = await img.byPreparingForDisplay() ?? img
        ImageCache.shared.setObject(prepared, forKey: u as NSURL, cost: data.count)
        if url == s { image = prepared }
    }
}

/// Аватар: фото или первая буква. Заведение — скруглённый квадрат, гость — круг
struct Avatar: View {
    let name: String
    let url: String?
    var size: CGFloat = 40
    var venue = false

    private static let tints: [UInt32] = [0x4A3B2F, 0x2F4A45, 0x4A2F38, 0x2F3A4A, 0x3F2F4A, 0x4A452F]

    private var tint: Color {
        let h = name.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0xFFFF }
        return venue ? Palette.panel2 : Color(UIColor(hex: Self.tints[h % Self.tints.count]))
    }

    var body: some View {
        RemoteImage(url: url) {
            Text(String(name.prefix(1)).uppercased())
                .font(venue ? Typo.display(size * 0.36) : Typo.text(size * 0.42, .bold))
                .foregroundStyle(venue ? Palette.text : .white)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(tint)
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: venue ? size * 0.32 : size / 2, style: .continuous))
        .accessibilityHidden(true)
    }
}
