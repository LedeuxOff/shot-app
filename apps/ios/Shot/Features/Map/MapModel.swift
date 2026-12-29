import CoreLocation
import Foundation

/// Карта и список заведений: фильтры, сортировка, выбранное заведение
@MainActor
final class MapModel: ObservableObject {
    @Published private(set) var items: [MapVenue] = []
    @Published var query = ""
    @Published var kind: VenueKind? { didSet { reload() } }
    @Published var hot = false { didSet { reload() } }
    @Published var friends = false { didSet { reload() } }
    @Published var sort: VenueSort = .popular { didSet { reload() } }
    @Published var selectedID: String?
    /// Список показывает все заведения системы, карта — вокруг видимой области
    @Published var listMode = false { didSet { if listMode != oldValue { reload() } } }
    @Published private(set) var loading = false
    @Published var error: String?
    @Published private(set) var me: CLLocation?

    /// Откуда грузили последний раз — догружаем, когда карту увели далеко
    private var center: CLLocationCoordinate2D?
    private var task: Task<Void, Never>?
    private var searchTask: Task<Void, Never>?
    private let live = LivePresence()
    /// Вкладка на экране — держим живой поток
    private var liveOn = false

    var selected: MapVenue? { items.first { $0.id == selectedID } ?? items.first }
    var filtersOn: Bool { kind != nil || hot || friends }

    func start() async {
        await LocationOnce.shared.requestAccess()
        me = await LocationOnce.shared.current()
        if center == nil { center = me?.coordinate }
        await load()
    }

    func reload() {
        task?.cancel()
        task = Task { await load() }
    }

    func searchChanged() {
        searchTask?.cancel()
        searchTask = Task {
            try? await Task.sleep(for: .milliseconds(350))
            guard !Task.isCancelled else { return }
            await load()
        }
    }

    /// Карту передвинули: если ушли дальше 3 км от прошлой выдачи — грузим вокруг нового центра
    func cameraMoved(to c: CLLocationCoordinate2D) {
        guard let old = center else { center = c; reload(); return }
        let d = CLLocation(latitude: old.latitude, longitude: old.longitude).distance(from: CLLocation(latitude: c.latitude, longitude: c.longitude))
        guard d > 3000 else { return }
        center = c
        reload()
    }

    func load() async {
        var q: [String: String] = ["sort": sort.rawValue]
        if let c = center { q["lat"] = String(c.latitude); q["lng"] = String(c.longitude) }
        let text = query.trimmingCharacters(in: .whitespaces)
        if !text.isEmpty { q["q"] = text }
        if let kind { q["kind"] = kind.rawValue }
        if hot { q["hot"] = "1" }
        if friends { q["friends"] = "1" }
        if listMode {
            q["all"] = "1"
            // в списке расстояние и сортировка «рядом» — от гостя
            if let me { q["lat"] = String(me.coordinate.latitude); q["lng"] = String(me.coordinate.longitude) }
        }
        loading = true
        defer { loading = false }
        do {
            let r: MapVenuesResponse = try await APIClient.shared.get("app/venues", query: q)
            guard !Task.isCancelled else { return }
            var list = r.items
            // расстояние — от гостя, а не от центра карты
            if let me {
                for i in list.indices {
                    if let lat = list[i].lat, let lng = list[i].lng {
                        list[i].distanceM = Int(me.distance(from: CLLocation(latitude: lat, longitude: lng)))
                    }
                }
                if sort == .near { list.sort { ($0.distanceM ?? .max) < ($1.distanceM ?? .max) } }
            }
            items = list
            watchLive()
            if let s = selectedID, !list.contains(where: { $0.id == s }) { selectedID = nil }
            error = nil
        } catch is CancellationError {
        } catch let e as URLError where e.code == .cancelled {
        } catch {
            self.error = error.localizedDescription
        }
    }

    func setLive(_ on: Bool) {
        liveOn = on
        if on { watchLive() } else { live.stop() }
    }

    private func watchLive() {
        guard liveOn else { return }
        live.watch(items.map(\.id)) { [weak self] updates in self?.apply(updates) }
    }

    private func apply(_ updates: [LivePresenceItem]) {
        for u in updates {
            guard let i = items.firstIndex(where: { $0.id == u.id }) else { continue }
            if items[i].hereNow != u.hereNow || items[i].hot != u.hot {
                items[i].hereNow = u.hereNow
                items[i].hot = u.hot
            }
        }
    }

    func locateMe() async {
        await LocationOnce.shared.requestAccess()
        me = await LocationOnce.shared.current()
    }
}
