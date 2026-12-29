import SwiftUI
import UIKit
import AVKit

/// Публикация в ленте
struct PostCard: View {
    let post: FeedPost
    var onOpen: () -> Void
    var onError: (String) -> Void

    @State private var page = 0
    @State private var confirmDelete = false
    @State private var playing: URL?
    @State private var heart = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            PostHeader(post: post, menu: AnyView(menu))
                .padding(.horizontal, 20)
            media
                .padding(.horizontal, 20)
                .padding(.top, 10)
            actions
                .padding(.horizontal, 12)
                .padding(.top, 6)
            if let caption = post.caption, !caption.isEmpty {
                (Text(post.author.name).fontWeight(.bold) + Text(" ") + Text(caption))
                    .font(Typo.text(14))
                    .lineSpacing(3)
                    .lineLimit(4)
                    .padding(.horizontal, 20)
                    .onTapGesture(perform: onOpen)
            }
        }
        .confirmationDialog("Удалить публикацию?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Удалить", role: .destructive) {
                Task { do { try await PostActions.remove(post) } catch { onError(error.localizedDescription) } }
            }
        }
        .fullScreenCover(item: $playing) { url in VideoScreen(url: url) }
    }

    private var menu: some View {
        Menu {
            ShareLink(item: post.shareURL) { Label("Поделиться", systemImage: "paperplane") }
            Button { UIPasteboard.general.url = post.shareURL } label: { Label("Скопировать ссылку", systemImage: "link") }
            if post.mine {
                Button(role: .destructive) { confirmDelete = true } label: { Label("Удалить", systemImage: "trash") }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(Palette.muted)
                .frame(width: 44, height: 44)
        }
        .accessibilityLabel("Ещё")
    }

    private var media: some View {
        ZStack(alignment: .bottomLeading) {
            if post.media.count > 1 {
                TabView(selection: $page) {
                    ForEach(Array(post.media.enumerated()), id: \.offset) { i, m in
                        MediaTile(media: m, duration: nil).tag(i)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .automatic))
            } else if let m = post.media.first {
                MediaTile(media: m, duration: post.durationSec)
            }
            if let place = post.place, place.hereNow > 0 {
                HereNowChip(count: place.hereNow, venueId: place.id).padding(12)
            }
            if heart {
                Image(systemName: "heart.fill")
                    .font(.system(size: 84))
                    .foregroundStyle(Palette.acc)
                    .shadow(radius: 12)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .frame(height: 270)
        .frame(maxWidth: .infinity)
        .background(Palette.panel)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Palette.line))
        .contentShape(Rectangle())
        .onTapGesture(count: 2) { doubleTapLike() }
        .onTapGesture {
            if let m = post.media.first, m.isVideo, let u = URL(string: m.url) { playing = u } else { onOpen() }
        }
    }

    private var actions: some View {
        HStack(spacing: 0) {
            Button { like() } label: {
                HStack(spacing: 6) {
                    Image(systemName: post.liked ? "heart.fill" : "heart").font(.system(size: 21, weight: .semibold))
                    Text("\(post.likes)").font(Typo.text(14, .bold))
                }
                .foregroundStyle(post.liked ? Palette.accInk : Palette.text)
                .frame(height: 44)
                .padding(.horizontal, 8)
            }
            .accessibilityLabel(post.liked ? "Убрать лайк" : "Нравится")
            Button(action: onOpen) {
                HStack(spacing: 6) {
                    Image(systemName: "bubble.right").font(.system(size: 20, weight: .semibold))
                    Text("\(post.comments)").font(Typo.text(14, .bold))
                }
                .foregroundStyle(Palette.text)
                .frame(height: 44)
                .padding(.horizontal, 8)
            }
            .accessibilityLabel("Комментарии")
            ShareLink(item: post.shareURL) {
                Image(systemName: "paperplane").font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(Palette.text)
                    .frame(width: 40, height: 44)
            }
            .accessibilityLabel("Поделиться")
            Spacer()
            Button { save() } label: {
                Image(systemName: post.saved ? "bookmark.fill" : "bookmark").font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(Palette.text)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel(post.saved ? "Убрать из сохранённых" : "Сохранить")
        }
        .buttonStyle(.plain)
    }

    private func like() {
        Task { do { _ = try await PostActions.toggleLike(post) } catch { onError(error.localizedDescription) } }
    }

    private func save() {
        Task { do { _ = try await PostActions.toggleSave(post) } catch { onError(error.localizedDescription) } }
    }

    private func doubleTapLike() {
        withAnimation(.spring(duration: 0.3)) { heart = true }
        Task {
            try? await Task.sleep(for: .milliseconds(700))
            withAnimation { heart = false }
        }
        if !post.liked { like() }
    }
}

/// Шапка публикации: аватар, имя, «Заведение», где и когда
struct PostHeader: View {
    let post: FeedPost
    var menu: AnyView? = nil
    @Environment(\.openVenue) private var openVenue

    private var venueId: String? { post.author.isVenue ? post.author.id : post.place?.id }

    var body: some View {
        HStack(spacing: 10) {
            Button { if let venueId { openVenue?(venueId) } } label: { who }
                .buttonStyle(.plain)
            Spacer(minLength: 0)
            if let menu { menu }
        }
    }

    private var who: some View {
        HStack(spacing: 10) {
            Avatar(name: post.author.name, url: post.author.avatarUrl, size: 40, venue: post.author.isVenue)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 6) {
                    Text(post.author.name).font(Typo.text(15, .bold)).lineLimit(1)
                    if post.author.isVenue {
                        Text("Заведение")
                            .font(Typo.text(11, .bold))
                            .padding(.horizontal, 7).padding(.vertical, 2)
                            .background(Palette.acc, in: RoundedRectangle(cornerRadius: 6))
                            .foregroundStyle(Palette.onAcc)
                    }
                }
                Text(subtitle).font(Typo.text(12, post.author.isVenue ? .regular : .semibold))
                    .foregroundStyle(post.author.isVenue || post.place == nil ? Palette.muted : Palette.accInk)
                    .lineLimit(1)
            }
        }
        .contentShape(Rectangle())
    }

    private var subtitle: String {
        if post.author.isVenue {
            return [post.area, Fmt.ago(post.createdAt, suffix: true)].compactMap { $0 }.joined(separator: " · ")
        }
        if let place = post.place { return "в «\(place.name)» · \(Fmt.ago(post.createdAt))" }
        return Fmt.ago(post.createdAt, suffix: true)
    }
}

