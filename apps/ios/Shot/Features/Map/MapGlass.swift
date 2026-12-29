import SwiftUI

/// Оранжевый HOT
enum HotColor {
    static let base = Color(UIColor(hex: 0xFF6A2B))
    static let text = Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xFF9A66) : UIColor(hex: 0xC2410C) })
}

extension View {
    /// Стекло Shot: размытие, лёгкий цветной тон и тонкая обводка
    func glass<S: Shape>(_ shape: S, tint: Color? = nil, tintOpacity: Double = 0.18, stroke: Color? = nil) -> some View {
        modifier(GlassBG(shape: shape, tint: tint, tintOpacity: tintOpacity, stroke: stroke))
    }
}

private struct GlassBG<S: Shape>: ViewModifier {
    let shape: S
    let tint: Color?
    let tintOpacity: Double
    let stroke: Color?
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content
            .background {
                ZStack {
                    shape.fill(.ultraThinMaterial)
                    if let tint { shape.fill(tint.opacity(tintOpacity)) }
                    else { shape.fill(scheme == .dark ? Color(UIColor(hex: 0x18181E)).opacity(0.45) : Color.white.opacity(0.45)) }
                }
            }
            .overlay(shape.stroke(stroke ?? (scheme == .dark ? Color.white.opacity(0.14) : Color.black.opacity(0.08)), lineWidth: 1))
    }
}

// MARK: живой огонь

/// Пламя HOT из четырёх слоёв: каждый колышется в своём ритме, сверху — искры
struct FlameView: View {
    var size: CGFloat = 12
    @Environment(\.accessibilityReduceMotion) private var reduce

    var body: some View {
        TimelineView(.animation(paused: reduce)) { tl in
            let t = reduce ? 0 : tl.date.timeIntervalSinceReferenceDate
            let w = size, h = size * 18 / 14
            ZStack(alignment: .bottom) {
                layer(FlameOuter(), Color(UIColor(hex: 0xE23A0C)), t, period: 0.73, amp: 0.07, skew: 5)
                layer(FlameMid(), Color(UIColor(hex: 0xFF7A1A)), t, period: 0.51, amp: 0.1, skew: 6)
                layer(FlameInner(), Color(UIColor(hex: 0xFFD84D)), t, period: 0.37, amp: 0.14, skew: 7)
                Ellipse().fill(Color(UIColor(hex: 0xFFF6C8)))
                    .frame(width: w * 0.2, height: h * 0.2)
                    .scaleEffect(0.95 + 0.15 * sin(t * 2 * .pi / 0.29), anchor: .bottom)
                    .offset(y: -h * 0.02)
                if !reduce {
                    spark(t, delay: 0, x: -0.15, w: w, h: h, period: 1.4)
                    spark(t, delay: 0.7, x: 0.18, w: w, h: h, period: 1.1)
                }
            }
            .frame(width: w, height: h)
            .rotationEffect(.degrees(reduce ? 0 : 3 * sin(t * 2 * .pi / 1.9)), anchor: .bottom)
            .shadow(color: HotColor.base.opacity(0.55 + 0.35 * sin(t * 2 * .pi / 1.3)), radius: 2.5 + 1.5 * sin(t * 2 * .pi / 1.3))
        }
        .accessibilityHidden(true)
    }

    private func layer<S: Shape>(_ s: S, _ c: Color, _ t: Double, period: Double, amp: Double, skew: Double) -> some View {
        let p = t * 2 * .pi / period
        let sy = 1 + amp * sin(p) + amp * 0.4 * sin(p * 2.3)
        let sx = 1 - amp * 0.6 * sin(p + 0.8)
        let k = skew * sin(p * 1.37) * .pi / 180
        return s.fill(c)
            .scaleEffect(x: sx, y: sy, anchor: .bottom)
            .transformEffect(CGAffineTransform(a: 1, b: 0, c: CGFloat(tan(k)), d: 1, tx: 0, ty: 0))
    }

    private func spark(_ t: Double, delay: Double, x: CGFloat, w: CGFloat, h: CGFloat, period: Double) -> some View {
        let ph = ((t + delay).truncatingRemainder(dividingBy: period)) / period
        return Circle().fill(Color(UIColor(hex: 0xFFB347)))
            .frame(width: w * 0.1, height: w * 0.1)
            .scaleEffect(1 - ph * 0.7)
            .offset(x: x * w + ph * 1.5, y: -h * 0.65 - ph * h * 0.45)
            .opacity(ph < 0.15 ? ph / 0.15 : 1 - ph)
    }
}

/// Контуры пламени в рамке 14×18
private struct FlameOuter: Shape {
    func path(in r: CGRect) -> Path {
        let sx = r.width / 14, sy = r.height / 18
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * sx, y: r.minY + y * sy) }
        var path = Path()
        path.move(to: p(7, 0))
        path.addCurve(to: p(13, 11.5), control1: p(8, 4), control2: p(13, 6))
        path.addCurve(to: p(7, 17.5), control1: p(13, 14.8), control2: p(10.3, 17.5))
        path.addCurve(to: p(1, 11.5), control1: p(3.7, 17.5), control2: p(1, 14.8))
        path.addCurve(to: p(4.5, 4), control1: p(1, 8), control2: p(3.5, 6.5))
        path.addCurve(to: p(7.1, 7.4), control1: p(5.1, 6), control2: p(6.1, 7))
        path.addCurve(to: p(7, 0), control1: p(7.4, 5), control2: p(7.6, 2.5))
        path.closeSubpath()
        return path
    }
}

