import Foundation

// Модели ответов API — зеркало packages/shared (app-auth.ts)

struct AppTokens: Codable, Equatable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
}

struct AppMe: Codable, Equatable, Identifiable {
    let id: String
    let name: String
    let nick: String?
    let avatarUrl: String?
    let birthDate: String
    let age: Int
    let level: Int
    let city: String?
}

struct PhoneResponse: Decodable {
    let challengeId: String
    let phoneMask: String
    let resendIn: Int
}

/// verify / apple: либо вошли, либо нужна регистрация / телефон
struct AuthStep: Decodable {
    let status: String
    let tokens: AppTokens?
    let me: AppMe?
    let registerToken: String?
    let appleToken: String?
    let phone: String?
    let name: String?
}

struct RegisterResponse: Decodable {
    let tokens: AppTokens
    let me: AppMe
}

struct UploadTicket: Decodable {
    let key: String
    let uploadUrl: String
    let publicUrl: String
}

struct APIErrorBody: Decodable {
    let message: StringOrArray?
    let code: String?
}

/// Nest отдаёт message строкой или массивом строк
enum StringOrArray: Decodable {
    case one(String), many([String])
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let s = try? c.decode(String.self) { self = .one(s) } else { self = .many((try? c.decode([String].self)) ?? []) }
    }
    var first: String? {
        switch self {
        case .one(let s): return s
        case .many(let a): return a.first
        }
    }
}
