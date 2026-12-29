import Foundation

enum VenueKind: String, Codable, CaseIterable {
    case bar, club, pub
    var title: String {
        switch self {
        case .bar: "Бары"
        case .club: "Клубы"
        case .pub: "Пабы"
        }
    }
}

enum VenueSort: String, CaseIterable {
    case popular, rating, near, friends
    var title: String {
        switch self {
        case .popular: "Популярные"
        case .rating: "По рейтингу"
        case .near: "Рядом"
        case .friends: "Где друзья"
        }
    }
}

struct MapVenue: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    let logoUrl: String?
    let kind: VenueKind
    let format: String?
    let area: String?
    let lat: Double?
    let lng: Double?
    var distanceM: Int?
    let open: Bool
    let till: String?
    var hereNow: Int
    let capacity: Int
    var hot: Bool
    let rating: Double?
    let reviews: Int
    let friendsHere: Int
    let pro: Bool

    /// «Коктейльный бар · 400 м · до 06:00»
    var meta: String {
        [format, distanceM.map(Fmt.distance), open ? till.map { "до \($0)" } : "закрыто"].compactMap { $0 }.joined(separator: " · ")
    }
    var hereLabel: String { hot ? "\(hereNow) из \(capacity)" : "\(hereNow) здесь" }
}

struct MapVenuesResponse: Decodable {
    let items: [MapVenue]
}

struct HerePerson: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    let age: Int?
    let avatarUrl: String?
    let level: Int
    let friend: Bool
    let since: String
    var title: String { age.map { "\(name), \($0)" } ?? name }
    /// «друг» или «с 22:10»
    var note: String {
        if friend { return "друг" }
        guard let d = Fmt.date(since) else { return "" }
        return "с " + d.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits))
    }
}

struct HereNowResponse: Decodable {
    struct V: Decodable { let id: String; let name: String; let hereNow: Int }
    let venue: V
    let people: [HerePerson]
    let hidden: Int
}

struct VenueEventBrief: Codable, Hashable {
    let id: String
    let title: String
    let startsAt: String
    let more: Int
}

struct VenueDetail: Decodable {
    let id: String
    let name: String
    let logoUrl: String?
    let kind: VenueKind
    let format: String?
    let area: String?
    let lat: Double?
    let lng: Double?
    let distanceM: Int?
    let open: Bool
    let till: String?
    var hereNow: Int
    let capacity: Int
    var hot: Bool
    let rating: Double?
    let reviews: Int
    let friendsHere: Int
    let pro: Bool
    let address: String
    let description: String?
    let coverUrl: String?
    let photos: [String]
    let avgCheck: String?
    let ageLimit: Int
    let features: [String]
    let entranceHint: String?
    let hours: [DayHours]
    let phone: String?
    let website: String?
    let telegram: String?
    let instagram: String?
    let vk: String?
    var following: Bool
    let here: [HerePerson]
    let hidden: Int
    let event: VenueEventBrief?
    let posts: [FeedPost]
    let story: StoryRing?
    let menu: [VenueMenuItem]
}

struct DayHours: Decodable, Hashable {
    let open: Bool
    let from: String
    let to: String
}

struct VenueMenuItem: Decodable, Hashable, Identifiable {
    let id: String
    let title: String
    let category: String
    let price: Int
    let volume: String?
    let description: String?
    let photoUrl: String?
    let giftable: Bool

    static let categories: [(String, String)] = [("cocktail", "Коктейли"), ("shot", "Шоты"), ("soft", "Б/а"), ("wine", "Пиво и вино")]
    var priceText: String { "\((price / 100).formatted(.number.grouping(.automatic))) ₽" }
}

extension Fmt {
    /// 8.7 → «8,7»
    static func rating(_ r: Double) -> String { String(format: "%.1f", r).replacingOccurrences(of: ".", with: ",") }
}

struct LivePresenceItem: Decodable {
    let id: String
    let hereNow: Int
    let hot: Bool
}

struct LiveEvent: Decodable {
    let type: String
    let items: [LivePresenceItem]?
}
