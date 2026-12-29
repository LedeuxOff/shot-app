import SwiftUI

/// Переходы поверх вкладок
enum Route: Hashable {
    case post(FeedPost)
    case venue(String)
    case hereNow(String, String)
    case soon(String)
}

@MainActor
final class Router: ObservableObject {
    @Published var path = NavigationPath()
}

/// Главный экран: вкладки по макету — Лента, Карта, «+», Сообщения, Профиль
struct MainTabView: View {
    enum Tab { case feed, map, chats, profile }

    @StateObject private var router = Router()
    @State private var tab: Tab = .feed
    @State private var create: CreateMode?
    @StateObject private var mapModel = MapModel()

    var body: some View {
        NavigationStack(path: $router.path) {
            ZStack {
                // вкладки живут всё время — лента не теряет прокрутку при переключении
                FeedView(onCreate: { create = $0 }, onOpenMap: { mapModel.friends = true; tab = .map })
                    .opacity(tab == .feed ? 1 : 0)
                    .allowsHitTesting(tab == .feed)
                // карта тоже живёт всё время — не теряет положение и выдачу
                MapTab(model: mapModel, active: tab == .map)
                    .opacity(tab == .map ? 1 : 0)
                    .allowsHitTesting(tab == .map)
                if tab == .chats { Placeholder(title: "Сообщения", text: "Переписки появятся позже") }
                if tab == .profile { ProfileTab() }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // контент прокручивается под стеклянной панелью
            .safeAreaInset(edge: .bottom, spacing: 0) { Color.clear.frame(height: 78) }
            .overlay(alignment: .bottom) {
                GlassTabBar(tab: $tab, onCreate: { create = .post }, onReselectFeed: { router.path = NavigationPath() })
                    .padding(.horizontal, 14)
                    .padding(.bottom, -12)
            }
            .background(Palette.bg.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: Route.self) { route in
                switch route {
                case .post(let p): PostDetailView(post: p)
                case .venue(let id): VenueView(id: id)
                case .hereNow(let id, let name): HereNowView(venueId: id, venueName: name)
                case .soon(let title): Placeholder(title: title, text: "Этот раздел появится в следующих обновлениях")
                        .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
                }
            }
        }
        .environmentObject(router)
        .environment(\.openVenue, { [router] id in router.path.append(Route.venue(id)) })
        .tint(Palette.accInk)
        .fullScreenCover(item: $create) { CreateFlow(mode: $0) }
    }
}

/// Стеклянная панель навигации: капсула, которая обтекает кнопку «+» сверху и снизу
struct GlassTabBar: View {
    @Binding var tab: MainTabView.Tab
    var onCreate: () -> Void
    var onReselectFeed: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Namespace private var ns

