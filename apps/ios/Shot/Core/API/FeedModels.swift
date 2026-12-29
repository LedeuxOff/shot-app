import Foundation

// Модели ленты — зеркало packages/shared/src/app-feed.ts

struct FeedAuthor: Codable, Hashable {
    let type: String
    let id: String
    let name: String
    let avatarUrl: String?
    var isVenue: Bool { type == "venue" }
}

struct FeedMedia: Codable, Hashable {
    let type: String
    let url: String
    let previewUrl: String?
    var isVideo: Bool { type == "video" }
}

struct FeedPlace: Codable, Hashable {
    let id: String
    let name: String
    let hereNow: Int
}

struct FeedPost: Codable, Hashable, Identifiable {
    let id: String
    let author: FeedAuthor
    let place: FeedPlace?
    let area: String?
    let media: [FeedMedia]
    let durationSec: Int?
    let caption: String?
    var likes: Int
    var comments: Int
    var liked: Bool
    var saved: Bool
    let mine: Bool
    let createdAt: String

    var shareURL: URL { URL(string: "https://shot-app.ru/p/\(id)")! }
}

struct FeedPage: Decodable {
    let items: [FeedPost]
    let nextCursor: String?
}

struct StoryRing: Decodable, Identifiable, Hashable {
    let author: FeedAuthor
    let count: Int
    var seen: Bool
    let mine: Bool
    let lastAt: String
    var id: String { "\(author.type):\(author.id)" }
}

struct StoryItem: Decodable, Identifiable, Hashable {
    let id: String
    let type: String
    let url: String
    let previewUrl: String?
    let durationSec: Int?
    let caption: String?
    let place: FeedPlace?
    let overlays: [StoryOverlay]?
    var liked: Bool
    let createdAt: String
    var isVideo: Bool { type == "video" }
}

/// Слой поверх сторис: текст или стикер заведения. x, y — центр в долях экрана; w, size — доли ширины
struct StoryOverlay: Codable, Hashable, Identifiable {
    var id = UUID()
    var type: String
    var text: String?
    var x: Double
    var y: Double
    var w: Double?
    var rot: Double
    var size: Double?
    var color: String?
    var style: String?
    var align: String?
    var scale: Double?

    enum CodingKeys: String, CodingKey { case type, text, x, y, w, rot, size, color, style, align, scale }

    var isText: Bool { type == "text" }

    static func newText() -> StoryOverlay {
        StoryOverlay(type: "text", text: "", x: 0.5, y: 0.4, w: 0.8, rot: 0, size: 0.075, color: "#FFFFFF", style: "bold", align: "center")
    }

    static func place() -> StoryOverlay {
        StoryOverlay(type: "place", x: 0.5, y: 0.66, rot: -4, scale: 1)
    }
}

struct StoryOwner: Decodable {
    let author: FeedAuthor
    var items: [StoryItem]
}

struct FriendsOut: Decodable {
    struct Friend: Decodable, Identifiable, Hashable {
        let id: String
        let name: String
        let avatarUrl: String?
    }
    let count: Int
    let friends: [Friend]
    let nearestM: Int?
}

struct FeedComment: Decodable, Identifiable, Hashable {
    struct Author: Decodable, Hashable {
        let id: String
        let name: String
        let avatarUrl: String?
    }
    let id: String
    let author: Author
    let text: String
    let parentId: String?
    let mine: Bool
    let createdAt: String
}

struct PostComments: Decodable {
    let items: [FeedComment]
    let total: Int
}

struct ComposeInfo: Decodable {
    let place: FeedPlace?
}

struct LikeResponse: Decodable {
    let liked: Bool
    let likes: Int
}

struct SaveResponse: Decodable {
    let saved: Bool
}

struct CreatedID: Decodable {
    let id: String
}

extension Notification.Name {
    /// Публикация изменилась (лайк, комментарий, удаление) — object: FeedPost или id (String) при удалении
    static let postChanged = Notification.Name("shot.postChanged")
    static let postDeleted = Notification.Name("shot.postDeleted")
    /// Вышла новая публикация или сторис
    static let postCreated = Notification.Name("shot.postCreated")
}

/// Заведение в выборе места для публикации
struct VenueOption: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let logoUrl: String?
    let meta: String
    let distanceM: Int?
    let hereNow: Int

    var place: FeedPlace { FeedPlace(id: id, name: name, hereNow: hereNow) }
}

struct PlacesResponse: Decodable {
    let here: VenueOption?
    let items: [VenueOption]
}
