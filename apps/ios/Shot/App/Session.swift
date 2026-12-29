import Foundation
import SwiftUI

/// Кто вошёл: держит профиль и переключает экраны входа / приложения
@MainActor
final class Session: ObservableObject {
    enum State: Equatable { case loading, signedOut, onboarding, signedIn }

    @Published var state: State = .loading
    @Published var me: AppMe?

    private let api = APIClient.shared
    @AppStorage("onboardingDone") private var onboardingDone = false

    init() {
        NotificationCenter.default.addObserver(forName: APIClient.loggedOut, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.reset() }
        }
    }

    func restore() async {
        guard await api.isAuthorized else { state = .signedOut; return }
        do {
            me = try await api.get("app/me")
            state = onboardingDone ? .signedIn : .onboarding
        } catch let e as APIError where e.status == 401 || e.status == 403 || e.status == 404 {
            await api.setTokens(nil)
            state = .signedOut
        } catch {
            // нет сети — пускаем в приложение с сохранённой сессией
            state = onboardingDone ? .signedIn : .onboarding
        }
    }

    func signedIn(tokens: AppTokens, me: AppMe, isNew: Bool) async {
        await api.setTokens(tokens)
        self.me = me
        if isNew { onboardingDone = false }
        state = onboardingDone ? .signedIn : .onboarding
    }

    func finishOnboarding() {
        onboardingDone = true
        state = .signedIn
    }

    func signOut() async {
        struct B: Encodable { let refreshToken: String? }
        let rt = await api.refreshToken
        _ = try? await api.post("app/auth/logout", B(refreshToken: rt)) as EmptyResponse
        reset()
    }

    private func reset() {
        Task { await api.setTokens(nil) }
        me = nil
        state = .signedOut
    }
}
