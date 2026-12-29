import SwiftUI

/// «Введи код»: 4 цифры, автоподстановка из SMS, повторная отправка
struct CodeView: View {
    let ctx: CodeContext

    @EnvironmentObject private var model: AuthModel
    @EnvironmentObject private var session: Session
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var left: Int
    @State private var shake = false
    @FocusState private var focused: Bool

    init(ctx: CodeContext) {
        self.ctx = ctx
        _left = State(initialValue: ctx.resendIn)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            BackButton()
            Text("Введи код").font(Typo.display(30)).padding(.top, 28)
            HStack(spacing: 4) {
                Text("Отправили SMS на \(ctx.phoneMask).").foregroundStyle(Palette.muted)
                Button("Изменить") { dismiss() }.foregroundStyle(Palette.accInk).fontWeight(.bold)
            }
            .font(Typo.text(15))
            .padding(.top, 12)

            ZStack {
                TextField("", text: $code)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .focused($focused)
                    .opacity(0.02)
                    .onChange(of: code) { _, v in
                        let d = String(v.filter(\.isNumber).prefix(4))
                        if d != v { code = d }
                        if d.count == 4 { submit() }
                    }
                HStack(spacing: 12) {
                    ForEach(0..<4, id: \.self) { i in
                        let ch = i < code.count ? String(Array(code)[i]) : ""
                        Text(ch)
                            .font(Typo.display(28))
                            .frame(maxWidth: .infinity, minHeight: 68)
                            .background(Palette.panel, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(i == code.count && focused ? Palette.accInk : Palette.line, lineWidth: i == code.count && focused ? 2 : 1))
                            .accessibilityLabel("Цифра \(i + 1)")
                    }
                }
                .allowsHitTesting(false)
            }
            .contentShape(Rectangle())
            .onTapGesture { focused = true }
            .offset(x: shake ? 8 : 0)
            .padding(.top, 32)

            Group {
                if left > 0 {
                    Text("Отправить код повторно через ") + Text(String(format: "%d:%02d", left / 60, left % 60)).bold()
                } else {
                    Text("Отправить код ещё раз")
                }
            }
            .font(Typo.text(14))
            .foregroundStyle(left > 0 ? Palette.muted : Palette.accInk)
            .padding(.top, 20)
            .onTapGesture {
                guard left == 0 else { return }
                Task { await model.sendCode(phone: ctx.phone, appleToken: ctx.appleToken, draft: ctx.draft, replaceTop: true) }
            }

            Spacer()
            VStack(spacing: 10) {
                PrimaryButton(title: "Подтвердить", loading: model.loading, disabled: code.count < 4) { submit() }
                Text("Код подставится сам, когда придёт SMS").font(Typo.text(12)).foregroundStyle(Palette.muted)
            }
        }
        .padding(.horizontal, 24)
        .padding(.top, 12)
        .padding(.bottom, 24)
        .shotScreen()
        .navigationBarBackButtonHidden()
        .onAppear { focused = true }
        .task {
            while left > 0 {
                try? await Task.sleep(for: .seconds(1))
                left -= 1
            }
        }
    }

    private func submit() {
        guard code.count == 4, !model.loading else { return }
        Task {
            let ok = await model.verify(ctx, code: code, session: session)
            if !ok {
                withAnimation(.spring(response: 0.2, dampingFraction: 0.2)) { shake = true }
                try? await Task.sleep(for: .milliseconds(250))
                shake = false
                code = ""
            }
        }
    }
}
