import SwiftUI

/// «Сейчас здесь»: кто отметился в заведении. Друзья — сверху
struct HereNowView: View {
    let venueId: String
    let venueName: String
    @EnvironmentObject private var router: Router
    @State private var data: HereNowResponse?
    @State private var tab: Tab = .all
    @State private var error: String?
    /// Себе не пишем и себя не угощаем
    @EnvironmentObject private var session: Session

    enum Tab: String, CaseIterable {
        case all = "Все", friends = "Друзья"
    }

    private var people: [HerePerson] {
        let p = data?.people ?? []
        return tab == .friends ? p.filter(\.friend) : p
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Сейчас здесь").font(Typo.display(26))
                    if let d = data {
                        Text("\(d.venue.name) · \(d.venue.hereNow) \(Fmt.plural(d.venue.hereNow, "человек", "человека", "человек"))")
                            .font(Typo.text(14)).foregroundStyle(Palette.muted)
                    }
                }
                tabs
                LazyVStack(spacing: 8) {
                    ForEach(people) { p in personRow(p) }
                }
                if data != nil && people.isEmpty {
                    Text(tab == .friends ? "Друзей здесь сейчас нет" : "В списке пока никого")
                        .font(Typo.text(14)).foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity).padding(.top, 30)
                }
                if let h = data?.hidden, h > 0, tab == .all {
                    Text("Ещё \(h) \(Fmt.plural(h, "человек", "человека", "человек")) \(h == 1 ? "отметился" : "отметились") скрытно — их не видно в списке, угостить их нельзя.")
                        .font(Typo.text(13)).foregroundStyle(Palette.muted)
                        .padding(14)
                        .glass(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .background(Palette.bg.ignoresSafeArea())
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Palette.bg, for: .navigationBar)
        .refreshable { await load() }
        .task { if data == nil { await load() } }
        .errorBanner($error)
    }

    private func load() async {
        do { data = try await APIClient.shared.get("app/venues/\(venueId)/here") }
        catch is CancellationError {}
        catch { self.error = error.localizedDescription }
    }

    private var tabs: some View {
        HStack(spacing: 8) {
            ForEach(Tab.allCases, id: \.self) { t in
                let on = tab == t
                let n = t == .friends ? (data?.people.filter(\.friend).count ?? 0) : (data?.people.count ?? 0)
                Button { withAnimation(.snappy) { tab = t } } label: {
                    Text("\(t.rawValue) \(n)")
                        .font(Typo.text(13, .bold))
                        .foregroundStyle(on ? Palette.accInk : Palette.text)
                        .padding(.horizontal, 14).frame(height: 36)
                        .glass(Capsule(), tint: on ? Palette.accInk : nil, tintOpacity: 0.16, stroke: on ? Palette.accInk.opacity(0.5) : nil)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    private func personRow(_ p: HerePerson) -> some View {
        HStack(spacing: 12) {
            Avatar(name: p.name, url: p.avatarUrl, size: 48)
                .overlay { if p.friend { Circle().stroke(Palette.acc, lineWidth: 2) } }
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(p.title).font(Typo.text(15, .bold)).lineLimit(1)
                    LevelBadge(level: p.level, size: 20)
                }
                Text(p.friend ? "друг · \(p.note == "друг" ? sinceText(p) : p.note)" : p.note)
                    .font(Typo.text(13)).foregroundStyle(p.friend ? Palette.accInk : Palette.muted).lineLimit(1)
            }
            Spacer(minLength: 0)
            if p.id != session.me?.id {
                iconButton("bubble.left", "Написать: \(p.name)", accent: false) { router.path.append(Route.soon("Сообщения")) }
                iconButton("gift", "Угостить: \(p.name)", accent: true) { router.path.append(Route.soon("Угощения")) }
            }
        }
        .padding(12)
        .glass(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func iconButton(_ icon: String, _ label: String, accent: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 16, weight: .semibold))
                .foregroundStyle(accent ? Palette.accInk : Palette.text)
                .frame(width: 38, height: 38)
                .glass(RoundedRectangle(cornerRadius: 12, style: .continuous), tint: accent ? Palette.accInk : nil, tintOpacity: 0.16, stroke: accent ? Palette.accInk.opacity(0.5) : nil)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private func sinceText(_ p: HerePerson) -> String {
        guard let d = Fmt.date(p.since) else { return "" }
        return "с " + d.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits))
    }
}
