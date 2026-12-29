import SwiftUI
import UIKit
import AVFoundation

/// Просмотр сторис — по макету Story. Листает владельцев по порядку кружков
struct StoryViewer: View {
    let rings: [StoryRing]
    var onSeen: ([String]) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var ringIndex: Int
    @State private var owner: StoryOwner?
    @State private var item = 0
    @State private var restart = 0
    /// Прогресс считается от времени, а не шагами: полоса рисуется каждый кадр и идёт плавно
    @State private var segStart = Date()
    @State private var segDuration: Double = 5
    @State private var pausedTotal: TimeInterval = 0
    @State private var pauseStart: Date?
    @State private var paused = false
    @State private var liked: Set<String> = []
    @State private var seen: Set<String> = []
    @State private var player: AVPlayer?
    @State private var dragY: CGFloat = 0
    @State private var soon = false
    /// Загруженные владельцы сторис — повторно не грузим, следующего грузим заранее
    @State private var owners: [String: StoryOwner] = [:]
    @State private var confirmDelete = false
    @State private var deleting = false
    @State private var showMenu = false
    @State private var saveNote: String?

    init(rings: [StoryRing], startIndex: Int, onSeen: @escaping ([String]) -> Void) {
        self.rings = rings
        self.onSeen = onSeen
        _ringIndex = State(initialValue: startIndex)
    }

    private var current: StoryItem? {
        guard let owner, owner.items.indices.contains(item) else { return nil }
        return owner.items[item]
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let s = current {
                media(s)
            } else {
                ProgressView().tint(.white)
            }
            LinearGradient(colors: [.black.opacity(0.55), .clear], startPoint: .top, endPoint: .bottom)
                .frame(height: 160).frame(maxHeight: .infinity, alignment: .top).ignoresSafeArea().allowsHitTesting(false)
            LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .top, endPoint: .bottom)
                .frame(height: 200).frame(maxHeight: .infinity, alignment: .bottom).ignoresSafeArea().allowsHitTesting(false)

            tapZones