/// Фото или превью видео
struct MediaTile: View {
    let media: FeedMedia
    let duration: Int?

    var body: some View {
        ZStack {
            // Color.clear задаёт размер, картинка заполняет его и обрезается — не распирает карточку
            Color.clear
                .overlay {
                    RemoteImage(url: media.isVideo ? media.previewUrl : media.url) {
                        Rectangle().fill(Palette.panel).overlay(ProgressView().tint(Palette.muted))
                    }
                }
                .clipped()
            if media.isVideo {
                Image(systemName: "play.fill")
                    .font(.system(size: 26))
                    .foregroundStyle(.white)
                    .frame(width: 64, height: 64)
                    .background(.black.opacity(0.45), in: Circle())
                if let duration {
                    Text(Fmt.duration(duration))
                        .font(Typo.text(12, .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 8).padding(.vertical, 4)
                        .background(.black.opacity(0.55), in: Capsule())
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                        .padding(12)
                }
            }
        }
    }
}

/// «Сейчас здесь 24»
struct HereNowChip: View {
    let count: Int
    var venueId: String? = nil
    @Environment(\.openVenue) private var openVenue

    var body: some View {
        if let venueId, let openVenue {
            Button { openVenue(venueId) } label: { chip }.buttonStyle(.plain)
        } else {
            chip
        }
    }

    private var chip: some View {
        HStack(spacing: 8) {
            Circle().fill(Palette.acc).frame(width: 7, height: 7)
            Text("Сейчас здесь \(count)").font(Typo.text(13, .bold))
        }
        .foregroundStyle(Color(UIColor(hex: 0xF4F4F1)))
        .padding(.horizontal, 12)
        .frame(height: 34)
        .background(Color(UIColor(hex: 0x0B0B0D)).opacity(0.78), in: Capsule())
    }
}

extension URL: Identifiable {
    public var id: String { absoluteString }
}

/// Видео на весь экран
struct VideoScreen: View {
    let url: URL
    @Environment(\.dismiss) private var dismiss
    @State private var player: AVPlayer?

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black.ignoresSafeArea()
            if let player { VideoPlayer(player: player).ignoresSafeArea() }
            Button { dismiss() } label: {
                Image(systemName: "xmark").font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 44, height: 44).background(.black.opacity(0.4), in: Circle())
            }
            .padding(16)
            .accessibilityLabel("Закрыть")
        }
        .onAppear {
            let p = AVPlayer(url: url)
            player = p
            p.play()
        }
        .onDisappear { player?.pause() }
    }
}


/// Открыть карточку заведения из любого места (ставит MainTabView)
private struct OpenVenueKey: EnvironmentKey {
    static let defaultValue: ((String) -> Void)? = nil
}

extension EnvironmentValues {
    var openVenue: ((String) -> Void)? {
        get { self[OpenVenueKey.self] }
        set { self[OpenVenueKey.self] = newValue }
    }
}
