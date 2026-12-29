import SwiftUI
import UIKit

extension Color {
    /// «#D4FF3A» → цвет
    init(hexString: String?) {
        let v = UInt32((hexString ?? "#FFFFFF").dropFirst(), radix: 16) ?? 0xFFFFFF
        self.init(UIColor(hex: v))
    }
}

enum OverlayStyle {
    static let colors = ["#FFFFFF", "#0B0B0D", "#D4FF3A", "#FF4F6D", "#3DA5FF", "#FFB23D", "#9B6BFF"]

    static func font(_ style: String?, _ size: CGFloat) -> Font {
        switch style {
        case "plain": return Typo.text(size, .semibold)
        case "neon": return Typo.text(size, .heavy)
        default: return Typo.display(size)
        }
    }

    static func alignment(_ a: String?) -> TextAlignment {
        a == "left" ? .leading : a == "right" ? .trailing : .center
    }

    static func frameAlignment(_ a: String?) -> Alignment {
        a == "left" ? .leading : a == "right" ? .trailing : .center
    }
}

/// Текст поверх сторис (без жестов) — одинаково в редакторе и у зрителя
struct OverlayTextView: View {
    let overlay: StoryOverlay
    let canvas: CGSize

    var body: some View {
        let fs = CGFloat(overlay.size ?? 0.075) * canvas.width
        let color = Color(hexString: overlay.color)
        let dark = (overlay.color ?? "").uppercased() == "#0B0B0D"
        Text(overlay.text ?? "")
            .font(OverlayStyle.font(overlay.style, fs))
            .multilineTextAlignment(OverlayStyle.alignment(overlay.align))
            .foregroundStyle(color)
            .shadow(color: overlay.style == "neon" ? color.opacity(0.9) : .black.opacity(dark ? 0 : 0.45), radius: overlay.style == "neon" ? fs * 0.22 : 8, y: overlay.style == "neon" ? 0 : 2)
            .shadow(color: overlay.style == "neon" ? color.opacity(0.6) : .clear, radius: fs * 0.5)
            .frame(width: CGFloat(overlay.w ?? 0.8) * canvas.width, alignment: OverlayStyle.frameAlignment(overlay.align))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// Стикер заведения: «ПОЛНОЧЬ · 24 ЗДЕСЬ»
struct PlaceStickerView: View {
    let place: FeedPlace

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "mappin").font(.system(size: 14, weight: .heavy))
            Text("\(place.name.uppercased()) · \(place.hereNow) ЗДЕСЬ").font(Typo.text(14, .heavy)).lineLimit(1)
        }
        .foregroundStyle(Color(UIColor(hex: 0x0B0B0D)))
        .padding(.horizontal, 14)
        .frame(height: 40)
        .background(.white, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .shadow(color: .black.opacity(0.35), radius: 10, y: 6)
    }
}

/// Все слои сторис у зрителя
struct OverlayLayer: View {
    let overlays: [StoryOverlay]
    let place: FeedPlace?

    var body: some View {
        GeometryReader { g in
            ZStack {
                ForEach(overlays) { o in
                    if o.isText {
                        OverlayTextView(overlay: o, canvas: g.size)
                            .rotationEffect(.degrees(o.rot))
                            .position(x: o.x * g.size.width, y: o.y * g.size.height)
                    } else if let place {
                        PlaceStickerView(place: place)
                            .scaleEffect(o.scale ?? 1)
                            .rotationEffect(.degrees(o.rot))
                            .position(x: o.x * g.size.width, y: o.y * g.size.height)
                    }
                }
            }
        }
        .allowsHitTesting(false)
    }
}
