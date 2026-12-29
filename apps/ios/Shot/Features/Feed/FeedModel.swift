import Foundation
import SwiftUI

/// Лента: вкладки «Популярное» и «Подписки», сторис, друзья в барах
@MainActor
final class FeedModel: ObservableObject {
    enum Tab: String { case popular, following }

    @Published var tab: Tab = .popular
    @Published var posts: [FeedPost] = []
    @Published var rings: [StoryRing] = []
    @Published var friends: FriendsOut?
    @Published var loading = false
    @Published var loaded = false
    @Published var error: String?

    private var cursor: String?
    private var hasMore = true
    private var loadingMore = false
    private let api = APIClient.shared
    private var observers: [NSObjectProtocol] = []

    init() {
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: .postChanged, object: nil, queue: .main) { [weak self] n in
            guard let p = n.object as? FeedPost else { return }
            Task { @MainActor in self?.replace(p) }
        })
        observers.append(nc.addObserver(forName: .postDeleted, object: nil, queue: .main) { [weak self] n in
            guard let id = n.object as? String else { return }
            Task { @MainActor in self?.posts.removeAll { $0.id == id } }
        })
        observers.append(nc.addObserver(forName: .postCreated, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in await self?.refresh() }
        })
    }

    deinit { for o in observers { NotificationCenter.default.removeObserver(o) } }

    func select(_ t: Tab) {
        guard t != tab else { return }
        tab = t
        posts = []
        loaded = false
        Task { await loadPage(reset: true) }
    }

    func refresh() async {
        async let page: Void = loadPage(reset: true)
        async let stories: Void = loadRings()
        async let out: Void = loadFriends()
        _ = await (page, stories, out)
    }

    func loadRings() async {
        if let r: [StoryRing] = try? await api.get("app/stories") { rings = r }
    }

    func loadFriends() async {
        var q: [String: String] = [:]
        if let l = await LocationOnce.shared.current() {
            q = ["lat": String(l.coordinate.latitude), "lng": String(l.coordinate.longitude)]
        }
        if let f: FriendsOut = try? await api.get("app/feed/friends-out", query: q) { friends = f }
    }

    func loadPage(reset: Bool) async {
        if reset { cursor = nil; hasMore = true }
        guard hasMore, !loadingMore else { return }
        loadingMore = true
        if reset { loading = true }
        defer { loadingMore = false; loading = false; loaded = true }
        let requested = tab
        var q = ["tab": requested.rawValue]
        if let cursor { q["cursor"] = cursor }
        do {
            let page: FeedPage = try await api.get("app/feed", query: q)
            guard requested == tab else { return }
            if reset { posts = page.items } else {
                let known = Set(posts.map(\.id))
                posts += page.items.filter { !known.contains($0.id) }
            }
            cursor = page.nextCursor
            hasMore = page.nextCursor != nil
        } catch is CancellationError {
            return
        } catch {
            self.error = error.localizedDescription
        }
    }

    func onAppear(_ post: FeedPost) {
        guard let i = posts.firstIndex(where: { $0.id == post.id }), i >= posts.count - 4 else { return }
        Task { await loadPage(reset: false) }
    }

    func replace(_ p: FeedPost) {
        if let i = posts.firstIndex(where: { $0.id == p.id }) { posts[i] = p }
    }

    func markSeen(_ ringID: String) {
        if let i = rings.firstIndex(where: { $0.id == ringID }) { rings[i].seen = true }
    }
}

/// Действия с публикацией — общие для ленты и экрана публикации
enum PostActions {
    @MainActor
    static func toggleLike(_ post: FeedPost) async throws -> FeedPost {
        var p = post
        p.liked.toggle()
        p.likes += p.liked ? 1 : -1
        NotificationCenter.default.post(name: .postChanged, object: p)
        do {
            let r: LikeResponse = p.liked ? try await APIClient.shared.post("app/posts/\(p.id)/like") : try await APIClient.shared.delete("app/posts/\(p.id)/like")
            p.liked = r.liked
            p.likes = r.likes
            NotificationCenter.default.post(name: .postChanged, object: p)
            return p
        } catch {
            NotificationCenter.default.post(name: .postChanged, object: post)
            throw error
        }
    }

    @MainActor
    static func toggleSave(_ post: FeedPost) async throws -> FeedPost {
        var p = post
        p.saved.toggle()
        NotificationCenter.default.post(name: .postChanged, object: p)
        do {
            let _: SaveResponse = p.saved ? try await APIClient.shared.post("app/posts/\(p.id)/save") : try await APIClient.shared.delete("app/posts/\(p.id)/save")
            return p
        } catch {
            NotificationCenter.default.post(name: .postChanged, object: post)
            throw error
        }
    }

    @MainActor
    static func remove(_ post: FeedPost) async throws {
        let _: EmptyResponse = try await APIClient.shared.delete("app/posts/\(post.id)")
        NotificationCenter.default.post(name: .postDeleted, object: post.id)
    }
}
