import Foundation

/// Живые числа гостей: держит поток SSE /app/venues/live и переподключается при обрыве
@MainActor
final class LivePresence {
    private var task: Task<Void, Never>?
    private var ids: [String] = []

    private static let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 60 // сервер шлёт ping каждые 20 с
        c.timeoutIntervalForResource = 24 * 3600
        return URLSession(configuration: c)
    }()

    /// Следить за этими заведениями; тот же набор — ничего не делает
    func watch(_ ids: [String], onUpdate: @escaping @MainActor ([LivePresenceItem]) -> Void) {
        let ids = Array(ids.prefix(200))
        guard ids != self.ids || task == nil else { return }
        stop()
        self.ids = ids
        guard !ids.isEmpty else { return }
        task = Task { [weak self] in
            var delay: UInt64 = 1
            while !Task.isCancelled, self != nil {
                do {
                    try await Self.run(ids: ids, onUpdate: onUpdate)
                    delay = 1
                } catch is CancellationError {
                    return
                } catch {
                    if (error as? URLError)?.code == .cancelled { return }
                }
                try? await Task.sleep(nanoseconds: delay * 1_000_000_000)
                delay = min(delay * 2, 30)
            }
        }
    }

    func stop() {
        task?.cancel()
        task = nil
        ids = []
    }

    private static func run(ids: [String], onUpdate: @escaping @MainActor ([LivePresenceItem]) -> Void) async throws {
        var retried = false
        while true {
            let req = await APIClient.shared.streamRequest("app/venues/live", query: ["ids": ids.joined(separator: ",")])
            let (bytes, resp) = try await session.bytes(for: req)
            let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401, !retried {
                retried = true
                try await APIClient.shared.refreshForStream()
                continue
            }
            guard status == 200 else { throw URLError(.badServerResponse) }
            let decoder = JSONDecoder()
            for try await line in bytes.lines {
                guard line.hasPrefix("data:") else { continue }
                let json = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
                guard let e = try? decoder.decode(LiveEvent.self, from: Data(json.utf8)), e.type == "presence", let items = e.items, !items.isEmpty else { continue }
                await onUpdate(items)
            }
            return
        }
    }
}
