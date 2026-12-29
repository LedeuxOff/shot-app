import SwiftUI
import UIKit

/// Цвета Shot — как в макетах (тёмная и светлая тема)
enum Palette {
    private static func dyn(_ dark: UInt32, _ light: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
    static let bg = dyn(0x0B0B0D, 0xF5F4F0)
    static let panel = dyn(0x16161A, 0xFFFFFF)
    static let panel2 = dyn(0x1F1F24, 0xECEBE6)
    static let line = dyn(0x2A2A31, 0xE2E0DA)
    static let text = dyn(0xF4F4F1, 0x141416)
    static let soft = dyn(0xC9C9CF, 0x3A3A40)
    static let muted = dyn(0xA1A1A8, 0x66666D)
    static let faint = dyn(0x8A8A92, 0x8A8A92)
    /// Акцент: салатовый; на светлой теме для текста — тёмно-оливковый
    static let acc = Color(UIColor(hex: 0xD4FF3A))
    static let accInk = dyn(0xD4FF3A, 0x4D6A00)
    static let onAcc = Color(UIColor(hex: 0x0B0B0D))
    static let bad = dyn(0xFF6B6B, 0xC62828)
    static let ok = dyn(0x7CE38B, 0x1F7A3A)
    static let warn = dyn(0xFFB04D, 0xA35A00)
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

/// Шрифты: Unbounded — заголовки, Manrope — текст. Если файлы шрифтов не добавлены — системный шрифт
enum Typo {
    static func display(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font {
        let name = weight == .bold ? "Unbounded-Bold" : "Unbounded-Medium"
        return UIFont(name: name, size: size) != nil ? .custom(name, size: size) : .system(size: size, weight: weight, design: .rounded)
    }
    static func text(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        let name: String
        switch weight {
        case .bold, .heavy, .black: name = "Manrope-Bold"
        case .semibold: name = "Manrope-SemiBold"
        case .medium: name = "Manrope-Medium"
        default: name = "Manrope-Regular"
        }
        return UIFont(name: name, size: size) != nil ? .custom(name, size: size) : .system(size: size, weight: weight)
    }
}
