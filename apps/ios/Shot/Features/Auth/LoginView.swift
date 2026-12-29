import AuthenticationServices
import SwiftUI

/// «Узнай, где сегодня твоя компания»: номер телефона, Apple ID, регистрация
struct LoginView: View {
    /// Пришли из Sign in with Apple — подтверждаем телефон
    var appleToken: String? = nil

    @EnvironmentObject private var model: AuthModel
    @EnvironmentObject private var session: Session
    @Environment(\.colorScheme) private var scheme
    @State private var digits = ""
    @FocusState private var focused: Bool

    private var valid: Bool { digits.count == 10 && digits.first == "9" }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if appleToken != nil {
                    BackButton().padding(.bottom, 24)
                    Text("Подтверди телефон").font(Typo.display(30)).lineSpacing(2)
                    Text("Один раз — чтобы защитить аккаунт и входить без Apple ID.")
                        .font(Typo.text(15)).foregroundStyle(Palette.muted).padding(.top, 14)
                } else {
                    VStack(alignment: .leading, spacing: 14) {
                        ShotLogo()
                        Text("Узнай, где сегодня твоя компания").font(Typo.display(30)).lineSpacing(2).padding(.top, 16)
                        Text("Отмечайся в барах, знакомься и угощай тех, кто рядом.").font(Typo.text(15)).foregroundStyle(Palette.muted)
                    }
                    .padding(.top, 48)
                }

                VStack(alignment: .leading, spacing: 12) {
                    Text("Номер телефона").font(Typo.text(13, .semibold)).foregroundStyle(Palette.soft)
                    HStack(spacing: 8) {
                        Text("+7")
                            .font(Typo.text(16, .semibold))
                            .padding(.horizontal, 16)
                            .frame(height: 56)
                            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.line))
                        TextField("900 000-00-00", text: Binding(get: { PhoneFormat.pretty(digits) }, set: { digits = PhoneFormat.digits($0) }))
                            .keyboardType(.phonePad)
                            .textContentType(.telephoneNumber)
                            .focused($focused)
                            .font(Typo.text(16, .semibold))
                            .padding(.horizontal, 16)
                            .frame(height: 56)
                            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(focused ? Palette.accInk : Palette.line))
                    }
                    PrimaryButton(title: "Получить код", loading: model.loading, disabled: !valid) {
                        Task { await model.sendCode(phone: PhoneFormat.e164(digits), appleToken: appleToken) }
                    }
                    Text("Пришлём SMS с кодом для входа").font(Typo.text(12)).foregroundStyle(Palette.muted).frame(maxWidth: .infinity)
                }
                .padding(.top, 40)

                if appleToken == nil {
                    HStack(spacing: 12) {
                        Rectangle().fill(Palette.line).frame(height: 1)
                        Text("или").font(Typo.text(13)).foregroundStyle(Palette.faint)
                        Rectangle().fill(Palette.line).frame(height: 1)
                    }
                    .padding(.top, 28)

                    SignInWithAppleButton(.signIn) { req in
                        req.requestedScopes = [.fullName]
                    } onCompletion: { result in
                        guard case let .success(auth) = result,
                              let cred = auth.credential as? ASAuthorizationAppleIDCredential,
                              let data = cred.identityToken, let token = String(data: data, encoding: .utf8)
                        else {
                            if case let .failure(err) = result, (err as? ASAuthorizationError)?.code != .canceled {
                                model.error = "Не удалось войти через Apple"
                            }
                            return
                        }
                        let name = [cred.fullName?.givenName, cred.fullName?.familyName].compactMap { $0 }.joined(separator: " ")
                        Task { await model.apple(identityToken: token, name: name.isEmpty ? nil : name, session: session) }
                    }
                    .signInWithAppleButtonStyle(scheme == .dark ? .white : .black)
                    .frame(height: 52)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .padding(.top, 20)

                    VStack(spacing: 10) {
                        HStack(spacing: 4) {
                            Text("Нет аккаунта?").foregroundStyle(Palette.soft)
                            NavigationLink(value: AuthRoute.register(token: nil, phone: nil, name: nil)) {
                                Text("Зарегистрироваться").font(Typo.text(15, .bold)).foregroundStyle(Palette.accInk)
                            }
                        }
                        .font(Typo.text(15))
                        Text("Только для 18+").font(Typo.text(12)).foregroundStyle(Palette.faint)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.top, 40)
                }
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .scrollDismissesKeyboard(.interactively)
        .shotScreen()
        .navigationBarBackButtonHidden()
    }
}
