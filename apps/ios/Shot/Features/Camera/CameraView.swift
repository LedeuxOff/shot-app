import SwiftUI
import PhotosUI

/// Камера — по макету Create: нажми — фото, удерживай — видео до 20 с, свайп вверх — галерея
struct CameraView: View {
    @Binding var mode: CreateMode
    var onClose: () -> Void
    var onMedia: ([PickedMedia]) -> Void

    @StateObject private var cam = CameraModel()
    @State private var pressing = false
    @State private var holdTask: Task<Void, Never>?
    @State private var recStart: Date?
    @State private var captured: PickedMedia?
    @State private var flash = false
    @State private var gallery = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            preview
            LinearGradient(colors: [.black.opacity(0.45), .clear], startPoint: .top, endPoint: .bottom)
                .frame(height: 140).frame(maxHeight: .infinity, alignment: .top).ignoresSafeArea().allowsHitTesting(false)
            LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .top, endPoint: .bottom)
                .frame(height: 260).frame(maxHeight: .infinity, alignment: .bottom).ignoresSafeArea().allowsHitTesting(false)
            if flash { Color.white.ignoresSafeArea().transition(.opacity).allowsHitTesting(false) }

            VStack(spacing: 0) {
                topBar.padding(.horizontal, 16).padding(.top, 8)
                Spacer()
                if !cam.recording && captured == nil && cam.status == .ready {
                    Text("Нажми — фото · удерживай — видео до 20 с")
                        .font(Typo.text(12, .bold)).foregroundStyle(.white.opacity(0.92))
                        .padding(.horizontal, 12).frame(height: 30)
                        .background(.ultraThinMaterial.opacity(0.8), in: Capsule())
                        .environment(\.colorScheme, .dark)
                        .padding(.bottom, 22)
                }
                controls.padding(.horizontal, 36)
                bottom.frame(height: 96)
            }
            .foregroundStyle(.white)
        }
        .statusBarHidden()
        .contentShape(Rectangle())
        .simultaneousGesture(
            DragGesture(minimumDistance: 40).onEnded { v in
                if v.translation.height < -70, abs(v.translation.width) < 80, !cam.recording, captured == nil { gallery = true }
            }
        )
        .task { await cam.start() }
        .onAppear { cam.onMovie = { url in Task { await movieDone(url) } } }
        .onDisappear { cam.stop() }
        .sheet(isPresented: $gallery) {
            GallerySheet(mode: mode) { media in
                gallery = false
                onMedia(media)
            }
            .presentationDetents([.fraction(0.72), .large])
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(28)
            // камера под шторкой продолжает работать и не затемняется
            .presentationBackgroundInteraction(.enabled(upThrough: .fraction(0.72)))
        }
        .errorBanner($error)
    }

    // MARK: части

    @ViewBuilder
    private var preview: some View {
        switch cam.status {
        case .ready:
            CameraPreview(session: cam.session).ignoresSafeArea()
                .overlay {
                    if let c = captured {
                        if let url = c.videoURL {
                            LoopingVideo(url: url).ignoresSafeArea()
                        } else {
                            Color.clear.overlay { Image(uiImage: c.preview).resizable().scaledToFill() }.clipped().ignoresSafeArea()
                        }
                    }
                }
        case .idle:
            ProgressView().tint(.white)
        case .denied, .unavailable:
            VStack(spacing: 12) {
                Image(systemName: "camera.fill").font(.system(size: 34, weight: .semibold)).foregroundStyle(.white.opacity(0.7))
                Text(cam.status == .denied ? "Нет доступа к камере" : "Камера недоступна")
                    .font(Typo.display(18)).foregroundStyle(.white)
                Text(cam.status == .denied ? "Разреши доступ в Настройках или выбери фото из галереи" : "Выбери фото или видео из галереи")
                    .font(Typo.text(14)).foregroundStyle(.white.opacity(0.7)).multilineTextAlignment(.center)
                HStack(spacing: 10) {
                    if cam.status == .denied {
                        Button("Настройки") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }
                            .buttonStyle(GlassPill())
                    }
                    Button("Галерея") { gallery = true }.buttonStyle(GlassPill(accent: true))
                }
                .padding(.top, 6)
            }
            .padding(32)
        }
    }

    private var topBar: some View {
        HStack {
            GlassCircle(icon: "xmark", label: "Закрыть", action: onClose)
            Spacer()
            if cam.recording, let start = recStart {
                TimelineView(.periodic(from: start, by: 0.5)) { ctx in
                    let sec = min(Int(ctx.date.timeIntervalSince(start)), Int(CameraModel.maxVideoSec))
                    HStack(spacing: 8) {
                        Circle().fill(.white).frame(width: 8, height: 8)
                        Text(String(format: "0:%02d / 0:20", sec)).font(Typo.text(14, .heavy)).monospacedDigit()
                    }
                    .padding(.horizontal, 14).frame(height: 34)
                    .background(Color(UIColor(hex: 0xFF3B30)).opacity(0.9), in: Capsule())
                }
                .accessibilityLabel("Идёт запись")
            }
            Spacer()
            GlassCircle(icon: cam.flashOn ? "bolt.fill" : "bolt.slash", label: cam.flashOn ? "Вспышка включена" : "Вспышка выключена", tint: cam.flashOn ? Palette.acc : .white) {
                cam.flashOn.toggle()
            }
        }
    }

    private var controls: some View {
        HStack {
            Button { gallery = true } label: {
                Image(systemName: "photo.on.rectangle")
                    .font(.system(size: 20, weight: .semibold))
                    .frame(width: 50, height: 50)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(.white.opacity(0.85), lineWidth: 2))
                    .environment(\.colorScheme, .dark)
            }
            .accessibilityLabel("Открыть галерею")
            .opacity(cam.recording ? 0 : 1)
            Spacer()
            shutter
            Spacer()
            GlassCircle(icon: "arrow.triangle.2.circlepath", label: "Повернуть камеру", size: 50) { cam.flip() }
                .rotationEffect(.degrees(cam.isFront ? 180 : 0))
                .animation(.spring(duration: 0.35), value: cam.isFront)
                .opacity(cam.recording ? 0 : 1)
        }
        .disabled(cam.status != .ready || captured != nil)
    }

    private var shutter: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.9), lineWidth: 5)
            if cam.recording, let start = recStart {
                TimelineView(.animation) { ctx in
                    let p = min(1, ctx.date.timeIntervalSince(start) / CameraModel.maxVideoSec)
                    Circle().trim(from: 0, to: p)
                        .stroke(Color(UIColor(hex: 0xFF3B30)), style: StrokeStyle(lineWidth: 5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                }
            }
            RoundedRectangle(cornerRadius: cam.recording ? 9 : 35, style: .continuous)
                .fill(cam.recording ? Color(UIColor(hex: 0xFF3B30)) : .white)
                .frame(width: cam.recording ? 32 : 70, height: cam.recording ? 32 : 70)
                .scaleEffect(pressing && !cam.recording ? 0.92 : 1)
        }
        .frame(width: 88, height: 88)
        .animation(.spring(duration: 0.25), value: cam.recording)
        .contentShape(Circle())
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { _ in
                    guard !pressing, cam.status == .ready, captured == nil, !busy else { return }
                    pressing = true
                    holdTask = Task {
                        try? await Task.sleep(for: .milliseconds(250))
                        guard !Task.isCancelled else { return }
                        recStart = Date()
                        cam.startRecording()
                    }
                }
                .onEnded { _ in
                    guard pressing else { return }
                    pressing = false
                    if recStart != nil {
                        cam.stopRecording()
                    } else {
                        holdTask?.cancel()
                        takePhoto()
                    }
                }
        )
        .accessibilityLabel("Снять")
        .accessibilityHint("Нажми — фото, удерживай — видео до 20 секунд")
        .accessibilityAddTraits(.isButton)
    }

    @ViewBuilder
    private var bottom: some View {
        if let c = captured {
            HStack(spacing: 10) {
                Image(uiImage: c.preview).resizable().scaledToFill().frame(width: 36, height: 36)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                Text(c.isVideo ? "Видео \(Fmt.duration(c.durationSec ?? 0))" : "Фото").font(Typo.text(14, .bold))
                Spacer()
                Button("Переснять") { captured = nil }.buttonStyle(GlassPill())
                Button("Далее") { onMedia([c]); captured = nil }.buttonStyle(GlassPill(accent: true))
            }
            .padding(.leading, 14).padding(.trailing, 8).padding(.vertical, 8)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(.white.opacity(0.14)))
            .environment(\.colorScheme, .dark)
            .padding(.horizontal, 16)
            .frame(maxHeight: .infinity, alignment: .bottom)
            .padding(.bottom, 10)
        } else if !cam.recording {
            VStack(spacing: 10) {
                Button { gallery = true } label: {
                    VStack(spacing: 0) {
                        Image(systemName: "chevron.up").font(.system(size: 14, weight: .bold))
                        Text("Галерея").font(Typo.text(11, .bold))
                    }
                    .foregroundStyle(.white.opacity(0.75))
                }
                .accessibilityLabel("Галерея — смахни вверх")
                HStack(spacing: 4) {
                    ForEach(CreateMode.allCases) { m in
                        Button { withAnimation(.easeOut(duration: 0.15)) { mode = m } } label: {
                            Text(m.label).font(Typo.text(14, .heavy))
                                .foregroundStyle(mode == m ? Color(UIColor(hex: 0x0B0B0D)) : .white.opacity(0.78))
                                .padding(.horizontal, 16).frame(height: 34)
                                .background(mode == m ? Color.white : .clear, in: Capsule())
                        }
                        .accessibilityAddTraits(mode == m ? .isSelected : [])
                    }
                }
                .padding(4)
                .background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(.white.opacity(0.12)))
                .environment(\.colorScheme, .dark)
            }
            .padding(.top, 8)
        } else {
            Color.clear
        }
    }

    // MARK: съёмка

    private func takePhoto() {
        busy = true
        withAnimation(.easeOut(duration: 0.05)) { flash = true }
        Task {
            try? await Task.sleep(for: .milliseconds(90))
            withAnimation(.easeOut(duration: 0.3)) { flash = false }
        }
        cam.capturePhoto { img in
            busy = false
            if let img, let m = MediaLoader.photo(img) { captured = m } else { error = "Не удалось сделать фото" }
        }
    }

    private func movieDone(_ url: URL?) async {
        recStart = nil
        guard let url else { error = "Видео не записалось — попробуй ещё раз"; return }
        do { captured = try await MediaLoader.video(url) } catch { self.error = error.localizedDescription }
    }
}

/// Круглая стеклянная кнопка поверх камеры
struct GlassCircle: View {
    let icon: String
    let label: String
    var size: CGFloat = 44
    var tint: Color = .white
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: size * 0.42, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: size, height: size)
                .background(.ultraThinMaterial, in: Circle())
                .overlay(Circle().stroke(.white.opacity(0.14)))
                .environment(\.colorScheme, .dark)
        }
        .accessibilityLabel(label)
    }
}

/// Кнопка-капсула поверх камеры
struct GlassPill: ButtonStyle {
    var accent = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Typo.text(13, accent ? .heavy : .bold))
            .foregroundStyle(accent ? Color(UIColor(hex: 0x0B0B0D)) : .white)
            .padding(.horizontal, accent ? 16 : 12)
            .frame(height: 38)
            .background(accent ? AnyShapeStyle(Palette.acc) : AnyShapeStyle(Color.white.opacity(0.14)), in: Capsule())
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}
