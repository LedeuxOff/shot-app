import SwiftUI

/// Вход и регистрация: телефон → код → (новый гость) профиль
struct AuthFlow: View {
    @StateObject private var model = AuthModel()

    var body: some View {
        NavigationStack(path: $model.path) {
            LoginView()
                .navigationDestination(for: AuthRoute.self) { route in
                    switch route {
                    case let .code(ctx): CodeView(ctx: ctx)
                    case let .register(token, phone, name): RegisterView(registerToken: token, verifiedPhone: phone, presetName: name)
                    case let .confirmPhone(appleToken, _): LoginView(appleToken: appleToken)
                    }
                }
        }
        .environmentObject(model)
        .errorBanner($model.error)
    }
}
