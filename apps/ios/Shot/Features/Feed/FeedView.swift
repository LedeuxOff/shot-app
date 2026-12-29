import SwiftUI

/// Лента — по макету Feed
struct FeedView: View {
    @StateObject private var model = FeedModel()
    @EnvironmentObject private var router: Router
    /// Открыть экран публикации: пост или сторис
    var onCreate: (CreateMode) -> Void
    var onOpenMap: () -> Void

    @State private var story: StoryStart?

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    tabs
                    storiesRow
                    if let f = model.friends, f.count > 0 { friendsCard(f) }
                    content
                }
                .padding(.bottom, 24)
            }
            .refreshable { await Task { await model.refresh() }.value }
        }
        .shotScreen()
        .errorBanner($model.error)
        .task { if !model.loaded { await model.refresh() } }
        .fullScreenCover(item: $story, onDismiss: { Task { await model.loadRings() } }) { s in
            StoryViewer(rings: s.rings, startIndex: s.index) { seen in seen.forEach(model.markSeen) }
        }
    }

    private var header: some View {
        HStack {
            Text("Shot").font(Typo.display(24)).tracking(-0.5)
            Spacer()
            Button { router.path.append(Route.soon("Поиск людей")) } label: {
                Image(systemName: "magnifyingglass").font(.system(size: 20, weight: .semibold)).frame(width: 44, height: 44)
            }
            .accessibilityLabel("Поиск людей")
            Button { router.path.append(Route.soon("Уведомления")) } label: {
                Image(systemName: "bell").font(.system(size: 20, weight: .semibold)).frame(width: 44, height: 44)
            }
            .accessibilityLabel("Уведомления")
        }
        .foregroundStyle(Palette.text)
        .padding(.leading, 20)
        .padding(.trailing, 8)
        .padding(.top, 4)
    }

    private var tabs: some View {
        HStack(spacing: 22) {
            tabButton("Популярное", .popular)
            tabButton("Подписки", .following)
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
    }

    private func tabButton(_ title: String, _ t: FeedModel.Tab) -> some View {
        let on = model.tab == t
        return Button { withAnimation(.easeOut(duration: 0.15)) { model.select(t) } } label: {
            Text(title)
                .font(Typo.display(17, on ? .bold : .medium))
                .foregroundStyle(on ? Palette.text : Palette.faint)
                .frame(height: 36)
                .overlay(alignment: .bottom) { Rectangle().fill(on ? Palette.acc : .clear).frame(height: 2) }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: сторис

    private var storiesRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(alignment: .top, spacing: 14) {
                if let i = model.rings.firstIndex(where: \.mine) {
                    ringView(model.rings[i], label: "Твоя") { open(i) }
                        .overlay(alignment: .topTrailing) {
                            Button { onCreate(.story) } label: {
                                Image(systemName: "plus").font(.system(size: 11, weight: .heavy)).foregroundStyle(Palette.onAcc)
                                    .frame(width: 22, height: 22).background(Palette.acc, in: Circle())
                                    .overlay(Circle().stroke(Palette.bg, lineWidth: 2))
                            }
                            .offset(x: 2, y: 44)
                            .accessibilityLabel("Добавить сторис")
                        }
                } else {
                    Button { onCreate(.story) } label: {
                        VStack(spacing: 6) {
                            Image(systemName: "plus").font(.system(size: 20, weight: .bold)).foregroundStyle(Palette.accInk)
                                .frame(width: 64, height: 64)
                                .background(Palette.panel, in: Circle())
                                .overlay(Circle().strokeBorder(Palette.line, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])))
                            Text("Твоя").font(Typo.text(12)).foregroundStyle(Palette.soft)
                        }
                        .frame(width: 64)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Добавить сторис")
                }
                ForEach(Array(model.rings.enumerated()), id: \.element.id) { i, r in
                    if !r.mine { ringView(r, label: r.author.name) { open(i) } }
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.top, 14)
    }

    private func ringView(_ r: StoryRing, label: String, action: @escaping () -> Void) -> some View {
        let radius: CGFloat = r.author.isVenue ? 20 : 32
        return Button(action: action) {
            VStack(spacing: 6) {
                Avatar(name: r.author.name, url: r.author.avatarUrl, size: r.seen ? 54 : 52, venue: r.author.isVenue)
                    .frame(width: 64, height: 64)
                    .overlay(
                        RoundedRectangle(cornerRadius: radius, style: .continuous)
                            .strokeBorder(r.seen ? Palette.line : Palette.acc, lineWidth: r.seen ? 1.5 : 2)
                    )
                Text(label)
                    .font(Typo.text(12, r.seen ? .regular : .semibold))
                    .foregroundStyle(r.seen ? Palette.soft : Palette.text)
                    .lineLimit(1)
            }
            .frame(width: 64)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Сторис: \(r.author.name)")
    }

    private func open(_ index: Int) {
        story = StoryStart(rings: model.rings, index: index)
    }

    // MARK: друзья в барах

    private func friendsCard(_ f: FriendsOut) -> some View {
        Button(action: onOpenMap) {
            HStack(spacing: 12) {
                HStack(spacing: -10) {
                    ForEach(f.friends.prefix(3)) { fr in
                        Avatar(name: fr.name, url: fr.avatarUrl, size: 30)
                            .overlay(Circle().stroke(Palette.panel, lineWidth: 2))
                    }
                }
                (Text("\(f.count) \(Fmt.plural(f.count, "друг", "друга", "друзей"))").fontWeight(.bold)
                    + Text(" сейчас в барах")
                    + Text(f.nearestM.map { " · ближайший в \(Fmt.distance($0))" } ?? "").foregroundColor(Palette.muted))
                    .font(Typo.text(14))
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Palette.muted)
            }
            .foregroundStyle(Palette.text)
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.line))
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 20)
        .padding(.top, 16)
    }

    // MARK: публикации

    @ViewBuilder
    private var content: some View {
        if model.posts.isEmpty {
            if model.loading || !model.loaded {
                ProgressView().tint(Palette.muted).frame(maxWidth: .infinity).padding(.top, 80)
            } else {
                empty
            }
        } else {
            ForEach(model.posts) { p in
                PostCard(post: p, onOpen: { router.path.append(Route.post(p)) }, onError: { model.error = $0 })
                    .padding(.top, 18)
                    .onAppear { model.onAppear(p) }
            }
        }
    }

    private var empty: some View {
        VStack(spacing: 12) {
            Image(systemName: model.tab == .following ? "person.2" : "sparkles")
                .font(.system(size: 34, weight: .semibold))
                .foregroundStyle(Palette.accInk)
            Text(model.tab == .following ? "Здесь будут публикации тех, на кого ты подписан" : "Пока тихо")
                .font(Typo.display(17))
                .multilineTextAlignment(.center)
            Text(model.tab == .following ? "Подписывайся на заведения и друзей — их посты появятся в этой вкладке" : "Опубликуй первым — фото из бара или сторис")
                .font(Typo.text(14))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
            if model.tab == .popular {
                Button { onCreate(.post) } label: {
                    Text("Новый пост").font(Typo.text(15, .bold)).foregroundStyle(Palette.onAcc)
                        .padding(.horizontal, 22).frame(height: 46)
                        .background(Palette.acc, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
                .padding(.top, 6)
            }
        }
        .padding(.horizontal, 36)
        .padding(.top, 60)
        .frame(maxWidth: .infinity)
    }
}

struct StoryStart: Identifiable {
    let id = UUID()
    let rings: [StoryRing]
    let index: Int
}
