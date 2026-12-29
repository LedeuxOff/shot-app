import SwiftUI

/// Значок уровня профиля: цвет и знак — по рангу, на крупном размере — плашка с номером уровня
struct LevelBadge: View {
    let level: Int
    var size: CGFloat = 20

    struct Tier {
        let min: Int
        let name: String
        let colors: [UInt32]
        let ink: UInt32
        let edge: UInt32
        let symbol: String
        var glow = false
    }

    static let tiers: [Tier] = [
        Tier(min: 0, name: "Новичок", colors: [0x4A4A52, 0x26262C], ink: 0xE4E4E0, edge: 0x5A5A62, symbol: "sparkle"),
        Tier(min: 10, name: "Свой человек", colors: [0xF2B57E, 0xA8612A], ink: 0x2A1406, edge: 0xC47A3E, symbol: "wineglass"),
        Tier(min: 20, name: "Завсегдатай", colors: [0x8AF0DE, 0x1E9C8A], ink: 0x03211C, edge: 0x2FB5A3, symbol: "wineglass.fill"),
        Tier(min: 50, name: "Тусовщик", colors: [0xA6CCFF, 0x2F63DB], ink: 0xFFFFFF, edge: 0x7DB4FF, symbol: "globe"),
        Tier(min: 100, name: "Душа компании", colors: [0xF4FFA8, 0xA8D400], ink: 0x0B0B0D, edge: 0xD4FF3A, symbol: "party.popper.fill", glow: true),
        Tier(min: 300, name: "Король танцпола", colors: [0xFFD978, 0xFF5A1F], ink: 0x2A0A00, edge: 0xFFB04D, symbol: "crown.fill", glow: true),
        Tier(min: 500, name: "Легенда ночи", colors: [0xFF7AE3, 0x7A5CFF], ink: 0xFFFFFF, edge: 0xFF9BEA, symbol: "moon.stars.fill", glow: true),
        Tier(min: 1000, name: "Икона Shot", colors: [0xFF7AE3, 0xFFD978, 0xD4FF3A, 0x8AF0DE, 0xA6CCFF, 0xA48BFF, 0xFF7AE3], ink: 0x0B0B0D, edge: 0xFFFFFF, symbol: "bolt.fill", glow: true),
    ]

    static func tier(_ level: Int) -> Tier { tiers.last { level >= $0.min } ?? tiers[0] }

    private var t: Tier { Self.tier(level) }
    private var pill: Bool { size >= 30 }
    private var disc: CGFloat { pill ? (size * 0.84).rounded() : size }

    var body: some View {
        let colors = t.colors.map { Color(UIColor(hex: $0)) }
        let edge = Color(UIColor(hex: t.edge))
        ZStack(alignment: .top) {
            Circle()
                .fill(t.min >= 1000
                      ? AnyShapeStyle(AngularGradient(colors: colors, center: .center))
                      : AnyShapeStyle(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing)))
                .overlay(Circle().strokeBorder(edge, lineWidth: max(1.5, (size / 26).rounded())))
                .overlay(
                    Image(systemName: t.symbol)
                        .font(.system(size: disc * 0.5, weight: .bold))
                        .foregroundStyle(Color(UIColor(hex: t.ink)))
                )
                .frame(width: disc, height: disc)
                .shadow(color: t.glow ? edge.opacity(0.55) : .clear, radius: size / 6)
            if pill {
                let f = max(9, (size * (level >= 1000 ? 0.16 : 0.19)).rounded())
                Text("\(level)")
                    .font(Typo.display(f))
                    .foregroundStyle(Color(UIColor(hex: 0xF4F4F1)))
                    .padding(.horizontal, f * 0.5)
                    .frame(minWidth: size * 0.42, minHeight: f * 1.7)
                    .background(Capsule().fill(Color(UIColor(hex: 0x0B0B0D))))
                    .overlay(Capsule().strokeBorder(edge, lineWidth: 1.5))
                    .frame(maxHeight: .infinity, alignment: .bottom)
            }
        }
        .frame(width: size, height: size)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Уровень \(level), ранг «\(t.name)»")
    }
}
