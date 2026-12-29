import MapKit
import SwiftUI

/// Вкладка «Карта»: карта или список заведений под стеклянной шапкой
struct MapTab: View {
    @ObservedObject var model: MapModel
    /// Вкладка открыта: геопозицию спрашиваем только тогда
    var active = true
    @Environment(\.openVenue) private var openVenue
    @State private var mode: Mode = .map
    @State private var camera: MapCameraPosition = .userLocation(fallback: .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: 55.7558, longitude: 37.6173), latitudinalMeters: 6000, longitudinalMeters: 6000)))
    @State private var started = false
    @FocusState private var searching: Bool
    @Environment(\.scenePhase) private var scene

    enum Mode { case map, list }

    var body: some View {
        ZStack(alignment: .top) {
            if mode == .map { map } else { list }
            MapHeader(model: model, mode: $mode, searching: $searching, onLocate: locate)
                .padding(.horizontal, 16)
                .padding(.top, 6)
        }
        .overlay(alignment: .bottom) {
            if mode == .map, let v = model.selected, !searching {
                VenueRow(v: v) { openVenue?(v.id) }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 12)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .id(v.id)
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: model.selectedID)
        .onChange(of: mode) { model.listMode = mode == .list }
        .onChange(of: active, initial: true) { model.setLive(active && scene == .active) }
        .onChange(of: scene) { model.setLive(active && scene == .active) }
        .task(id: active) {
            guard active, !started else { return }
            started = true
            await model.start()
        }
        .errorBanner($model.error)
    }

    // MARK: карта

    private var map: some View {
        Map(position: $camera) {
            UserAnnotation()
            ForEach(model.items.filter { $0.lat != nil && $0.lng != nil }) { v in
                Annotation(v.name, coordinate: CLLocationCoordinate2D(latitude: v.lat ?? 0, longitude: v.lng ?? 0), anchor: .bottom) {
                    VenuePin(v: v, on: v.id == model.selected?.id)
                        .onTapGesture { model.selectedID = v.id }
                }
                .annotationTitles(.hidden)
            }
        }
        .mapStyle(.standard(pointsOfInterest: .excludingAll))
        .onMapCameraChange(frequency: .onEnd) { model.cameraMoved(to: $0.region.center) }
        .ignoresSafeArea()
    }

    private func locate() {
        Task {
            await model.locateMe()
            withAnimation { camera = .userLocation(fallback: camera) }
        }
    }

    // MARK: список

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: 10) {
                if model.items.isEmpty && !model.loading {
                    VStack(spacing: 8) {
                        Text(model.filtersOn || !model.query.isEmpty ? "Ничего не нашлось" : "Рядом пока нет заведений")
                            .font(Typo.text(16, .bold))
                        if model.filtersOn {
                            Text("Попробуй убрать фильтры").font(Typo.text(14)).foregroundStyle(Palette.muted)
                        }
                    }
                    .padding(.top, 60)
                }
                ForEach(model.items) { v in
                    VenueRow(v: v) { openVenue?(v.id) }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 170)
            .padding(.bottom, 20)
        }
        .scrollDismissesKeyboard(.immediately)
        .refreshable { await model.load() }
    }
}

// MARK: стеклянная шапка