            VStack(spacing: 0) {
                bars.padding(.horizontal, 10).padding(.top, 8)
                header.padding(.leading, 12).padding(.trailing, 8).padding(.top, 8)
                Spacer()
                if let s = current, (s.overlays ?? []).isEmpty {
                    if let caption = s.caption, !caption.isEmpty {
                        Text(caption)
                            .font(Typo.display(24))
                            .multilineTextAlignment(.center)
                            .shadow(color: .black.opacity(0.5), radius: 12, y: 2)
                            .padding(.horizontal, 24)
                    }
                    if let place = s.place {
                        sticker(place).padding(.top, 28)
                    }
                }
                Spacer()
                bottom.padding(.horizontal, 12).padding(.bottom, 12)
            }
            .foregroundStyle(.white)
        }
        .offset(y: dragY)
        .gesture(
            DragGesture(minimumDistance: 20)
                .onChanged { v in dragY = max(0, v.translation.height); paused = true }
                .onEnded { v in
                    if v.translation.height > 120 { close() } else { withAnimation(.spring(duration: 0.25)) { dragY = 0 }; paused = false }
                }
        )
        .statusBarHidden()
        .onChange(of: paused) { _, on in
            if on {
                if pauseStart == nil { pauseStart = Date() }
            } else if let p = pauseStart {
                pausedTotal += Date().timeIntervalSince(p)
                pauseStart = nil
            }
        }
        .task(id: ringIndex) { await loadOwner() }
        .task(id: "\(ringIndex)-\(item)-\(restart)-\(owner?.author.id ?? "-")") { await run() }
        .onDisappear {
            player?.pause()
            onSeen(Array(seen))
        }
        .alert("Удалить эту историю?", isPresented: $confirmDelete) {
            Button("Удалить", role: .destructive) { Task { await deleteCurrent() } }
            Button("Отмена", role: .cancel) { paused = false; player?.play() }
        } message: {
            Text("Её больше никто не увидит")
        }
        .overlay(alignment: .top) {
            if let saveNote {
                Text(saveNote).font(Typo.text(14, .bold)).foregroundStyle(.white)
                    .padding(.horizontal, 16).frame(height: 40)
                    .background(.black.opacity(0.7), in: Capsule())
                    .padding(.top, 70)
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.2), value: saveNote)
        .alert("Угощения появятся в следующем обновлении", isPresented: $soon) {
            Button("Понятно", role: .cancel) { paused = false }
        }
    }

    // MARK: части

    private func media(_ s: StoryItem) -> some View {
        // под видео — его обложка: пока видео грузится, экран не чёрный
        ZStack {
            Color.clear
                .overlay { RemoteImage(url: s.isVideo ? s.previewUrl : s.url) { Color(UIColor(hex: 0x1A1A1F)) } }
                .clipped()
            if s.isVideo, let player { PlayerLayerView(player: player) }
            // текст и стикер заведения там, где их поставил автор
            if let o = s.overlays, !o.isEmpty { OverlayLayer(overlays: o, place: s.place) }
        }
        .ignoresSafeArea()
        .id(s.id)
    }

    private var tapZones: some View {
        GeometryReader { g in
            HStack(spacing: 0) {
                Color.clear.contentShape(Rectangle()).frame(width: g.size.width * 0.35)
                    .onTapGesture { prev() }
                    .accessibilityLabel("Предыдущая")
                    .accessibilityAddTraits(.isButton)
                Color.clear.contentShape(Rectangle())
                    .onTapGesture { next() }
                    .accessibilityLabel("Следующая")
                    .accessibilityAddTraits(.isButton)
            }
            .onLongPressGesture(minimumDuration: 0.25, maximumDistance: 30) {} onPressingChanged: { pressing in
                paused = pressing
                if pressing { player?.pause() } else { player?.play() }
            }
        }
        .padding(.top, 120)
        .padding(.bottom, 110)
    }

    private var bars: some View {
        HStack(spacing: 4) {
            ForEach(0..<(owner?.items.count ?? 1), id: \.self) { i in
                GeometryReader { g in
                    Capsule().fill(.white.opacity(0.32))
                        .overlay(alignment: .leading) {
                            if i < item {
                                Capsule().fill(.white)
                            } else if i == item {
                                TimelineView(.animation) { ctx in
                                    Capsule().fill(.white).frame(width: g.size.width * progress(at: ctx.date))
                                }
                            }
                        }
                }
                .frame(height: 3)
            }
        }
    }

    private var header: some View {
        HStack(spacing: 10) {
            if let a = owner?.author ?? rings[safe: ringIndex]?.author {
                Avatar(name: a.name, url: a.avatarUrl, size: 36, venue: a.isVenue)
                VStack(alignment: .leading, spacing: 0) {
                    Text(a.name).font(Typo.text(14, .bold))
                    if let s = current { Text(Fmt.ago(s.createdAt)).font(Typo.text(12)).opacity(0.8) }
                }
            }
            Spacer()
            if rings[safe: ringIndex]?.mine == true, current != nil {
                Button { paused = true; player?.pause(); showMenu = true } label: {
                    Group {
                        if deleting { ProgressView().tint(.white) } else { Image(systemName: "ellipsis").font(.system(size: 20, weight: .bold)) }
                    }
                    .frame(width: 44, height: 44)
                }
                .disabled(deleting)
                .accessibilityLabel("Действия с историей")
                .popover(isPresented: $showMenu, attachmentAnchor: .point(.bottom), arrowEdge: .top) {
                    storyMenu.presentationCompactAdaptation(.popover)
                }
            }
            Button { close() } label: {
                Image(systemName: "xmark").font(.system(size: 20, weight: .semibold)).frame(width: 44, height: 44)
            }
            .accessibilityLabel("Закрыть")
        }
    }

    /// Меню своей истории — всплывает рядом с «⋯»
    private var storyMenu: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let s = current, let url = URL(string: "https://shot-app.ru/s/\(s.id)") {
                ShareLink(item: url) { menuRow("Поделиться", "square.and.arrow.up") }
                Divider()
                Button { showMenu = false; Task { await saveCurrent() } } label: { menuRow("Сохранить на телефон", "arrow.down.to.line") }
                Divider()
                Button(role: .destructive) {
                    showMenu = false
                    Task { try? await Task.sleep(for: .milliseconds(350)); confirmDelete = true }
                } label: { menuRow("Удалить", "trash", destructive: true) }
            }
        }
        .buttonStyle(.plain)
        .frame(width: 250)
        .onDisappear { if !confirmDelete { paused = false; player?.play() } }
    }

    private func menuRow(_ title: String, _ icon: String, destructive: Bool = false) -> some View {
        HStack {
            Text(title).font(Typo.text(16, .semibold))
            Spacer()
            Image(systemName: icon).font(.system(size: 16, weight: .semibold))
        }
        .foregroundStyle(destructive ? Palette.bad : Palette.text)
        .padding(.horizontal, 16).frame(height: 50)
        .contentShape(Rectangle())
    }

    /// Фото или видео истории — в «Фото»
    private func saveCurrent() async {
        guard let s = current, let url = URL(string: s.url) else { return }
        do {
            try await MediaSaver.save(url: url, video: s.isVideo)
            saveNote = "Сохранено в «Фото»"
        } catch {
            saveNote = error.localizedDescription
        }
        paused = false
        player?.play()
        try? await Task.sleep(for: .seconds(2))
        saveNote = nil
    }

    private func deleteCurrent() async {
        guard let s = current, var o = owner, let r = rings[safe: ringIndex] else { return }
        deleting = true
        defer { deleting = false }
        do {
            let _: EmptyResponse = try await APIClient.shared.delete("app/posts/\(s.id)")
            player?.pause()
            o.items.removeAll { $0.id == s.id }
            if o.items.isEmpty {
                owners[r.id] = nil
                nextRing()
                return
            }
            owners[r.id] = o
            item = min(item, o.items.count - 1)
            owner = o
            restart += 1
            paused = false
        } catch {
            paused = false
            player?.play()
        }
    }

    private func sticker(_ place: FeedPlace) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "mappin").font(.system(size: 13, weight: .heavy))
            Text("\(place.name.uppercased()) · \(place.hereNow) ЗДЕСЬ").font(Typo.text(13, .heavy)).lineLimit(1)
        }
        .foregroundStyle(Color(UIColor(hex: 0x0B0B0D)))
        .padding(.horizontal, 14)
        .frame(height: 38)
        .background(.white, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .shadow(color: .black.opacity(0.35), radius: 10, y: 6)
        .rotationEffect(.degrees(-3))
    }

    private var bottom: some View {
        HStack(spacing: 8) {
            Spacer()
            if let s = current {
                Button { toggleLike(s) } label: {
                    Image(systemName: liked.contains(s.id) ? "heart.fill" : "heart")
                        .font(.system(size: 26, weight: .semibold))
                        .foregroundStyle(liked.contains(s.id) ? Color(UIColor(hex: 0xFF4F6D)) : .white)
                        .frame(width: 46, height: 46)
                        .contentTransition(.symbolEffect(.replace))
                }
                .accessibilityLabel(liked.contains(s.id) ? "Убрать лайк" : "Нравится")
                if let a = owner?.author, !a.isVenue, rings[safe: ringIndex]?.mine != true {
                    Button { paused = true; player?.pause(); soon = true } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "wineglass").font(.system(size: 15, weight: .bold))
                            Text("Угостить").font(Typo.text(14, .heavy))
                        }
                        .foregroundStyle(Palette.onAcc)
                        .padding(.horizontal, 14).frame(height: 46)
                        .background(Palette.acc, in: Capsule())
                    }
                }
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: логика

    private func fetchOwner(_ r: StoryRing) async throws -> StoryOwner {
        if let o = owners[r.id] { return o }
        let o: StoryOwner = try await APIClient.shared.get("app/stories/\(r.author.type)/\(r.author.id)")
        owners[r.id] = o
        ImagePrefetch.load(o.items.map { $0.isVideo ? $0.previewUrl : $0.url })
        return o
    }

    private func loadOwner() async {
        player?.pause()
        player = nil
        guard let r = rings[safe: ringIndex] else { close(); return }
        do {
            let o = try await fetchOwner(r)
            item = 0
            owner = o
            liked = liked.union(o.items.filter(\.liked).map(\.id))
            // следующий кружок — заранее
            if let next = rings[safe: ringIndex + 1] { Task { _ = try? await fetchOwner(next) } }
        } catch {
            nextRing()
        }
    }

    private func elapsed(at now: Date) -> TimeInterval {
        max(0, (pauseStart ?? now).timeIntervalSince(segStart) - pausedTotal)
    }

    private func progress(at now: Date) -> Double {
        guard current != nil else { return 0 }
        return min(1, elapsed(at: now) / segDuration)
    }

    private func run() async {
        // владелец ещё не сменился на новый кружок — ждём его
        guard let s = current, owner?.author.id == rings[safe: ringIndex]?.author.id else { return }
        segStart = Date()
        pausedTotal = 0
        pauseStart = paused ? segStart : nil
        player?.pause()
        if s.isVideo, let u = URL(string: s.url) {
            let p = AVPlayer(url: u)
            p.automaticallyWaitsToMinimizeStalling = false
            player = p
            p.play()
        } else {
            player = nil
        }
        Task { let _: EmptyResponse? = try? await APIClient.shared.post("app/posts/\(s.id)/view") }
        if let owner, item == owner.items.count - 1, let r = rings[safe: ringIndex] { seen.insert(r.id) }

        segDuration = s.isVideo ? Double(max(3, s.durationSec ?? 15)) : 5
        while elapsed(at: Date()) < segDuration {
            try? await Task.sleep(for: .milliseconds(50))
            if Task.isCancelled { return }
        }
        next()
    }

    private func next() {
        guard let owner else { nextRing(); return }
        if item + 1 < owner.items.count { item += 1 } else { nextRing() }
    }

    private func prev() {
        if item > 0 { item -= 1 }
        else if ringIndex > 0 { ringIndex -= 1 }
        else { restart += 1 }
    }

    private func nextRing() {
        if ringIndex + 1 < rings.count { ringIndex += 1 } else { close() }
    }

    private func close() {
        player?.pause()
        dismiss()
    }

    private func toggleLike(_ s: StoryItem) {
        let on = !liked.contains(s.id)
        if on { liked.insert(s.id) } else { liked.remove(s.id) }
        Task {
            do {
                let _: LikeResponse = on ? try await APIClient.shared.post("app/posts/\(s.id)/like") : try await APIClient.shared.delete("app/posts/\(s.id)/like")
            } catch {
                if on { liked.remove(s.id) } else { liked.insert(s.id) }
            }
        }
    }
}

/// Видео без системных кнопок, на весь экран
struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer

    final class PlayerUIView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }

    func makeUIView(context: Context) -> PlayerUIView {
        let v = PlayerUIView()
        v.playerLayer.videoGravity = .resizeAspectFill
        v.playerLayer.player = player
        return v
    }

    func updateUIView(_ uiView: PlayerUIView, context: Context) {
        uiView.playerLayer.player = player
    }
}

extension Array {
    subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