private struct FlameMid: Shape {
    func path(in r: CGRect) -> Path {
        let sx = r.width / 14, sy = r.height / 18
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * sx, y: r.minY + y * sy) }
        var path = Path()
        path.move(to: p(7, 3.2))
        path.addCurve(to: p(11.4, 11.6), control1: p(8, 6), control2: p(11.4, 7.6))
        path.addCurve(to: p(7, 16), control1: p(11.4, 14), control2: p(9.4, 16))
        path.addCurve(to: p(2.6, 11.6), control1: p(4.6, 16), control2: p(2.6, 14))
        path.addCurve(to: p(5, 6.4), control1: p(2.6, 9.4), control2: p(4.2, 8.2))
        path.addCurve(to: p(6.9, 8.7), control1: p(5.5, 7.8), control2: p(6.2, 8.4))
        path.addCurve(to: p(7, 3.2), control1: p(7.3, 7), control2: p(7.5, 5))
        path.closeSubpath()
        return path
    }
}

private struct FlameInner: Shape {
    func path(in r: CGRect) -> Path {
        let sx = r.width / 14, sy = r.height / 18
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * sx, y: r.minY + y * sy) }
        var path = Path()
        path.move(to: p(7, 7.5))
        path.addCurve(to: p(10, 13.1), control1: p(7.6, 9.5), control2: p(10, 10.8))
        path.addCurve(to: p(7, 16.1), control1: p(10, 14.76), control2: p(8.66, 16.1))
        path.addCurve(to: p(4, 13.1), control1: p(5.34, 16.1), control2: p(4, 14.76))
        path.addCurve(to: p(5.8, 9.5), control1: p(4, 11.4), control2: p(5.3, 10.7))
        path.addCurve(to: p(7.2, 11.1), control1: p(6.2, 10.5), control2: p(6.7, 10.9))
        path.addCurve(to: p(7, 7.5), control1: p(7.3, 9.9), control2: p(7.4, 8.7))
        path.closeSubpath()
        return path
    }
}

// MARK: метки

struct HotBadge: View {
    var body: some View {
        HStack(spacing: 3) {
            FlameView(size: 10)
            Text("HOT").font(Typo.text(10, .heavy)).tracking(0.6)
        }
        .foregroundStyle(HotColor.text)
        .padding(.leading, 5).padding(.trailing, 7)
        .frame(height: 20)
        .glass(Capsule(), tint: HotColor.base, tintOpacity: 0.2, stroke: HotColor.base.opacity(0.5))
        .accessibilityLabel("HOT")
    }
}

struct ProBadge: View {
    var body: some View {
        Text("PRO").font(Typo.text(10, .heavy)).tracking(0.6)
            .foregroundStyle(Palette.accInk)
            .padding(.horizontal, 7)
            .frame(height: 20)
            .glass(Capsule(), tint: Palette.accInk, tintOpacity: 0.14, stroke: Palette.accInk.opacity(0.45))
    }
}

/// Стеклянная точка перед числом гостей
struct GlassDot: View {
    let color: Color
    var body: some View {
        Circle()
            .fill(color.opacity(0.35))
            .overlay(Circle().fill(RadialGradient(colors: [.white.opacity(0.7), .clear], center: UnitPoint(x: 0.35, y: 0.3), startRadius: 0, endRadius: 4)))
            .overlay(Circle().strokeBorder(color.opacity(0.75), lineWidth: 1))
            .frame(width: 10, height: 10)
            .shadow(color: color.opacity(0.55), radius: 3)
            .accessibilityHidden(true)
    }
}

/// Оценка: от 8,5 — салатовое стекло
struct RatingBox: View {
    let rating: Double?
    var body: some View {
        let high = (rating ?? 0) >= 8.5
        Text(rating.map(Fmt.rating) ?? "—")
            .font(Typo.display(13))
            .foregroundStyle(high ? Palette.accInk : Palette.text)
            .padding(.horizontal, 8)
            .frame(minWidth: 40, minHeight: 28)
            .glass(RoundedRectangle(cornerRadius: 9, style: .continuous), tint: high ? Palette.accInk : nil, tintOpacity: 0.14, stroke: high ? Palette.accInk.opacity(0.45) : nil)
    }
}

/// Бегущая рамка вокруг карточки PRO-заведения
struct ProBorder: ViewModifier {
    let on: Bool
    let radius: CGFloat
    @Environment(\.accessibilityReduceMotion) private var reduce

    func body(content: Content) -> some View {
        content.overlay {
            if on {
                TimelineView(.animation(paused: reduce)) { tl in
                    let a = reduce ? 0 : (tl.date.timeIntervalSinceReferenceDate / 3.6).truncatingRemainder(dividingBy: 1) * 360
                    RoundedRectangle(cornerRadius: radius, style: .continuous)
                        .strokeBorder(
                            AngularGradient(stops: [.init(color: .clear, location: 0), .init(color: .clear, location: 0.62), .init(color: Palette.accInk, location: 0.82), .init(color: .clear, location: 1)], center: .center, angle: .degrees(a)),
                            lineWidth: 1.5
                        )
                }
                .allowsHitTesting(false)
            }
        }
    }
}
