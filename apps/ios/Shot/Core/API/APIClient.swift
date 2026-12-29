import Foundation

struct APIError: LocalizedError {
    let status: Int
    let message: String
    let code: String?
    var errorDescription: String? { message }
}

/// HTTP-клиент: JSON, Bearer-токен, обновление токена при 401 (один запрос на всех)
actor APIClient {
    static let shared = APIClient()

    let baseURL: URL = {
        let s = Bundle.main.object(forInfoDictionaryKey: "ShotAPIURL") as? String ?? "http://localhost:3000/api/v1"
        return URL(string: s)!
    }()

    private var tokens: AppTokens?
    private var refreshing: Task<AppTokens, Error>?
    /// Сессию разлогинило (refresh не прошёл) — RootView вернёт на вход
    nonisolated static let loggedOut = Notification.Name("shot.loggedOut")

    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()
    /// Модель и версия iOS — для списка устройств в настройках (без UIKit: актор не на главном потоке)
    private let deviceName: String = {
        var sys = utsname()
        uname(&sys)
        let model = withUnsafeBytes(of: &sys.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        let v = ProcessInfo.processInfo.operatingSystemVersion
        return "iOS \(v.majorVersion).\(v.minorVersion) · \(model)"
    }()

    init() {
        if let data = Keychain.load("tokens") { tokens = try? JSONDecoder().decode(AppTokens.self, from: data) }
    }

    var isAuthorized: Bool { tokens != nil }

    func setTokens(_ t: AppTokens?) {
        tokens = t
        if let t, let data = try? encoder.encode(t) { Keychain.save(data, for: "tokens") } else { Keychain.delete("tokens") }
    }

    var refreshToken: String? { tokens?.refreshToken }

    // MARK: запросы

    func get<T: Decodable>(_ path: String, query: [String: String] = [:]) async throws -> T {
        try await send(path, method: "GET", query: query, body: Optional<Empty>.none)
    }

    func post<T: Decodable, B: Encodable>(_ path: String, _ body: B) async throws -> T {
        try await send(path, method: "POST", body: body)
    }

    func post<T: Decodable>(_ path: String) async throws -> T {
        try await send(path, method: "POST", body: Optional<Empty>.none)
    }

    func put<T: Decodable, B: Encodable>(_ path: String, _ body: B) async throws -> T {
        try await send(path, method: "PUT", body: body)
    }

    func delete<T: Decodable>(_ path: String) async throws -> T {
        try await send(path, method: "DELETE", body: Optional<Empty>.none)
    }

    private struct Empty: Encodable {}

    private func send<T: Decodable, B: Encodable>(_ path: String, method: String, query: [String: String] = [:], body: B?, retry: Bool = true) async throws -> T {
        var comps = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { comps.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var req = URLRequest(url: comps.url!)
        req.httpMethod = method
        req.timeoutInterval = 20
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(deviceName, forHTTPHeaderField: "X-Device")
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try encoder.encode(body)
        }
        if let t = tokens { req.setValue("Bearer \(t.accessToken)", forHTTPHeaderField: "Authorization") }

        let (data, resp): (Data, URLResponse)
        do {
            (data, resp) = try await URLSession.shared.data(for: req)
        } catch {
            // запрос отменён (ушли с экрана, обновили ленту) — это не ошибка сети
            if (error as? URLError)?.code == .cancelled || error is CancellationError { throw CancellationError() }
            throw APIError(status: 0, message: "Нет связи с сервером. Проверьте интернет", code: nil)
        }
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0

        if status == 401, retry, tokens != nil, !path.hasPrefix("app/auth") {
            _ = try await refresh()
            return try await send(path, method: method, query: query, body: body, retry: false)
        }
        guard (200..<300).contains(status) else {
            let e = try? decoder.decode(APIErrorBody.self, from: data)
            throw APIError(status: status, message: e?.message?.first ?? "Что-то пошло не так (\(status))", code: e?.code)
        }
        if T.self == EmptyResponse.self { return EmptyResponse() as! T }
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError(status: status, message: "Не удалось прочитать ответ сервера", code: nil)
        }
    }

    /// Запрос для потока (SSE): тот же адрес и токен, что у обычных запросов
    func streamRequest(_ path: String, query: [String: String] = [:]) -> URLRequest {
        var comps = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { comps.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) } }
        var req = URLRequest(url: comps.url!)
        req.timeoutInterval = 60
        req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        req.setValue(deviceName, forHTTPHeaderField: "X-Device")
        if let t = tokens { req.setValue("Bearer \(t.accessToken)", forHTTPHeaderField: "Authorization") }
        return req
    }

    /// Поток получил 401 — обновить токен
    func refreshForStream() async throws { _ = try await refresh() }

    /// Обновить access-токен; параллельные 401 ждут один и тот же запрос
    private func refresh() async throws -> AppTokens {
        if let refreshing { return try await refreshing.value }
        guard let rt = tokens?.refreshToken else { throw APIError(status: 401, message: "Войдите заново", code: nil) }
        let task = Task<AppTokens, Error> {
            struct B: Encodable { let refreshToken: String }
            var req = URLRequest(url: baseURL.appendingPathComponent("app/auth/refresh"))
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONEncoder().encode(B(refreshToken: rt))
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard (resp as? HTTPURLResponse)?.statusCode == 200 else { throw APIError(status: 401, message: "Сессия истекла — войдите заново", code: nil) }
            return try JSONDecoder().decode(AppTokens.self, from: data)
        }
        refreshing = task
        defer { refreshing = nil }
        do {
            let t = try await task.value
            setTokens(t)
            return t
        } catch {
            setTokens(nil)
            await MainActor.run { NotificationCenter.default.post(name: APIClient.loggedOut, object: nil) }
            throw error
        }
    }

    /// Загрузить файл по подписанной ссылке хранилища
    func upload(_ data: Data, to url: String, contentType: String) async throws {
        guard let u = URL(string: url) else { throw APIError(status: 0, message: "Неверная ссылка загрузки", code: nil) }
        var req = URLRequest(url: u)
        req.httpMethod = "PUT"
        req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        let (_, resp) = try await URLSession.shared.upload(for: req, from: data)
        guard let code = (resp as? HTTPURLResponse)?.statusCode, (200..<300).contains(code) else {
            throw APIError(status: 0, message: "Не удалось загрузить файл — проверьте интернет", code: nil)
        }
    }

    /// Загрузить большой файл (видео) с диска, не читая его в память
    func upload(file: URL, to url: String, contentType: String) async throws {
        guard let u = URL(string: url) else { throw APIError(status: 0, message: "Неверная ссылка загрузки", code: nil) }
        var req = URLRequest(url: u)
        req.httpMethod = "PUT"
        req.timeoutInterval = 300
        req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        let resp: URLResponse
        do {
            (_, resp) = try await URLSession.shared.upload(for: req, fromFile: file)
        } catch {
            throw APIError(status: 0, message: "Не удалось загрузить видео — проверьте интернет", code: nil)
        }
        guard let code = (resp as? HTTPURLResponse)?.statusCode, (200..<300).contains(code) else {
            throw APIError(status: 0, message: "Не удалось загрузить видео", code: nil)
        }
    }
}

struct EmptyResponse: Decodable {}
