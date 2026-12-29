import PhotosUI
import SwiftUI

/// «Создай профиль»: фото, имя, дата рождения, телефон, согласие 18+
struct RegisterView: View {
    /// Телефон уже подтверждён (пришли со входа) — сразу создаём аккаунт
    var registerToken: String? = nil
    var verifiedPhone: String? = nil
    var presetName: String? = nil

    @EnvironmentObject private var model: AuthModel
    @EnvironmentObject private var session: Session
    @State private var name = ""
    @State private var birth = ""
    @State private var digits = ""
    @State private var agreed = false
    @State private var photoItem: PhotosPickerItem?
    @State private var photo: Data?
    @State private var birthError: String?

    private var birthIso: String? { BirthFormat.iso(birth) }
    private var phoneOk: Bool { verifiedPhone != nil || (digits.count == 10 && digits.first == "9") }
    private var valid: Bool { name.trimmingCharacters(in: .whitespaces).count >= 2 && birthIso != nil && phoneOk && agreed }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    BackButton()
                    Spacer()
                    Text("18+")
                        .font(Typo.text(13, .bold))
                        .padding(.horizontal, 12).padding(.vertical, 6)
                        .background(Palette.panel, in: Capsule())
                        .overlay(Capsule().stroke(Palette.line))
                }
                Text("Создай профиль").font(Typo.display(30)).padding(.top, 24)
                Text("Так тебя увидят в заведениях и в ленте.").font(Typo.text(15)).foregroundStyle(Palette.muted).padding(.top, 12)

                PhotosPicker(selection: $photoItem, matching: .images) {
                    HStack(spacing: 16) {
                        ZStack {
                            if let photo, let img = UIImage(data: photo) {
                                Image(uiImage: img).resizable().scaledToFill()
                            } else {
                                Image(systemName: "camera").font(.system(size: 24, weight: .semibold)).foregroundStyle(Palette.accInk)
                            }
                        }
                        .frame(width: 80, height: 80)
                        .background(Palette.panel)
                        .clipShape(Circle())
                        .overlay(Circle().stroke(style: StrokeStyle(lineWidth: 1.5, dash: photo == nil ? [5, 4] : [])).foregroundStyle(Palette.line))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Фото профиля").font(Typo.text(15, .bold)).foregroundStyle(Palette.text)
                            Text("Лицо должно быть хорошо видно").font(Typo.text(13)).foregroundStyle(Palette.muted)
                        }
                    }
                }
                .accessibilityLabel("Добавить фото")
                .padding(.top, 28)
                .onChange(of: photoItem) { _, item in
                    Task { photo = try? await item?.loadTransferable(type: Data.self) }
                }

                VStack(alignment: .leading, spacing: 18) {
                    FieldBox(label: "Имя") {
                        TextField("Как к тебе обращаться", text: $name).textContentType(.givenName)
                    }
                    FieldBox(label: "Дата рождения", hint: "В профиле покажем только возраст", error: birthError) {
                        TextField("ДД.ММ.ГГГГ", text: Binding(get: { birth }, set: { birth = BirthFormat.mask($0); birthError = nil }))
                            .keyboardType(.numberPad)
                    }
                    FieldBox(label: "Телефон", hint: verifiedPhone != nil ? "Подтверждён" : nil) {
                        if let verifiedPhone {
                            Text("+7 \(PhoneFormat.pretty(PhoneFormat.digits(verifiedPhone)))").foregroundStyle(Palette.muted).frame(maxWidth: .infinity, alignment: .leading)
                        } else {
                            TextField("+7 900 000-00-00", text: Binding(get: { digits.isEmpty ? "" : "+7 " + PhoneFormat.pretty(digits) }, set: { digits = PhoneFormat.digits($0) }))
                                .keyboardType(.phonePad)
                                .textContentType(.telephoneNumber)
                        }
                    }
                }
                .padding(.top, 28)

                Button { agreed.toggle() } label: {
                    HStack(alignment: .top, spacing: 12) {
                        RoundedRectangle(cornerRadius: 7, style: .continuous)
                            .fill(agreed ? Palette.acc : Color.clear)
                            .frame(width: 24, height: 24)
                            .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).stroke(agreed ? Palette.acc : Palette.line, lineWidth: 1.5))
                            .overlay { if agreed { Image(systemName: "checkmark").font(.system(size: 12, weight: .black)).foregroundStyle(Palette.onAcc) } }
                        (Text("Мне есть 18 лет, я принимаю ") + Text("Условия").foregroundStyle(Palette.accInk).bold() + Text(" и ") + Text("Политику конфиденциальности").foregroundStyle(Palette.accInk).bold())
                            .font(Typo.text(14))
                            .foregroundStyle(Palette.soft)
                            .multilineTextAlignment(.leading)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(agreed ? .isSelected : [])
                .padding(.top, 24)

                VStack(spacing: 12) {
                    PrimaryButton(title: "Создать аккаунт", loading: model.loading, disabled: !valid) { submit() }
                    if registerToken == nil {
                        HStack(spacing: 4) {
                            Text("Уже есть аккаунт?").foregroundStyle(Palette.soft)
                            Button("Войти") { model.path.removeAll() }.foregroundStyle(Palette.accInk).fontWeight(.bold)
                        }
                        .font(Typo.text(15))
                    }
                }
                .padding(.top, 32)
            }
            .padding(.horizontal, 24)
            .padding(.top, 12)
            .padding(.bottom, 32)
        }
        .scrollDismissesKeyboard(.interactively)
        .shotScreen()
        .navigationBarBackButtonHidden()
        .onAppear { if name.isEmpty, let presetName { name = presetName } }
    }

    private func submit() {
        guard let iso = birthIso else { birthError = "Проверьте дату"; return }
        guard BirthFormat.age(iso) >= 18 else { birthError = "Shot — только для тех, кому есть 18"; return }
        let draft = RegisterDraft(name: name.trimmingCharacters(in: .whitespaces), birthDate: iso, photo: photo)
        Task {
            if let registerToken {
                await model.register(token: registerToken, draft: draft, session: session)
            } else {
                await model.sendCode(phone: PhoneFormat.e164(digits), draft: draft)
            }
        }
    }
}
