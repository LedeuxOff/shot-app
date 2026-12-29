import Foundation
import SwiftUI
import UIKit

/// Данные регистрации, введённые до подтверждения телефона
struct RegisterDraft: Hashable {
    var name: String
    var birthDate: String // ГГГГ-ММ-ДД
    var photo: Data?
}

struct CodeContext: Hashable {
    let challengeId: String
    let phoneMask: String
    let phone: String
    let resendIn: Int
    var appleToken: String?
    var draft: RegisterDraft?
}

enum AuthRoute: Hashable {
    case register(token: String?, phone: String?, name: String?)
    case code(CodeContext)
    case confirmPhone(appleToken: String, name: String?)
}

/// Логика входа: шаги и запросы к /app/auth
@MainActor
final class AuthModel: ObservableObject {
    @Published var path: [AuthRoute] = []
    @Published var error: String?
    @Published var loading = false

    private let api = APIClient.shared

    func sendCode(phone: String, appleToken: String? = nil, draft: RegisterDraft? = nil, replaceTop: Bool = false) async {
        struct B: Encodable { let phone: String; let appleToken: String? }
        loading = true
        defer { loading = false }
        do {
            let r: PhoneResponse = try await api.post("app/auth/phone", B(phone: phone, appleToken: appleToken))
            let ctx = CodeContext(challengeId: r.challengeId, phoneMask: r.phoneMask, phone: phone, resendIn: r.resendIn, appleToken: appleToken, draft: draft)
            if replaceTop, !path.isEmpty { path.removeLast() }
            path.append(.code(ctx))
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Проверить код. Возвращает false, если код неверный (поле очистим)
    func verify(_ ctx: CodeContext, code: String, session: Session) async -> Bool {
        struct B: Encodable { let challengeId: String; let code: String }
        loading = true
        defer { loading = false }
        do {
            let r: AuthStep = try await api.post("app/auth/verify", B(challengeId: ctx.challengeId, code: code))
            if r.status == "ok", let t = r.tokens, let me = r.me {
                await session.signedIn(tokens: t, me: me, isNew: false)
                return true
            }
            guard let token = r.registerToken else { throw APIError(status: 0, message: "Не удалось войти", code: nil) }
            if let draft = ctx.draft {
                await register(token: token, draft: draft, session: session)
            } else {
                path.append(.register(token: token, phone: ctx.phone, name: r.name))
            }
            return true
        } catch {
            self.error = error.localizedDescription
            return false
        }
    }

    func register(token: String, draft: RegisterDraft, session: Session) async {
        struct B: Encodable { let registerToken: String; let name: String; let birthDate: String }
        loading = true
        defer { loading = false }
        do {
            let r: RegisterResponse = try await api.post("app/auth/register", B(registerToken: token, name: draft.name, birthDate: draft.birthDate))
            await api.setTokens(r.tokens)
            var me = r.me
            if let photo = draft.photo { me = (try? await uploadAvatar(photo)) ?? me }
            await session.signedIn(tokens: r.tokens, me: me, isNew: true)
        } catch {
            self.error = error.localizedDescription
        }
    }

    func apple(identityToken: String, name: String?, session: Session) async {
        struct B: Encodable { let identityToken: String; let name: String? }
        loading = true
        defer { loading = false }
        do {
            let r: AuthStep = try await api.post("app/auth/apple", B(identityToken: identityToken, name: name))
            if r.status == "ok", let t = r.tokens, let me = r.me {
                await session.signedIn(tokens: t, me: me, isNew: false)
            } else if let at = r.appleToken {
                path.append(.confirmPhone(appleToken: at, name: r.name ?? name))
            }
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func uploadAvatar(_ data: Data) async throws -> AppMe {
        struct U: Encodable { let contentType: String; let size: Int }
        struct K: Encodable { let key: String }
        let jpeg = UIImage(data: data)?.jpegData(compressionQuality: 0.85) ?? data
        let ticket: UploadTicket = try await api.post("app/me/avatar/upload", U(contentType: "image/jpeg", size: jpeg.count))
        try await api.upload(jpeg, to: ticket.uploadUrl, contentType: "image/jpeg")
        return try await api.post("app/me/avatar", K(key: ticket.key))
    }
}

// MARK: форматирование

enum PhoneFormat {
    /// 10 цифр после +7 → «900 000-00-00»
    static func pretty(_ digits: String) -> String {
        let d = Array(digits.prefix(10))
        var out = ""
        for (i, c) in d.enumerated() {
            if i == 3 { out += " " }
            if i == 6 || i == 8 { out += "-" }
            out.append(c)
        }
        return out
    }
    /// Из ввода пользователя — 10 цифр без +7/8
    static func digits(_ s: String) -> String {
        var d = s.filter(\.isNumber)
        if d.count == 11, d.first == "7" || d.first == "8" { d.removeFirst() }
        return String(d.prefix(10))
    }
    static func e164(_ digits: String) -> String { "+7\(digits)" }
}

enum BirthFormat {
    /// «ДД.ММ.ГГГГ» по мере ввода
    static func mask(_ s: String) -> String {
        let d = Array(s.filter(\.isNumber).prefix(8))
        var out = ""
        for (i, c) in d.enumerated() {
            if i == 2 || i == 4 { out += "." }
            out.append(c)
        }
        return out
    }
    /// «ДД.ММ.ГГГГ» → «ГГГГ-ММ-ДД», nil — если даты нет в календаре
    static func iso(_ s: String) -> String? {
        let p = s.split(separator: ".").map(String.init)
        guard p.count == 3, p[2].count == 4, let d = Int(p[0]), let m = Int(p[1]), let y = Int(p[2]) else { return nil }
        var c = DateComponents()
        c.year = y; c.month = m; c.day = d
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        guard let date = cal.date(from: c), cal.component(.day, from: date) == d, cal.component(.month, from: date) == m else { return nil }
        return String(format: "%04d-%02d-%02d", y, m, d)
    }
    static func age(_ iso: String) -> Int {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.timeZone = TimeZone(identifier: "UTC")
        guard let b = f.date(from: iso) else { return 0 }
        return Calendar(identifier: .gregorian).dateComponents([.year], from: b, to: Date()).year ?? 0
    }
}
