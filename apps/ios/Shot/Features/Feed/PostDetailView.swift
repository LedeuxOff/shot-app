import SwiftUI
import UIKit

/// Публикация и комментарии — по макету Post
struct PostDetailView: View {
    @State var post: FeedPost
    @Environment(\.dismiss) private var dismiss

    @State private var comments: [FeedComment] = []
    @State private var loading = true
    @State private var draft = ""
    @State private var replyTo: FeedComment?
    @State private var sending = false
    @State private var error: String?
    @State private var page = 0
    @State private var playing: URL?
    @State private var soon = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    PostHeader(post: post).padding(.horizontal, 16).padding(.top, 12)
                    media.padding(.horizontal, 16).padding(.top, 10)
                    actions.padding(.horizontal, 8).padding(.top, 6)
                    if let caption = post.caption, !caption.isEmpty {
                        (Text(post.author.name).fontWeight(.bold) + Text(" ") + Text(caption))
                            .font(Typo.text(14)).lineSpacing(3)
                            .padding(.horizontal, 16)
                    }
                    Divider().overlay(Palette.line).padding(.top, 12)
                    commentsList.padding(.horizontal, 16).padding(.top, 6)
                }
                .padding(.bottom, 16)
            }
            .scrollDismissesKeyboard(.interactively)
            inputBar
        }
        .shotScreen()
        .navigationTitle("Публикация")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Palette.bg, for: .navigationBar)
        .errorBanner($error)
        .task { await load() }
        .onReceive(NotificationCenter.default.publisher(for: .postChanged)) { n in
            if let p = n.object as? FeedPost, p.id == post.id { post = p }
        }
        .fullScreenCover(item: $playing) { VideoScreen(url: $0) }
        .alert("Угощения появятся в следующем обновлении", isPresented: $soon) { Button("Понятно", role: .cancel) {} }
    }

    private var media: some View {
        ZStack(alignment: .bottomLeading) {
            if post.media.count > 1 {
                TabView(selection: $page) {
                    ForEach(Array(post.media.enumerated()), id: \.offset) { i, m in MediaTile(media: m, duration: nil).tag(i) }
                }
                .tabViewStyle(.page(indexDisplayMode: .automatic))
            } else if let m = post.media.first {
                MediaTile(media: m, duration: post.durationSec)
                    .onTapGesture { if m.isVideo, let u = URL(string: m.url) { playing = u } }
            }
            if let place = post.place, place.hereNow > 0 { HereNowChip(count: place.hereNow, venueId: place.id).padding(12) }
        }
        .frame(height: 240)
        .frame(maxWidth: .infinity)
        .background(Palette.panel)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Palette.line))
    }

    private var actions: some View {
        HStack(spacing: 0) {
            Button {
                Task { do { post = try await PostActions.toggleLike(post) } catch { self.error = error.localizedDescription } }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: post.liked ? "heart.fill" : "heart").font(.system(size: 21, weight: .semibold))
                    Text("\(post.likes)").font(Typo.text(14, .bold))
                }
                .foregroundStyle(post.liked ? Color(UIColor(hex: 0xFF4F6D)) : Palette.text)
                .frame(height: 44).padding(.horizontal, 8)
            }
            .accessibilityLabel(post.liked ? "Убрать лайк" : "Нравится")
            HStack(spacing: 6) {
                Image(systemName: "bubble.right").font(.system(size: 20, weight: .semibold))
                Text("\(post.comments)").font(Typo.text(14, .bold))
            }
            .frame(height: 44).padding(.horizontal, 8)
            .accessibilityElement(children: .combine)
            Spacer()
            if !post.author.isVenue && !post.mine {
                Button { soon = true } label: {
                    Text("Угостить").font(Typo.text(13, .heavy)).foregroundStyle(Palette.onAcc)
                        .padding(.horizontal, 12).frame(height: 34)
                        .background(Palette.acc, in: Capsule())
                }
            }
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var commentsList: some View {
        if loading {
            ProgressView().tint(Palette.muted).frame(maxWidth: .infinity).padding(.top, 24)
        } else if comments.isEmpty {
            Text("Комментариев пока нет — напиши первым")
                .font(Typo.text(14)).foregroundStyle(Palette.muted)
                .frame(maxWidth: .infinity).padding(.top, 24)
        } else {
            ForEach(comments) { c in commentRow(c) }
        }
    }

    private func commentRow(_ c: FeedComment) -> some View {
        let reply = c.parentId != nil
        return HStack(alignment: .top, spacing: 10) {
            Avatar(name: c.author.name, url: c.author.avatarUrl, size: reply ? 26 : 32)
            VStack(alignment: .leading, spacing: 3) {
                (Text(c.author.name).fontWeight(.bold) + Text(" ") + Text(c.text))
                    .font(Typo.text(14)).lineSpacing(2)
                HStack(spacing: 6) {
                    Text(Fmt.ago(c.createdAt))
                    Text("·")
                    Button("ответить") { startReply(c) }.buttonStyle(.plain)
                }
                .font(Typo.text(12)).foregroundStyle(Palette.faint)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 8)
        .padding(.leading, reply ? 42 : 0)
        .contextMenu {
            Button { startReply(c) } label: { Label("Ответить", systemImage: "arrowshape.turn.up.left") }
            Button { UIPasteboard.general.string = c.text } label: { Label("Скопировать", systemImage: "doc.on.doc") }
            if c.mine || post.mine {
                Button(role: .destructive) { Task { await removeComment(c) } } label: { Label("Удалить", systemImage: "trash") }
            }
        }
    }

    private var inputBar: some View {
        VStack(spacing: 0) {
            if let r = replyTo {
                HStack {
                    Text("Ответ \(r.author.name)").font(Typo.text(12, .semibold)).foregroundStyle(Palette.muted)
                    Spacer()
                    Button { replyTo = nil } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Palette.muted).frame(width: 32, height: 28) }
                        .accessibilityLabel("Отменить ответ")
                }
                .padding(.horizontal, 20).padding(.top, 6)
            }
            HStack(spacing: 8) {
                TextField("Комментарий…", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .font(Typo.text(15))
                    .focused($focused)
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    .background(Palette.panel, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Palette.line))
                    .accessibilityLabel("Комментарий")
                Button { Task { await send() } } label: {
                    ZStack {
                        if sending { ProgressView().tint(Palette.onAcc) } else { Image(systemName: "arrow.up").font(.system(size: 17, weight: .bold)) }
                    }
                    .foregroundStyle(Palette.onAcc)
                    .frame(width: 44, height: 44)
                    .background(Palette.acc, in: Circle())
                    .opacity(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.45 : 1)
                }
                .disabled(sending || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityLabel("Отправить")
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
        }
        .background(Palette.bg)
        .overlay(alignment: .top) { Rectangle().fill(Palette.line).frame(height: 1) }
    }

    private func startReply(_ c: FeedComment) {
        replyTo = c
        if !draft.hasPrefix("@") { draft = "@\(c.author.name) " + draft }
        focused = true
    }

    private func load() async {
        do {
            async let p: FeedPost = APIClient.shared.get("app/posts/\(post.id)")
            async let c: PostComments = APIClient.shared.get("app/posts/\(post.id)/comments")
            let (fresh, list) = try await (p, c)
            post = fresh
            comments = list.items
        } catch let e as APIError where e.status == 404 {
            error = e.message
            try? await Task.sleep(for: .seconds(1.2))
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
        loading = false
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        struct B: Encodable { let text: String; let parentId: String? }
        sending = true
        defer { sending = false }
        do {
            let c: FeedComment = try await APIClient.shared.post("app/posts/\(post.id)/comments", B(text: text, parentId: replyTo?.id))
            insert(c)
            draft = ""
            replyTo = nil
            post.comments += 1
            NotificationCenter.default.post(name: .postChanged, object: post)
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Ответ — в конец своей ветки, новый комментарий — в конец списка
    private func insert(_ c: FeedComment) {
        guard let parent = c.parentId, let i = comments.firstIndex(where: { $0.id == parent }) else { comments.append(c); return }
        var j = i + 1
        while j < comments.count, comments[j].parentId == parent { j += 1 }
        comments.insert(c, at: j)
    }

    private func removeComment(_ c: FeedComment) async {
        do {
            let _: EmptyResponse = try await APIClient.shared.delete("app/comments/\(c.id)")
            let removed = comments.filter { $0.id == c.id || $0.parentId == c.id }.count
            comments.removeAll { $0.id == c.id || $0.parentId == c.id }
            post.comments = max(0, post.comments - removed)
            NotificationCenter.default.post(name: .postChanged, object: post)
        } catch {
            self.error = error.localizedDescription
        }
    }
}
