import SwiftUI

/// «Где ты?» — выбор заведения для публикации, по макету CreatePlace
struct PlacePicker: View {
    let selected: FeedPlace?
    var onPick: (FeedPlace) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var query = ""
    @State private var here: VenueOption?
    @State private var items: [VenueOption] = []
    @State private var loading = true
    @State private var picked: String?
    @FocusState private var searchFocused: Bool

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Где ты?").font(Typo.display(20))
                Spacer()
                Button("Готово") { dismiss() }.font(Typo.text(15, .bold)).foregroundStyle(Palette.accInk)
            }
            .padding(.horizontal, 20).padding(.top, 22)

            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(Palette.faint)
                TextField("Найти заведение", text: $query)
                    .font(Typo.text(15))
                    .focused($searchFocused)
                    .submitLabel(.search)
                    .autocorrectionDisabled()
                if !query.isEmpty {
                    Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.faint) }
                        .accessibilityLabel("Очистить поиск")
                }
            }
            .padding(.horizontal, 14).frame(height: 46)
            .background(Palette.bg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Palette.line))
            .padding(.horizontal, 20).padding(.top, 14)

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 2) {
                    if let here, query.isEmpty {
                        section("Ты отмечен здесь")
                        row(here)
                    }
                    if loading && items.isEmpty {
                        ProgressView().tint(Palette.muted).frame(maxWidth: .infinity).padding(.top, 30)
                    } else if items.isEmpty && here == nil {
                        Text(query.isEmpty ? "Рядом пока нет заведений" : "Ничего не нашли — попробуй другое название")
                            .font(Typo.text(14)).foregroundStyle(Palette.muted)
                            .frame(maxWidth: .infinity).padding(.top, 30)
                    } else if !items.isEmpty {
                        section(query.isEmpty ? "Рядом" : "Найдено")
                        ForEach(items) { row($0) }
                    }
                    Text("Отметка заведения видна всем, кто увидит публикацию. Отмечать можно любое заведение, не только то, где ты сейчас.")
                        .font(Typo.text(12)).foregroundStyle(Palette.faint).multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity).padding(.horizontal, 20).padding(.vertical, 18)
                }
                .padding(.top, 6)
            }
            .scrollDismissesKeyboard(.immediately)
        }
        .background(Palette.panel)
        .foregroundStyle(Palette.text)
        .onAppear { picked = selected?.id }
        .task(id: query) {
            if !query.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
            guard !Task.isCancelled else { return }
            await load()
        }
    }

    private func section(_ title: String) -> some View {
        Text(title).font(Typo.text(12, .heavy)).foregroundStyle(Palette.muted)
            .padding(.horizontal, 20).padding(.top, 16).padding(.bottom, 6)
    }

    private func row(_ v: VenueOption) -> some View {
        let on = picked == v.id
        return Button {
            picked = v.id
            onPick(v.place)
            // короткая пауза — видно, что выбрано
            Task { try? await Task.sleep(for: .milliseconds(180)); dismiss() }
        } label: {
            HStack(spacing: 12) {
                Avatar(name: v.name, url: v.logoUrl, size: 44, venue: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(v.name).font(Typo.text(15, .bold)).lineLimit(1)
                    (Text([v.meta, v.distanceM.map { Fmt.distance($0) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        + Text(v.hereNow > 0 ? " · " : "")
                        + Text(v.hereNow > 0 ? "\(v.hereNow) здесь" : "").foregroundColor(Palette.accInk).fontWeight(.bold))
                        .font(Typo.text(12)).foregroundStyle(Palette.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
                Circle()
                    .strokeBorder(on ? Palette.accInk : Palette.line, lineWidth: on ? 7 : 2)
                    .frame(width: 22, height: 22)
            }
            .padding(8)
            .background(on ? Palette.accInk.opacity(0.1) : .clear, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .padding(.horizontal, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func load() async {
        loading = true
        defer { loading = false }
        var q: [String: String] = ["q": query.trimmingCharacters(in: .whitespaces)]
        if let l = await LocationOnce.shared.current() {
            q["lat"] = String(l.coordinate.latitude)
            q["lng"] = String(l.coordinate.longitude)
        }
        guard let r: PlacesResponse = try? await APIClient.shared.get("app/venues/places", query: q) else { return }
        here = r.here
        items = r.items
    }
}
