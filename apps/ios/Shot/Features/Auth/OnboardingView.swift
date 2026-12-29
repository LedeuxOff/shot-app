import CoreLocation
import SwiftUI
import UserNotifications

/// Разрешения: геопозиция, затем уведомления
struct OnboardingView: View {
    @EnvironmentObject private var session: Session
    @State private var step = 0
    @State private var pulse = false
    @StateObject private var location = LocationPermission()

    private struct Step {
        let title: String, text: String, icon: String, cta: String, points: [String]
    }
    private let steps = [
        Step(title: "Покажем, где тусовка", text: "Геопозиция нужна, чтобы отмечаться в заведениях и видеть места рядом. Твоё точное местоположение никто не видит.", icon: "mappin.and.ellipse", cta: "Разрешить геопозицию", points: ["Чек-ин в одно касание", "Заведения и друзья рядом", "Видимость отметки решаешь ты"]),
        Step(title: "Не пропусти угощение", text: "Сообщим, когда тебя угостили, друзья рядом или в любимом баре началось событие.", icon: "bell", cta: "Включить уведомления", points: ["Подарки и QR-коды", "Сообщения и запросы", "Лишнее отключишь в настройках"]),
    ]

    var body: some View {
        let s = steps[step]
        VStack(spacing: 0) {
            HStack(spacing: 8) {
                ForEach(0..<2, id: \.self) { i in
                    Capsule().fill(i <= step ? Palette.acc : Palette.line).frame(height: 4)
                }
            }
            Spacer()
            ZStack {
                ForEach(0..<2, id: \.self) { i in
                    Circle()
                        .stroke(Palette.acc.opacity(0.5), lineWidth: 2)
                        .frame(width: 120, height: 120)
                        .scaleEffect(pulse ? 1.6 : 0.6)
                        .opacity(pulse ? 0 : 0.8)
                        .animation(.easeOut(duration: 2.4).repeatForever(autoreverses: false).delay(Double(i) * 1.2), value: pulse)
                }
                Image(systemName: s.icon)
                    .font(.system(size: 40, weight: .semibold))
                    .foregroundStyle(Palette.onAcc)
                    .frame(width: 104, height: 104)
                    .background(Palette.acc, in: Circle())
            }
            .frame(height: 200)
            Text(s.title).font(Typo.display(28)).multilineTextAlignment(.center).padding(.top, 24)
            Text(s.text).font(Typo.text(15)).foregroundStyle(Palette.muted).multilineTextAlignment(.center).padding(.top, 12)
            VStack(alignment: .leading, spacing: 12) {
                ForEach(s.points, id: \.self) { p in
                    HStack(spacing: 10) {
                        Circle().fill(Palette.acc).frame(width: 8, height: 8)
                        Text(p).font(Typo.text(15, .semibold))
                    }
                }
            }
            .padding(.top, 24)
            Spacer()
            VStack(spacing: 10) {
                PrimaryButton(title: s.cta) { Task { await allow() } }
                Button("Не сейчас") { next() }
                    .font(Typo.text(15, .semibold))
                    .foregroundStyle(Palette.muted)
                    .frame(maxWidth: .infinity, minHeight: 48)
            }
        }
        .padding(.horizontal, 24)
        .padding(.top, 16)
        .padding(.bottom, 24)
        .shotScreen()
        .onAppear { pulse = true }
    }

    private func allow() async {
        if step == 0 {
            await location.request()
        } else {
            _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        }
        next()
    }

    private func next() {
        if step == 0 { withAnimation { step = 1 } } else { session.finishOnboarding() }
    }
}

/// Запрос геопозиции «при использовании» с ожиданием ответа
@MainActor
final class LocationPermission: NSObject, ObservableObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var waiter: CheckedContinuation<Void, Never>?

    override init() {
        super.init()
        manager.delegate = self
    }

    func request() async {
        guard manager.authorizationStatus == .notDetermined else { return }
        await withCheckedContinuation { c in
            waiter = c
            manager.requestWhenInUseAuthorization()
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in
            guard manager.authorizationStatus != .notDetermined else { return }
            waiter?.resume()
            waiter = nil
        }
    }
}
