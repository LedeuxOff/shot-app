import SwiftUI

/// Главная кнопка: салатовая, 56 pt
struct PrimaryButton: View {
    let title: String
    var loading = false
    var disabled = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                if loading { ProgressView().tint(Palette.onAcc) } else { Text(title) }
            }
            .font(Typo.text(16, .bold))
            .frame(maxWidth: .infinity, minHeight: 56)
            .foregroundStyle(Palette.onAcc)
            .background(Palette.acc, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .opacity(disabled ? 0.45 : 1)
        }
        .disabled(disabled || loading)
        .buttonStyle(.plain)
    }
}

/// Второстепенная кнопка в рамке, 52 pt
struct GhostButton<Label: View>: View {
    let action: () -> Void
    @ViewBuilder let label: () -> Label

    var body: some View {
        Button(action: action) {
            label()
                .font(Typo.text(15, .semibold))
                .foregroundStyle(Palette.text)
                .frame(maxWidth: .infinity, minHeight: 52)
                .background(Palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.line))
        }
        .buttonStyle(.plain)
    }
}

/// Подпись + поле ввода в стиле Shot
struct FieldBox<Content: View>: View {
    let label: String
    var hint: String? = nil
    var error: String? = nil
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).font(Typo.text(13, .semibold)).foregroundStyle(Palette.soft)
            content()
                .font(Typo.text(16, .semibold))
                .foregroundStyle(Palette.text)
                .padding(.horizontal, 16)
                .frame(minHeight: 56)
                .background(Palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(error == nil ? Palette.line : Palette.bad))
            if let error {
                Text(error).font(Typo.text(12, .semibold)).foregroundStyle(Palette.bad)
            } else if let hint {
                Text(hint).font(Typo.text(12)).foregroundStyle(Palette.muted)
            }
        }
    }
}

/// Круглая кнопка «Назад»
struct BackButton: View {
    @Environment(\.dismiss) private var dismiss
    var action: (() -> Void)? = nil

    var body: some View {
        Button {
            if let action { action() } else { dismiss() }
        } label: {
            Image(systemName: "chevron.left")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(Palette.text)
                .frame(width: 44, height: 44)
                .background(Palette.panel, in: Circle())
                .overlay(Circle().stroke(Palette.line))
        }
        .accessibilityLabel("Назад")
    }
}

/// Плашка ошибки сверху экрана
struct ErrorBanner: ViewModifier {
    @Binding var message: String?

    func body(content: Content) -> some View {
        content.overlay(alignment: .top) {
            if let message {
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: "exclamationmark.circle.fill").foregroundStyle(Palette.bad)
                    Text(message).font(Typo.text(14, .semibold)).foregroundStyle(Palette.text)
                    Spacer(minLength: 0)
                }
                .padding(14)
                .background(Palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.line))
                .shadow(color: .black.opacity(0.25), radius: 16, y: 6)
                .padding(.horizontal, 16)
                .transition(.move(edge: .top).combined(with: .opacity))
                .onTapGesture { self.message = nil }
                .task(id: message) {
                    try? await Task.sleep(for: .seconds(4))
                    withAnimation { self.message = nil }
                }
            }
        }
        .animation(.spring(duration: 0.3), value: message)
    }
}

extension View {
    func errorBanner(_ message: Binding<String?>) -> some View { modifier(ErrorBanner(message: message)) }

    /// Фон экрана Shot
    func shotScreen() -> some View {
        frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(Palette.bg.ignoresSafeArea())
            .foregroundStyle(Palette.text)
    }
}

/// Логотип: бокал Shot и надпись
struct ShotLogo: View {
    var body: some View {
        HStack(spacing: 12) {
            Image("Logo")
                .resizable()
                .scaledToFill()
                .frame(width: 52, height: 52)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            Text("Shot").font(Typo.display(34)).tracking(-0.6)
        }
    }
}
