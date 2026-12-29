import MapKit
import SwiftUI
import UIKit

/// Карточка заведения: обложка с историями, «Я здесь», кто сейчас здесь, событие и табы
struct VenueView: View {
    let id: String
    @EnvironmentObject private var router: Router
    @Environment(\.dismiss) private var dismiss
    @State private var v: VenueDetail?
    @State private var error: String?
    @State private var tab: Tab = .posts
    @State private var menuCat: String?
    @State private var story: StoryStart?
    @State private var copied = false
    @State private var live = LivePresence()
    @Environment(\.scenePhase) private var scene
    @Namespace private var ns

    enum Tab: String, CaseIterable {
        case posts = "Публикации", about = "О заведении", contacts = "Контакты", menu = "Меню"
    }

    var body: some View {
        ZStack(alignment: .top) {
            Palette.bg.ignoresSafeArea()
            if let v {
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        cover(v)
                        VStack(alignment: .leading, spacing: 18) {
                            actions
                            hereBlock(v)
                            if let e = v.event { eventCard(e) }
                            tabBar
                            Group {
                                switch tab {
                                case .posts: postsTab(v.posts)
                                case .about: aboutTab(v)
                                case .contacts: contactsTab(v)
                                case .menu: menuTab(v.menu)
                                }
                            }
                            .transition(.opacity)
                        }
                        .padding(.horizontal, 20)
                        .padding(.bottom, 24)
                    }
                }
                .ignoresSafeArea(edges: .top)
                .refreshable { await load() }
            } else if error == nil {
                ProgressView().tint(Palette.accInk).frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            topBar
        }
        .toolbar(.hidden, for: .navigationBar)
        .task { if v == nil { await load() } }
        .onChange(of: scene, initial: true) { watch() }
        .onAppear { if v != nil { watch() } }
        .onDisappear { live.stop() }
        .fullScreenCover(item: $story) { s in
            StoryViewer(rings: s.rings, startIndex: s.index) { _ in Task { await load() } }
        }
        .errorBanner($error)
    }

    /// Число гостей обновляется вживую, пока экран открыт
    private func watch() {
        guard scene == .active else { live.stop(); return }
        live.watch([id]) { items in
            guard let u = items.first(where: { $0.id == id }), v != nil else { return }
            v?.hereNow = u.hereNow
            v?.hot = u.hot
        }
    }

    private func load() async {
        do { v = try await APIClient.shared.get("app/venues/\(id)"); watch() }
        catch is CancellationError {}
        catch { self.error = error.localizedDescription }
    }

    // MARK: шапка

    private var topBar: some View {
        HStack {
            roundButton("chevron.left", "Назад") { dismiss() }
            Spacer()
            if let v {
                ShareLink(item: "\(v.name) — в Shot") {
                    Image(systemName: "square.and.arrow.up").font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 44, height: 44)
                        .glass(Circle(), tint: .black, tintOpacity: 0.35, stroke: .white.opacity(0.18))
                }
                .accessibilityLabel("Поделиться")
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 4)
    }

    private func roundButton(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .glass(Circle(), tint: .black, tintOpacity: 0.35, stroke: .white.opacity(0.18))
        }
        .accessibilityLabel(label)
    }

    private func cover(_ v: VenueDetail) -> some View {
        ZStack(alignment: .bottomLeading) {
            Color.clear.overlay {
                RemoteImage(url: v.coverUrl ?? v.photos.first) { Palette.panel2 }
            }
            .clipped()
            LinearGradient(colors: [.black.opacity(0.35), .clear, .black.opacity(0.75)], startPoint: .top, endPoint: .bottom)
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 6) {
                    Text(v.open ? (v.till.map { "Открыто до \($0)" } ?? "Открыто") : "Сейчас закрыто")
                        .font(Typo.text(12, .semibold))
                        .foregroundStyle(v.open ? Palette.acc : Color.white.opacity(0.8))
                        .padding(.horizontal, 10).frame(height: 24)
                        .glass(Capsule(), tint: .black, tintOpacity: 0.35, stroke: .white.opacity(0.18))
                    if v.pro { ProBadge().environment(\.colorScheme, .dark) }
                    if v.hot { HotBadge().environment(\.colorScheme, .dark) }
                }
                HStack(spacing: 12) {
                    logo(v)
                    Text(v.name).font(Typo.display(30)).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.8)
                }
                HStack(spacing: 10) {
                    Text([v.format, v.area].compactMap { $0 }.joined(separator: " · "))
                        .font(Typo.text(14)).foregroundStyle(Color.white.opacity(0.85)).lineLimit(1)
                    Button { router.path.append(Route.soon("Отзывы")) } label: {
                        HStack(spacing: 5) {
                            Text(v.rating.map(Fmt.rating) ?? "—").font(Typo.display(13))
                            Text("· \(v.reviews) \(Fmt.plural(v.reviews, "отзыв", "отзыва", "отзывов"))").font(Typo.text(13, .semibold))
                        }
                        .foregroundStyle(Palette.acc)
                        .padding(.horizontal, 8).frame(height: 26)
                        .glass(RoundedRectangle(cornerRadius: 8, style: .continuous), tint: Palette.acc, tintOpacity: 0.16, stroke: Palette.acc.opacity(0.45))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(20)
        }
        .frame(height: 320)
        .frame(maxWidth: .infinity)
    }

    /// Логотип; если есть истории — в кольце, по нажатию открываются
    @ViewBuilder
    private func logo(_ v: VenueDetail) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        if let ring = v.story {
            Button { story = StoryStart(rings: [ring], index: 0) } label: {
                Avatar(name: v.name, url: v.logoUrl, size: 50, venue: true)
                    .padding(3)
                    .background(shape.fill(Color.black))
                    .padding(2.5)
                    .background(
                        RoundedRectangle(cornerRadius: 21, style: .continuous)
                            .fill(ring.seen ? AnyShapeStyle(Color.white.opacity(0.35)) : AnyShapeStyle(AngularGradient(colors: [Palette.acc, HotColor.base, Palette.acc], center: .center)))
                    )
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Истории заведения")
        } else {
            Avatar(name: v.name, url: v.logoUrl, size: 56, venue: true)
        }
    }

    // MARK: действия

    private var actions: some View {
        HStack(spacing: 10) {
            Button { router.path.append(Route.soon("Чек-ин")) } label: {
                HStack(spacing: 8) {
                    Image(systemName: "mappin.and.ellipse")
                    Text("Я здесь")
                }
                .font(Typo.text(16, .bold))
                .foregroundStyle(Palette.accInk)
                .frame(maxWidth: .infinity).frame(height: 52)
                .glass(RoundedRectangle(cornerRadius: 16, style: .continuous), tint: Palette.accInk, tintOpacity: 0.16, stroke: Palette.accInk.opacity(0.5))
            }
            square("gift", "Угостить") { router.path.append(Route.soon("Угощения")) }
            square("calendar.badge.plus", "Забронировать стол") { router.path.append(Route.soon("Бронирование")) }
        }
        .buttonStyle(.plain)
    }

    private func square(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 18, weight: .semibold))
                .foregroundStyle(Palette.text)
                .frame(width: 52, height: 52)
                .glass(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .accessibilityLabel(label)
    }

    // MARK: сейчас здесь

    private func hereBlock(_ v: VenueDetail) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                HStack(spacing: 8) {
                    LiveDot()
                    Text("Сейчас здесь · \(v.hereNow)").font(Typo.display(17, .medium))
                }
                Spacer()
                if v.hereNow > 0 {
                    Button("Все") { router.path.append(Route.hereNow(v.id, v.name)) }
                        .font(Typo.text(14, .semibold)).foregroundStyle(Palette.accInk)
                }
            }
            if v.here.isEmpty {
                Text(v.hereNow > 0 ? "Гости отметились скрытно" : "Пока никто не отметился — будь первым")
                    .font(Typo.text(14)).foregroundStyle(Palette.muted)
            } else {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(v.here) { p in
                        VStack(spacing: 4) {
                            Avatar(name: p.name, url: p.avatarUrl, size: 58)
                                .overlay { if p.friend { Circle().stroke(Palette.acc, lineWidth: 2) } }
                            Text(p.title).font(Typo.text(12, .semibold)).lineLimit(1)
                            Text(p.note).font(Typo.text(11)).foregroundStyle(Palette.muted).lineLimit(1)
                        }
                        .frame(width: 62)
                    }
                    let rest = v.hereNow - v.here.count
                    if rest > 0 {
                        Button { router.path.append(Route.hereNow(v.id, v.name)) } label: {
                            VStack(spacing: 4) {
                                Text("+\(rest)").font(Typo.text(15, .semibold)).foregroundStyle(Palette.soft)
                                    .frame(width: 58, height: 58)
                                    .glass(Circle())
                                Text("ещё").font(Typo.text(12, .semibold)).foregroundStyle(Palette.soft)
                            }
                            .frame(width: 62)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    private func eventCard(_ e: VenueEventBrief) -> some View {
        let d = Fmt.date(e.startsAt) ?? Date()
        return Button { router.path.append(Route.soon("События")) } label: {
            HStack(spacing: 14) {
                VStack(spacing: 0) {
                    Text(d.formatted(.dateTime.day())).font(Typo.display(17))
                    Text(d.formatted(.dateTime.month(.abbreviated))).font(Typo.text(11)).foregroundStyle(Palette.muted)
                }
                .frame(width: 48, height: 52)
                .glass(RoundedRectangle(cornerRadius: 12, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Ближайшее событие").font(Typo.text(11, .bold)).foregroundStyle(Palette.accInk)
                    Text(e.title).font(Typo.text(15, .bold)).lineLimit(1)
                    Text(eventWhen(d) + (e.more > 0 ? " · ещё \(e.more) \(Fmt.plural(e.more, "событие", "события", "событий"))" : ""))
                        .font(Typo.text(13)).foregroundStyle(Palette.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(Palette.muted)
            }
            .foregroundStyle(Palette.text)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func eventWhen(_ d: Date) -> String {
        let t = d.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits))
        if Calendar.current.isDateInToday(d) { return "Сегодня с \(t)" }
        if Calendar.current.isDateInTomorrow(d) { return "Завтра с \(t)" }
        return d.formatted(.dateTime.day().month(.wide)) + " с \(t)"
    }

    // MARK: табы

    private var tabBar: some View {
        HStack(spacing: 4) {
            ForEach(Tab.allCases, id: \.self) { t in
                let on = tab == t
                Button {
                    withAnimation(.spring(response: 0.35, dampingFraction: 0.82)) { tab = t }
                } label: {
                    Text(t.rawValue)
                        .font(Typo.text(12.5, .bold))
                        .lineLimit(1).minimumScaleFactor(0.8)
                        .foregroundStyle(on ? Palette.accInk : Palette.text)
                        .frame(maxWidth: .infinity).frame(height: 36)
                        .background {
                            if on {
                                RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Palette.accInk.opacity(0.16))
                                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Palette.accInk.opacity(0.5), lineWidth: 1))
                                    .matchedGeometryEffect(id: "venueTab", in: ns)
                            }
                        }
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(4)
        .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func empty(_ text: String) -> some View {
        Text(text).font(Typo.text(14)).foregroundStyle(Palette.muted)
            .frame(maxWidth: .infinity).padding(.vertical, 30)
    }

    // публикации

    @ViewBuilder
    private func postsTab(_ posts: [FeedPost]) -> some View {
        if posts.isEmpty {
            empty("Публикаций пока нет")
        } else {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 3), spacing: 6) {
                ForEach(posts) { p in
                    Button { router.path.append(Route.post(p)) } label: {
                        ZStack(alignment: .bottomLeading) {
                            Color.clear.overlay {
                                RemoteImage(url: p.media.first.map { $0.isVideo ? ($0.previewUrl ?? $0.url) : $0.url }) { Palette.panel2 }
                            }
                            .clipped()
                            if p.media.first?.isVideo == true {
                                Image(systemName: "play.fill").font(.system(size: 13)).foregroundStyle(.white)
                                    .frame(width: 34, height: 34)
                                    .glass(Circle(), tint: .black, tintOpacity: 0.35, stroke: .white.opacity(0.18))
                                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                                if let s = p.durationSec {
                                    Text(Fmt.duration(s)).font(Typo.text(11, .bold)).foregroundStyle(.white).padding(8)
                                }
                            }
                        }
                        .frame(height: 128)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    // о заведении

    private static let weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]

    private func aboutTab(_ v: VenueDetail) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if let d = v.description, !d.isEmpty {
                Text(d).font(Typo.text(14)).foregroundStyle(Palette.soft).lineSpacing(3)
            }
            HStack(spacing: 8) {
                fact("Сегодня", v.open ? (v.till.map { "до \($0)" } ?? "открыто") : "закрыто", accent: v.open)
                if let c = v.avgCheck, !c.isEmpty { fact("Средний чек", c) }
                fact("Вход", "\(v.ageLimit)+")
            }
            if v.hours.count == 7 {
                label("Часы работы")
                VStack(spacing: 9) {
                    ForEach(0..<7, id: \.self) { i in
                        let h = v.hours[i]
                        let today = i == (Calendar.current.component(.weekday, from: Date()) + 5) % 7
                        HStack {
                            Text(Self.weekdays[i] + (today ? " · сегодня" : ""))
                            Spacer()
                            Text(h.open ? "\(h.from) – \(h.to)" : "выходной")
                        }
                        .font(Typo.text(14, today ? .bold : .regular))
                        .foregroundStyle(today ? Palette.accInk : h.open ? Palette.text : Palette.muted)
                    }
                }
                .padding(.horizontal, 16).padding(.vertical, 14)
                .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
            }
            if !v.features.isEmpty {
                label("Особенности")
                FlowTags(tags: v.features)
            }
        }
    }

    private func label(_ t: String) -> some View {
        Text(t).font(Typo.text(12, .bold)).foregroundStyle(Palette.muted)
    }

    private func fact(_ title: String, _ value: String, accent: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(Typo.text(11)).foregroundStyle(Palette.muted)
            Text(value).font(Typo.text(14, .bold)).foregroundStyle(accent ? Palette.accInk : Palette.text).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .glass(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    // контакты

    private func contactsTab(_ v: VenueDetail) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                if let lat = v.lat, let lng = v.lng {
                    let c = CLLocationCoordinate2D(latitude: lat, longitude: lng)
                    Map(initialPosition: .region(MKCoordinateRegion(center: c, latitudinalMeters: 600, longitudinalMeters: 600)), interactionModes: []) {
                        Marker(v.name, coordinate: c).tint(Palette.acc)
                    }
                    .mapStyle(.standard(pointsOfInterest: .excludingAll))
                    .frame(height: 130)
                    .allowsHitTesting(false)
                }
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 4) {
                        Text(v.address).font(Typo.text(15, .bold))
                        if let m = v.distanceM { Text("· \(Fmt.distance(m))").font(Typo.text(13)).foregroundStyle(Palette.muted) }
                    }
                    if let h = v.entranceHint, !h.isEmpty {
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "door.left.hand.open").foregroundStyle(Palette.muted)
                            Text(h).font(Typo.text(13)).foregroundStyle(Palette.soft)
                        }
                    }
                    HStack(spacing: 8) {
                        if let lat = v.lat, let lng = v.lng, let u = URL(string: "maps://?daddr=\(lat),\(lng)") {
                            Link(destination: u) { pill("arrow.triangle.turn.up.right.diamond", "Маршрут", accent: true) }
                        }
                        Button {
                            UIPasteboard.general.string = v.address
                            copied = true
                            Task { try? await Task.sleep(for: .seconds(1.5)); copied = false }
                        } label: { pill(copied ? "checkmark" : "doc.on.doc", copied ? "Скопировано" : "Адрес", accent: false) }
                        .buttonStyle(.plain)
                    }
                    .padding(.top, 4)
                }
                .padding(14)
            }
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .glass(RoundedRectangle(cornerRadius: 20, style: .continuous))

            let rows = contactRows(v)
            if !rows.isEmpty {
                VStack(spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { i, r in
                        Link(destination: r.url) {
                            HStack(spacing: 12) {
                                Image(systemName: r.icon).font(.system(size: 16, weight: .semibold))
                                    .foregroundStyle(Palette.accInk)
                                    .frame(width: 36, height: 36)
                                    .glass(RoundedRectangle(cornerRadius: 12, style: .continuous), tint: Palette.accInk, tintOpacity: 0.14, stroke: Palette.accInk.opacity(0.45))
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(r.label).font(Typo.text(12)).foregroundStyle(Palette.muted)
                                    Text(r.value).font(Typo.text(15, .bold)).foregroundStyle(Palette.text).lineLimit(1)
                                }
                                Spacer(minLength: 0)
                                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(Palette.muted)
                            }
                            .padding(.horizontal, 14).padding(.vertical, 12)
                        }
                        if i < rows.count - 1 { Divider().overlay(Palette.line).padding(.leading, 62) }
                    }
                }
                .glass(RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
        }
    }

    private struct ContactRow { let icon: String; let label: String; let value: String; let url: URL }

    private func contactRows(_ v: VenueDetail) -> [ContactRow] {
        var r: [ContactRow] = []
        if let p = v.phone, !p.isEmpty, let u = URL(string: "tel:\(p.filter { $0.isNumber || $0 == "+" })") {
            r.append(ContactRow(icon: "phone.fill", label: "Телефон", value: p, url: u))
        }
        if let w = v.website, !w.isEmpty, let u = URL(string: "https://\(w)") {
            r.append(ContactRow(icon: "globe", label: "Сайт", value: w, url: u))
        }
        if let t = v.telegram, let u = URL(string: "https://t.me/\(t)") {
            r.append(ContactRow(icon: "paperplane.fill", label: "Telegram", value: "@\(t)", url: u))
        }
        if let t = v.instagram, let u = URL(string: "https://instagram.com/\(t)") {
            r.append(ContactRow(icon: "camera.fill", label: "Instagram", value: "@\(t)", url: u))
        }
        if let t = v.vk, let u = URL(string: "https://vk.com/\(t)") {
            r.append(ContactRow(icon: "person.2.fill", label: "ВКонтакте", value: "vk.com/\(t)", url: u))
        }
        return r
    }

    private func pill(_ icon: String, _ text: String, accent: Bool) -> some View {
        HStack(spacing: 8) {
            Image(systemName: icon)
            Text(text)
        }
        .font(Typo.text(14, .bold))
        .foregroundStyle(accent ? Palette.accInk : Palette.text)
        .frame(maxWidth: .infinity).frame(height: 44)
        .glass(RoundedRectangle(cornerRadius: 14, style: .continuous), tint: accent ? Palette.accInk : nil, tintOpacity: 0.16, stroke: accent ? Palette.accInk.opacity(0.5) : nil)
    }

    // меню

    @ViewBuilder
    private func menuTab(_ menu: [VenueMenuItem]) -> some View {
        if menu.isEmpty {
            empty("Заведение пока не добавило меню")
        } else {
            let cats = VenueMenuItem.categories.filter { c in menu.contains { $0.category == c.0 } }
            let current = menuCat.flatMap { c in cats.contains { $0.0 == c } ? c : nil } ?? cats.first?.0
            VStack(alignment: .leading, spacing: 10) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(cats, id: \.0) { c in
                            let on = c.0 == current
                            Button { withAnimation(.snappy) { menuCat = c.0 } } label: {
                                Text(c.1).font(Typo.text(13, .bold))
                                    .foregroundStyle(on ? Palette.accInk : Palette.text)
                                    .padding(.horizontal, 14).frame(height: 34)
                                    .glass(Capsule(), tint: on ? Palette.accInk : nil, tintOpacity: 0.16, stroke: on ? Palette.accInk.opacity(0.5) : nil)
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                }
                .scrollClipDisabled()
                ForEach(menu.filter { $0.category == current }) { m in menuRow(m) }
            }
        }
    }

    private func menuRow(_ m: VenueMenuItem) -> some View {
        HStack(spacing: 12) {
            RemoteImage(url: m.photoUrl) { Palette.panel2 }
                .frame(width: 56, height: 56)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                (Text(m.title).font(Typo.text(15, .bold)) + Text(m.volume.map { " · \($0)" } ?? "").font(Typo.text(12)).foregroundColor(Palette.muted))
                    .lineLimit(1)
                if let d = m.description, !d.isEmpty {
                    Text(d).font(Typo.text(13)).foregroundStyle(Palette.muted).lineLimit(1)
                }
                Text(m.priceText).font(Typo.text(14, .bold)).padding(.top, 2)
            }
            Spacer(minLength: 0)
            if m.giftable {
                Button { router.path.append(Route.soon("Угощения")) } label: {
                    Image(systemName: "gift.fill").font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Palette.accInk)
                        .frame(width: 40, height: 40)
                        .glass(Circle(), tint: Palette.accInk, tintOpacity: 0.16, stroke: Palette.accInk.opacity(0.5))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Угостить: \(m.title)")
            }
        }
        .foregroundStyle(Palette.text)
        .padding(10)
        .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

/// Пульсирующая точка «вживую»
struct LiveDot: View {
    @State private var on = false
    @Environment(\.accessibilityReduceMotion) private var reduce
    var body: some View {
        Circle().fill(Palette.accInk).frame(width: 8, height: 8)
            .background(Circle().stroke(Palette.accInk.opacity(on ? 0 : 0.45), lineWidth: 4).scaleEffect(on ? 2.4 : 1))
            .onAppear { if !reduce { withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) { on = true } } }
            .accessibilityHidden(true)
    }
}

/// Теги в несколько строк
struct FlowTags: View {
    let tags: [String]
    var body: some View {
        FlowLayout(spacing: 6) {
            ForEach(tags, id: \.self) { t in
                Text(t).font(Typo.text(13, .semibold))
                    .padding(.horizontal, 12).frame(height: 30)
                    .glass(Capsule())
            }
        }
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 6
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, maxX: CGFloat = 0
        for s in subviews {
            let z = s.sizeThatFits(.unspecified)
            if x > 0 && x + z.width > w { x = 0; y += line + spacing; line = 0 }
            x += z.width + spacing
            line = max(line, z.height)
            maxX = max(maxX, x - spacing)
        }
        return CGSize(width: min(maxX, w), height: y + line)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX, y = b.minY, line: CGFloat = 0
        for s in subviews {
            let z = s.sizeThatFits(.unspecified)
            if x > b.minX && x + z.width > b.maxX { x = b.minX; y += line + spacing; line = 0 }
            s.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(z))
            x += z.width + spacing
            line = max(line, z.height)
        }
    }
}

/// Свайп «назад» работает и на экранах со скрытой навигационной панелью
extension UINavigationController: UIGestureRecognizerDelegate {
    override open func viewDidLoad() {
        super.viewDidLoad()
        interactivePopGestureRecognizer?.delegate = self
    }

    public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        viewControllers.count > 1
    }
}
