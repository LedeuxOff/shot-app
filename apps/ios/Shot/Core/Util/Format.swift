import Foundation

enum Fmt {
    private static let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let isoPlain = ISO8601DateFormatter()
    private static let dayMonth: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ru_RU")
        f.dateFormat = "d MMM"
        return f
    }()

    static func date(_ s: String) -> Date? { iso.date(from: s) ?? isoPlain.date(from: s) }

    /// «только что», «18 мин», «3 ч», «2 д», «12 дек»; suffix — добавить «назад»
    static func ago(_ s: String, suffix: Bool = false) -> String {
        guard let d = date(s) else { return "" }
        let sec = max(0, Date().timeIntervalSince(d))
        let tail = suffix ? " назад" : ""
        switch sec {
        case ..<60: return "только что"
        case ..<3600: return "\(Int(sec / 60)) мин\(tail)"
        case ..<86_400: return "\(Int(sec / 3600)) ч\(tail)"
        case ..<(7 * 86_400): return "\(Int(sec / 86_400)) д\(tail)"
        default: return dayMonth.string(from: d)
        }
    }

    /// 1 друг, 2 друга, 5 друзей
    static func plural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let a = abs(n) % 100, b = a % 10
        if a > 10 && a < 20 { return many }
        if b == 1 { return one }
        if b >= 2 && b <= 4 { return few }
        return many
    }

    static func distance(_ m: Int) -> String {
        if m < 1000 { return "\(max(50, (m + 25) / 50 * 50)) м" }
        let km = Double(m) / 1000
        return km < 10 ? String(format: "%.1f км", km).replacingOccurrences(of: ".", with: ",") : "\(Int(km.rounded())) км"
    }

    static func duration(_ sec: Int) -> String { String(format: "%d:%02d", sec / 60, sec % 60) }
}