private struct MapHeader: View {
    @ObservedObject var model: MapModel
    @Binding var mode: MapTab.Mode
    var searching: FocusState<Bool>.Binding
    var onLocate: () -> Void
    @Namespace private var ns

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                toggle
                Spacer(minLength: 0)
                if mode == .map {
                    Button(action: onLocate) {
                        Image(systemName: "location.fill").font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(Palette.text)
                            .frame(width: 44, height: 44)
                            .glass(Circle())
                    }
                    .accessibilityLabel("Где я")
                }
            }
            HStack(spacing: 10) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Palette.muted)
                    TextField("Бар, клуб, паб", text: $model.query)
                        .font(Typo.text(15))
                        .focused(searching)
                        .submitLabel(.search)
                        .onChange(of: model.query) { model.searchChanged() }
                    if !model.query.isEmpty {
                        Button { model.query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.muted) }
                            .accessibilityLabel("Очистить")
                    }
                }
                .padding(.horizontal, 14)
                .frame(height: 44)
                .glass(Capsule())
                Menu {
                    Picker("Сортировка", selection: $model.sort) {
                        ForEach(VenueSort.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                } label: {
                    Image(systemName: "arrow.up.arrow.down").font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Palette.text)
                        .frame(width: 44, height: 44)
                        .glass(Circle())
                }
                .accessibilityLabel("Сортировка: \(model.sort.title)")
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    chip(on: model.hot, { model.hot.toggle() }) {
                        HStack(spacing: 5) { FlameView(size: 11); Text("HOT") }
                    }
                    ForEach(VenueKind.allCases, id: \.self) { k in
                        chip(on: model.kind == k, { model.kind = model.kind == k ? nil : k }) { Text(k.title) }
                    }
                    chip(on: model.friends, { model.friends.toggle() }) { Text("Друзья там") }
                }
                .padding(.vertical, 2)
            }
            .scrollClipDisabled()
        }
    }

    private var toggle: some View {
        HStack(spacing: 0) {
            seg(.map, "Карта", "map")
            seg(.list, "Список", "list.bullet")
        }
        .padding(4)
        .glass(Capsule())
    }

    private func seg(_ m: MapTab.Mode, _ title: String, _ icon: String) -> some View {
        Button {
            withAnimation(.spring(response: 0.38, dampingFraction: 0.78)) { mode = m }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: icon).font(.system(size: 13, weight: .bold))
                Text(title).font(Typo.text(14, .bold))
            }
            .foregroundStyle(mode == m ? Palette.accInk : Palette.text)
            .padding(.horizontal, 14)
            .frame(height: 36)
            .background {
                if mode == m {
                    Capsule().fill(Palette.accInk.opacity(0.18))
                        .overlay(Capsule().stroke(Palette.accInk.opacity(0.5), lineWidth: 1))
                        .matchedGeometryEffect(id: "seg", in: ns)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(mode == m ? .isSelected : [])
    }

    private func chip<L: View>(on: Bool, _ action: @escaping () -> Void, @ViewBuilder label: () -> L) -> some View {
        Button(action: action) {
            label()
                .font(Typo.text(13, .bold))
                .foregroundStyle(on ? Palette.accInk : Palette.text)
                .padding(.horizontal, 14)
                .frame(height: 36)
                .glass(Capsule(), tint: on ? Palette.accInk : nil, tintOpacity: 0.16, stroke: on ? Palette.accInk.opacity(0.5) : nil)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

// MARK: пин и карточка

/// Пин на карте: число гостей; HOT — с огнём, PRO — с «сонаром»
struct VenuePin: View {
    let v: MapVenue
    let on: Bool
    @Environment(\.accessibilityReduceMotion) private var reduce

    private var shape: UnevenRoundedRectangle {
        UnevenRoundedRectangle(topLeadingRadius: 17, bottomLeadingRadius: 4, bottomTrailingRadius: 17, topTrailingRadius: 17, style: .continuous)
    }

    var body: some View {
        HStack(spacing: 4) {
            if v.hot { FlameView(size: 12) }
            Text("\(v.hereNow)").font(Typo.text(13, .heavy)).monospacedDigit()
        }
        .foregroundStyle(v.hot ? HotColor.text : on ? Palette.accInk : Palette.text)
        .padding(.horizontal, 10)
        .frame(minWidth: 40, minHeight: 34)
        .glass(shape, tint: v.hot ? HotColor.base : on ? Palette.accInk : nil, tintOpacity: v.hot ? 0.26 : 0.2,
               stroke: v.hot ? HotColor.base.opacity(0.6) : on ? Palette.accInk.opacity(0.6) : nil)
        .background {
            if v.pro && !reduce { Sonar(color: Palette.accInk) }
        }
        .shadow(color: on ? Palette.accInk.opacity(0.35) : .black.opacity(0.25), radius: on ? 10 : 6, y: 3)
        .scaleEffect(on ? 1.12 : 1, anchor: .bottom)
        .animation(.spring(response: 0.3, dampingFraction: 0.7), value: on)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(v.name)\(v.hot ? ", HOT" : ""), здесь \(v.hereNow)")
        .accessibilityAddTraits(.isButton)
    }
}

private struct Sonar: View {
    let color: Color
    @State private var go = false
    var body: some View {
        Capsule()
            .stroke(color.opacity(go ? 0 : 0.7), lineWidth: 2)
            .scaleEffect(go ? 1.6 : 1)
            .onAppear { withAnimation(.easeOut(duration: 1.8).repeatForever(autoreverses: false)) { go = true } }
            .allowsHitTesting(false)
    }
}

/// Карточка заведения в списке и под картой
struct VenueRow: View {
    let v: MapVenue
    var onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            HStack(spacing: 12) {
                Avatar(name: v.name, url: v.logoUrl, size: 52, venue: true)
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(v.name).font(Typo.text(16, .bold)).lineLimit(1)
                        if v.pro { ProBadge() }
                        if v.hot { HotBadge() }
                    }
                    Text(v.meta).font(Typo.text(13)).foregroundStyle(Palette.muted).lineLimit(1)
                    HStack(spacing: 8) {
                        HStack(spacing: 6) {
                            GlassDot(color: v.hot ? HotColor.text : Palette.accInk)
                            Text(v.hereLabel)
                        }
                        .foregroundStyle(v.hot ? HotColor.text : Palette.accInk)
                        if v.friendsHere > 0 {
                            Text("друзей: \(v.friendsHere)").foregroundStyle(Palette.text)
                        }
                    }
                    .font(Typo.text(13, .bold))
                }
                Spacer(minLength: 0)
                VStack(spacing: 3) {
                    RatingBox(rating: v.rating)
                    Text("\(v.reviews) отз.").font(Typo.text(11)).foregroundStyle(Palette.faint)
                }
            }
            .foregroundStyle(Palette.text)
            .padding(12)
            .glass(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .modifier(ProBorder(on: v.pro, radius: 20))
            .shadow(color: .black.opacity(0.18), radius: 14, y: 6)
        }
        .buttonStyle(.plain)
    }
}