    var body: some View {
        let dark = scheme == .dark
        ZStack {
            TabBarShape().fill(dark ? Color.black.opacity(0.45) : Color.black.opacity(0.18))
                .blur(radius: 12).offset(y: 12)
            TabBarShape().fill(.ultraThinMaterial)
            TabBarShape().fill(dark ? Color(UIColor(hex: 0x1E1E24)).opacity(0.35) : Color.white.opacity(0.45))
            TabBarShape().stroke(dark ? Color.white.opacity(0.12) : Color.white.opacity(0.9), lineWidth: 1)
            HStack(spacing: 0) {
                item(.feed, "square.split.1x2", "Лента")
                item(.map, "mappin.and.ellipse", "Карта")
                Color.clear.frame(width: 90)
                item(.chats, "bubble.right", "Сообщения")
                item(.profile, "person", "Профиль")
            }
            .padding(6)
            .frame(height: 64)
            Button(action: onCreate) {
                Image(systemName: "plus")
                    .font(.system(size: 24, weight: .bold))
                    .foregroundStyle(dark ? Palette.acc : Color(UIColor(hex: 0x3D5500)))
                    .frame(width: 68, height: 68)
                    .background(.ultraThinMaterial, in: Circle())
                    .background(Palette.acc.opacity(dark ? 0.16 : 0.42), in: Circle())
                    .overlay(Circle().stroke(dark ? Palette.acc.opacity(0.42) : Color.white.opacity(0.85), lineWidth: 1))
                    .shadow(color: .black.opacity(dark ? 0.45 : 0.12), radius: 12, y: 8)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Создать")
        }
        .frame(height: 84)
    }

    private func item(_ t: MainTabView.Tab, _ icon: String, _ label: String) -> some View {
        let on = tab == t
        return Button {
            if on, t == .feed { onReselectFeed() }
            // обводка «переплывает» к новой вкладке
            withAnimation(.spring(response: 0.42, dampingFraction: 0.74)) { tab = t }
        } label: {
            Image(systemName: on && t != .map ? "\(icon).fill" : icon)
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(on ? Palette.accInk : Palette.faint)
                .symbolEffect(.bounce.down, value: on)
                .frame(maxWidth: .infinity, minHeight: 52)
                .background {
                    if on {
                        Capsule()
                            .fill(Palette.accInk.opacity(0.13))
                            .overlay(Capsule().stroke(Palette.accInk.opacity(0.28)))
                            .matchedGeometryEffect(id: "activeTab", in: ns)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Капсула 64 pt с круглым выступом 84 pt по центру и плавными переходами
struct TabBarShape: Shape {
    func path(in rect: CGRect) -> Path {
        let w = rect.width, cx = rect.midX, top: CGFloat = 10, bottom: CGFloat = 74, r: CGFloat = 32, R: CGFloat = 42, f: CGFloat = 10
        let fx: CGFloat = 30.66, a1 = Angle.degrees(53.87), a2 = Angle.degrees(126.13)
        var p = Path()
        p.move(to: CGPoint(x: r, y: top))
        p.addArc(center: CGPoint(x: cx - fx, y: top - f), radius: f, startAngle: .degrees(90), endAngle: a1, clockwise: true)
        p.addArc(center: CGPoint(x: cx, y: 42), radius: R, startAngle: -a2, endAngle: -a1, clockwise: false)
        p.addArc(center: CGPoint(x: cx + fx, y: top - f), radius: f, startAngle: a2, endAngle: .degrees(90), clockwise: true)
        p.addArc(center: CGPoint(x: w - r, y: 42), radius: r, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
        p.addArc(center: CGPoint(x: cx + fx, y: bottom + f), radius: f, startAngle: .degrees(-90), endAngle: -a2, clockwise: true)
        p.addArc(center: CGPoint(x: cx, y: 42), radius: R, startAngle: a1, endAngle: a2, clockwise: false)
        p.addArc(center: CGPoint(x: cx - fx, y: bottom + f), radius: f, startAngle: -a1, endAngle: .degrees(-90), clockwise: true)
        p.addArc(center: CGPoint(x: r, y: 42), radius: r, startAngle: .degrees(90), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        return p
    }
}

struct Placeholder: View {
    let title: String
    let text: String
    var body: some View {
        VStack(spacing: 12) {
            Text(title).font(Typo.display(24))
            Text(text).font(Typo.text(15)).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.bg.ignoresSafeArea())
    }
}

private struct ProfileTab: View {
    @EnvironmentObject private var session: Session

    var body: some View {
        VStack(spacing: 16) {
            Avatar(name: session.me?.name ?? "?", url: session.me?.avatarUrl, size: 104)
            Text(session.me?.name ?? "").font(Typo.display(24))
            if let me = session.me {
                HStack(spacing: 10) {
                    LevelBadge(level: me.level, size: 44)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Уровень \(me.level) · \(LevelBadge.tier(me.level).name)").font(Typo.text(15, .bold))
                        Text("\(me.age) \(Fmt.plural(me.age, "год", "года", "лет"))").font(Typo.text(13)).foregroundStyle(Palette.muted)
                    }
                }
            }
            GhostButton { Task { await session.signOut() } } label: { Text("Выйти").foregroundStyle(Palette.bad) }
                .padding(.top, 24)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.bg.ignoresSafeArea())
    }
}
