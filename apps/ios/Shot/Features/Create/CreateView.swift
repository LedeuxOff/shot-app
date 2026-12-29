import SwiftUI

/// Создание публикации: камера → редактор. Поверх приложения, без панели навигации
struct CreateFlow: View {
    @State var mode: CreateMode
    @Environment(\.dismiss) private var dismiss
    @State private var media: [PickedMedia] = []
    @State private var editing = false

    var body: some View {
        NavigationStack {
            CameraView(mode: $mode, onClose: { dismiss() }) { picked in
                media = picked
                editing = true
            }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(isPresented: $editing) {
                EditorView(mode: mode, media: media) { dismiss() }
            }
        }
    }
}

/// Редактор — по макету CreateCompose: медиа во весь экран, текст и стикер заведения двигаются, вращаются, меняют размер
struct EditorView: View {
    @StateObject private var model: ComposeModel
    var onDone: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var texts: [StoryOverlay] = []
    @State private var sticker: StoryOverlay?
    @State private var selected: UUID?
    @State private var editingText: StoryOverlay?
    @State private var gestureStart: StoryOverlay?
    @State private var draggingID: UUID?
    /// Тянут ручку ширины или поворота — щипок в это время ничего не меняет
    @State private var handleActive = false
    @State private var overTrash = false
    @State private var page = 0
    @State private var picking = false
    @State private var soon = false
    @State private var note: String?
    @FocusState private var captionFocused: Bool

    private let stickerID = UUID()

    init(mode: CreateMode, media: [PickedMedia], onDone: @escaping () -> Void) {
        _model = StateObject(wrappedValue: ComposeModel(mode: mode, media: media))
        self.onDone = onDone
    }

    private var isStory: Bool { model.mode == .story }

    var body: some View {
        GeometryReader { g in
            let canvas = g.size
            ZStack {
                Color.black
                mediaView
                    .contentShape(Rectangle())
                    .onTapGesture { selected = nil; captionFocused = false }
                LinearGradient(colors: [.black.opacity(0.45), .clear], startPoint: .top, endPoint: .bottom)
                    .frame(height: 150).frame(maxHeight: .infinity, alignment: .top).allowsHitTesting(false)
                LinearGradient(colors: [.clear, .black.opacity(0.6)], startPoint: .top, endPoint: .bottom)
                    .frame(height: 240).frame(maxHeight: .infinity, alignment: .bottom).allowsHitTesting(false)

                if isStory {
                    if let s = sticker, let place = model.place { stickerView(s, place, canvas) }
                    ForEach(texts) { t in textView(t, canvas) }
                }

                if draggingID != nil { trash(canvas) }
                if editingText == nil { chrome(canvas) }
                if let draft = editingText {
                    TextComposer(draft: draft) { result in
                        commit(result)
                    }
                }
            }
            .coordinateSpace(name: "canvas")
            .ignoresSafeArea()
        }
        .ignoresSafeArea(.keyboard)
        .statusBarHidden()
        .toolbar(.hidden, for: .navigationBar)
        .errorBanner($model.error)
        .overlay { if model.publishing { publishingOverlay } }
        .task {
            await model.loadPlace()
            if model.place != nil && sticker == nil { sticker = StoryOverlay.place() }
        }
        .onChange(of: model.place) { _, p in
            if p == nil { sticker = nil } else if sticker == nil { sticker = StoryOverlay.place() }
        }
        .onChange(of: model.media.count) { _, n in if n == 0 { dismiss() } }
        .sheet(isPresented: $picking) {
            PlacePicker(selected: model.place) { model.place = $0 }
                .presentationDetents([.fraction(0.78), .large])
                .presentationDragIndicator(.visible)
                .presentationCornerRadius(28)
        }
        .alert("Отметки людей появятся в следующем обновлении", isPresented: $soon) { Button("Понятно", role: .cancel) {} }
    }

    // MARK: медиа

    @ViewBuilder
    private var mediaView: some View {
        if model.media.count > 1 {
            TabView(selection: $page) {
                ForEach(Array(model.media.enumerated()), id: \.element.id) { i, m in mediaItem(m).tag(i) }
            }
            .tabViewStyle(.page(indexDisplayMode: .automatic))
        } else if let m = model.media.first {
            mediaItem(m)
        }
    }

    private func mediaItem(_ m: PickedMedia) -> some View {
        Color.clear
            .overlay {
                if let url = m.videoURL { LoopingVideo(url: url) } else { Image(uiImage: m.preview).resizable().scaledToFill() }
            }
            .clipped()
    }

    // MARK: кнопки поверх

    private func chrome(_ canvas: CGSize) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .top) {
                GlassCircle(icon: "chevron.left", label: "Назад к камере") { dismiss() }
                Text(isStory ? "История" : model.media.count > 1 ? "Публикация · \(page + 1) из \(model.media.count)" : "Публикация")
                    .font(Typo.text(12, .heavy))
                    .padding(.horizontal, 12).frame(height: 28)
                    .background(.ultraThinMaterial, in: Capsule())
                    .environment(\.colorScheme, .dark)
                    .padding(.top, 8)
                Spacer()
                VStack(alignment: .trailing, spacing: 12) {
                    if isStory { toolButton("textformat", "Текст", on: !texts.isEmpty) { editingText = .newText() } }
                    toolButton("person.2", "Люди") { soon = true }
                    toolButton("mappin.and.ellipse", "Заведение", on: model.place != nil) { picking = true }
                    toolButton(model.forFollowers ? "eye.slash" : "eye", "Видимость") { toggleAudience() }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 54)

            if let note {
                Text(note).font(Typo.text(13, .bold))
                    .padding(.horizontal, 14).frame(height: 34)
                    .background(.black.opacity(0.6), in: Capsule())
                    .padding(.top, 14)
                    .transition(.opacity)
            }
            if let s = selected, texts.contains(where: { $0.id == s }) {
                Text("Тяни — двигать · края — ширина · кружок — поворот")
                    .font(Typo.text(12, .bold)).foregroundStyle(.white.opacity(0.9))
                    .padding(.horizontal, 12).frame(height: 28)
                    .background(.black.opacity(0.5), in: Capsule())
                    .padding(.top, 14)
            }
            Spacer()
            bottomBar.padding(.horizontal, 16).padding(.bottom, 30)
        }
        .foregroundStyle(.white)
        .animation(.easeOut(duration: 0.2), value: note)
    }

    private func toolButton(_ icon: String, _ label: String, on: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Text(label).font(Typo.text(13, .bold)).shadow(color: .black.opacity(0.5), radius: 6)
                Image(systemName: icon)
                    .font(.system(size: 19, weight: .semibold))
                    .foregroundStyle(on ? Palette.acc : .white)
                    .frame(width: 46, height: 46)
                    .background(.ultraThinMaterial, in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.14)))
                    .environment(\.colorScheme, .dark)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private var bottomBar: some View {
        VStack(spacing: 10) {
            if !isStory {
                if let place = model.place {
                    HStack(spacing: 6) {
                        Image(systemName: "mappin").font(.system(size: 12, weight: .heavy))
                        Text(place.name).font(Typo.text(13, .bold))
                        Button { model.place = nil } label: { Image(systemName: "xmark").font(.system(size: 10, weight: .heavy)) }
                            .accessibilityLabel("Убрать заведение")
                    }
                    .padding(.horizontal, 12).frame(height: 32)
                    .background(.ultraThinMaterial, in: Capsule())
                    .environment(\.colorScheme, .dark)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .onTapGesture { picking = true }
                }
                TextField("Подпись…", text: $model.caption, axis: .vertical)
                    .lineLimit(1...4)
                    .font(Typo.text(15))
                    .focused($captionFocused)
                    .padding(.horizontal, 16).padding(.vertical, 13)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(.white.opacity(0.16)))
                    .environment(\.colorScheme, .dark)
                    .toolbar {
                        ToolbarItemGroup(placement: .keyboard) {
                            Spacer()
                            Button("Готово") { captionFocused = false }
                        }
                    }
            }
            HStack(spacing: 10) {
                Button { toggleAudience() } label: {
                    Label(model.forFollowers ? "Видят: подписчики" : "Видят: все", systemImage: model.forFollowers ? "person.2" : "eye")
                        .font(Typo.text(13, .bold))
                        .padding(.horizontal, 16).frame(height: 52)
                        .background(.ultraThinMaterial, in: Capsule())
                        .overlay(Capsule().stroke(.white.opacity(0.14)))
                        .environment(\.colorScheme, .dark)
                }
                .buttonStyle(.plain)
                Button {
                    captionFocused = false
                    selected = nil
                    Task { if await model.publish(overlays: exportOverlays()) { onDone() } }
                } label: {
                    Text("Опубликовать").font(Typo.text(15, .heavy)).foregroundStyle(Palette.onAcc)
                        .frame(maxWidth: .infinity, minHeight: 52)
                        .background(Palette.acc, in: Capsule())
                        .opacity(model.canPublish ? 1 : 0.5)
                }
                .buttonStyle(.plain)
                .disabled(!model.canPublish)
            }
        }
    }

    private func toggleAudience() {
        model.forFollowers.toggle()
        note = model.forFollowers ? "Увидят только подписчики" : "Увидят все"
        Task { try? await Task.sleep(for: .seconds(1.6)); note = nil }
    }

    // MARK: текст

    private func textView(_ t: StoryOverlay, _ canvas: CGSize) -> some View {
        let isSelected = selected == t.id
        return OverlayTextView(overlay: t, canvas: canvas)
            .padding(.horizontal, 14).padding(.vertical, 10)
            .overlay {
                if isSelected {
                    RoundedRectangle(cornerRadius: 10).strokeBorder(.white.opacity(0.9), style: StrokeStyle(lineWidth: 1.5, dash: [5, 4]))
                        .overlay(alignment: .leading) { widthHandle(t, canvas, edge: -1) }
                        .overlay(alignment: .trailing) { widthHandle(t, canvas, edge: 1) }
                        .overlay(alignment: .top) { rotateHandle(t, canvas) }
                }
            }
            .contentShape(Rectangle())
            .rotationEffect(.degrees(t.rot))
            .position(x: t.x * canvas.width, y: t.y * canvas.height)
            .opacity(draggingID == t.id && overTrash ? 0.5 : 1)
            .onTapGesture(count: 2) { editingText = t }
            .onTapGesture { if selected == t.id { editingText = t } else { selected = t.id } }
            .gesture(moveGesture(t.id, canvas))
            .simultaneousGesture(pinchRotate(t.id))
            .accessibilityLabel("Текст: \(t.text ?? "")")
    }

    private func widthHandle(_ t: StoryOverlay, _ canvas: CGSize, edge: CGFloat) -> some View {
        Capsule().fill(.white).frame(width: 12, height: 34)
            .shadow(color: .black.opacity(0.4), radius: 4)
            .offset(x: edge * 6)
            .highPriorityGesture(
                // считаем в координатах экрана: ручка сама едет вместе с краем, и в своих координатах давала бы рывки
                DragGesture(minimumDistance: 0, coordinateSpace: .named("canvas"))
                    .onChanged { v in
                        if !handleActive || gestureStart?.id != t.id { gestureStart = t; handleActive = true }
                        guard let start = gestureStart else { return }
                        let a = start.rot * .pi / 180
                        // сдвиг пальца вдоль оси блока (блок может быть повёрнут)
                        let along = Double(v.translation.width) * cos(a) + Double(v.translation.height) * sin(a)
                        let w = min(1.1, max(0.25, (start.w ?? 0.8) + Double(edge) * along * 2 / Double(canvas.width)))
                        update(t.id) { $0.w = w; $0.size = start.size }
                    }
                    .onEnded { _ in gestureStart = nil; handleActive = false }
            )
            .accessibilityLabel(edge < 0 ? "Ширина слева" : "Ширина справа")
    }

    private func rotateHandle(_ t: StoryOverlay, _ canvas: CGSize) -> some View {
        VStack(spacing: 0) {
            Image(systemName: "arrow.clockwise")
                .font(.system(size: 13, weight: .heavy))
                .foregroundStyle(Color(UIColor(hex: 0x0B0B0D)))
                .frame(width: 30, height: 30)
                .background(.white, in: Circle())
                .shadow(color: .black.opacity(0.4), radius: 4)
            Rectangle().fill(.white.opacity(0.9)).frame(width: 1.5, height: 22)
        }
        .offset(y: -52)
        .highPriorityGesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .named("canvas"))
                .onEnded { _ in handleActive = false }
                .onChanged { v in
                    handleActive = true
                    let cx = t.x * canvas.width, cy = t.y * canvas.height
                    let angle = Double(atan2(v.location.y - cy, v.location.x - cx)) * 180 / .pi + 90
                    // притягиваем к 0° и 90°, чтобы было легко поставить ровно
                    let snapped = [0.0, 90, -90, 180].first { abs(angle - $0) < 4 } ?? angle
                    update(t.id) { $0.rot = snapped }
                }
        )
        .accessibilityLabel("Повернуть")
    }

    // MARK: стикер заведения

    private func stickerView(_ s: StoryOverlay, _ place: FeedPlace, _ canvas: CGSize) -> some View {
        PlaceStickerView(place: place)
            .scaleEffect(s.scale ?? 1)
            .rotationEffect(.degrees(s.rot))
            .position(x: s.x * canvas.width, y: s.y * canvas.height)
            .opacity(draggingID == stickerID && overTrash ? 0.5 : 1)
            .onTapGesture { picking = true }
            .gesture(moveGesture(stickerID, canvas))
            .simultaneousGesture(pinchRotate(stickerID))
            .accessibilityLabel("Стикер заведения \(place.name)")
    }

    // MARK: жесты

    private func overlay(_ id: UUID) -> StoryOverlay? {
        id == stickerID ? sticker : texts.first { $0.id == id }
    }

    private func update(_ id: UUID, _ change: (inout StoryOverlay) -> Void) {
        if id == stickerID {
            if var s = sticker { change(&s); sticker = s }
        } else if let i = texts.firstIndex(where: { $0.id == id }) {
            change(&texts[i])
        }
    }

    private func trashPoint(_ canvas: CGSize) -> CGPoint { CGPoint(x: canvas.width / 2, y: canvas.height - 146) }

    private func moveGesture(_ id: UUID, _ canvas: CGSize) -> some Gesture {
        DragGesture(minimumDistance: 4, coordinateSpace: .named("canvas"))
            .onChanged { v in
                guard !handleActive else { return }
                if draggingID != id {
                    draggingID = id
                    gestureStart = overlay(id)
                    if id != stickerID { selected = id }
                }
                guard let start = gestureStart else { return }
                update(id) {
                    $0.x = start.x + Double(v.translation.width / canvas.width)
                    $0.y = start.y + Double(v.translation.height / canvas.height)
                }
                let t = trashPoint(canvas)
                let near = hypot(v.location.x - t.x, v.location.y - t.y) < 60
                if near != overTrash {
                    overTrash = near
                    if near { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
                }
            }
            .onEnded { _ in
                if overTrash {
                    if id == stickerID { model.place = nil } else { texts.removeAll { $0.id == id }; selected = nil }
                }
                draggingID = nil
                overTrash = false
                gestureStart = nil
            }
    }

    private func pinchRotate(_ id: UUID) -> some Gesture {
        SimultaneousGesture(MagnificationGesture(), RotationGesture())
            .onChanged { v in
                guard !handleActive else { return }
                if gestureStart?.id != overlay(id)?.id || gestureStart == nil { gestureStart = overlay(id) }
                guard let start = gestureStart else { return }
                update(id) {
                    if let m = v.first {
                        if $0.isText { $0.size = min(0.25, max(0.03, (start.size ?? 0.075) * Double(m))) }
                        else { $0.scale = min(2.5, max(0.5, (start.scale ?? 1) * Double(m))) }
                    }
                    if let r = v.second { $0.rot = start.rot + r.degrees }
                }
            }
            .onEnded { _ in if draggingID == nil { gestureStart = nil } }
    }

    private func trash(_ canvas: CGSize) -> some View {
        Image(systemName: "trash")
            .font(.system(size: 22, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: overTrash ? 64 : 52, height: overTrash ? 64 : 52)
            .background(overTrash ? Color(UIColor(hex: 0xFF3B30)).opacity(0.85) : .black.opacity(0.35), in: Circle())
            .overlay(Circle().stroke(.white.opacity(0.6), lineWidth: 1.5))
            .position(trashPoint(canvas))
            .animation(.spring(duration: 0.2), value: overTrash)
            .allowsHitTesting(false)
            .accessibilityLabel("Перетащи сюда, чтобы удалить")
    }

    private func commit(_ result: StoryOverlay) {
        let text = (result.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty {
            texts.removeAll { $0.id == result.id }
        } else if let i = texts.firstIndex(where: { $0.id == result.id }) {
            texts[i] = result
        } else {
            texts.append(result)
        }
        selected = text.isEmpty ? nil : result.id
        editingText = nil
    }

    private func exportOverlays() -> [StoryOverlay] {
        var out: [StoryOverlay] = []
        if let s = sticker, model.place != nil { out.append(s) }
        out += texts.filter { !($0.text ?? "").trimmingCharacters(in: .whitespaces).isEmpty }
        return out
    }

    private var publishingOverlay: some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 14) {
                ProgressView().tint(.white).scaleEffect(1.2)
                Text(model.progress).font(Typo.text(15, .semibold)).foregroundStyle(.white)
            }
            .padding(28)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
    }
}

/// Ввод текста — по макету CreateText: размер, стиль, выравнивание, цвет
struct TextComposer: View {
    @State var draft: StoryOverlay
    var onDone: (StoryOverlay) -> Void
    @FocusState private var focused: Bool
    /// Высота клавиатуры — цвета стоят прямо над ней
    @State private var keyboard: CGFloat = 0

    var body: some View {
        GeometryReader { g in
            ZStack {
                Color.black.opacity(0.55).ignoresSafeArea()
                    .onTapGesture { finish() }
                VStack(spacing: 0) {
                    HStack {
                        Button { cycleAlign() } label: {
                            Image(systemName: draft.align == "left" ? "text.alignleft" : draft.align == "right" ? "text.alignright" : "text.aligncenter")
                                .font(.system(size: 18, weight: .semibold))
                                .frame(width: 44, height: 44)
                                .background(.ultraThinMaterial, in: Circle())
                        }
                        .accessibilityLabel("Выравнивание")
                        Spacer()
                        HStack(spacing: 4) {
                            styleChip("bold", "Жирный")
                            styleChip("plain", "Простой")
                            styleChip("neon", "Неон")
                        }
                        .padding(4)
                        .background(.ultraThinMaterial, in: Capsule())
                        Spacer()
                        Button("Готово") { finish() }
                            .font(Typo.text(14, .heavy))
                            .foregroundStyle(Palette.onAcc)
                            .padding(.horizontal, 16).frame(height: 44)
                            .background(Palette.acc, in: Capsule())
                    }
                    .environment(\.colorScheme, .dark)
                    .padding(.horizontal, 16)
                    .padding(.top, 54)

                    HStack(alignment: .center, spacing: 0) {
                        // размер текста
                        Slider(value: Binding(get: { draft.size ?? 0.075 }, set: { draft.size = $0 }), in: 0.04...0.16)
                            .tint(.white)
                            .frame(width: 200)
                            .rotationEffect(.degrees(-90))
                            .frame(width: 30, height: 200)
                            .accessibilityLabel("Размер текста")
                        TextField("", text: Binding(get: { draft.text ?? "" }, set: { draft.text = $0 }), axis: .vertical)
                            .font(OverlayStyle.font(draft.style, CGFloat(draft.size ?? 0.075) * g.size.width))
                            .multilineTextAlignment(OverlayStyle.alignment(draft.align))
                            .foregroundStyle(Color(hexString: draft.color))
                            .tint(Palette.acc)
                            .focused($focused)
                            .padding(.horizontal, 16)
                            .frame(maxWidth: .infinity)
                    }
                    .padding(.top, 60)

                    Spacer()

                    HStack(spacing: 10) {
                        ForEach(OverlayStyle.colors, id: \.self) { c in
                            Button { draft.color = c } label: {
                                Circle().fill(Color(hexString: c))
                                    .frame(width: 28, height: 28)
                                    .overlay(Circle().stroke(.white, lineWidth: draft.color == c ? 3 : 1.5))
                            }
                            .accessibilityLabel("Цвет \(c)")
                        }
                    }
                    .padding(.bottom, keyboard + 14)
                }
                .foregroundStyle(.white)
            }
        }
        .onAppear { focused = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillChangeFrameNotification)) { n in
            guard let end = (n.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue else { return }
            let h = max(0, UIScreen.main.bounds.height - end.minY)
            withAnimation(.easeOut(duration: 0.25)) { keyboard = h }
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
            withAnimation(.easeOut(duration: 0.25)) { keyboard = 0 }
        }
    }

    private func styleChip(_ id: String, _ title: String) -> some View {
        let on = (draft.style ?? "bold") == id
        return Button { draft.style = id } label: {
            Text(title)
                .font(id == "bold" ? Typo.display(13) : Typo.text(13, .bold))
                .foregroundStyle(on ? Color(UIColor(hex: 0x0B0B0D)) : (id == "neon" ? Palette.acc : .white))
                .padding(.horizontal, 12).frame(height: 32)
                .background(on ? Color.white : .clear, in: Capsule())
        }
    }

    private func cycleAlign() {
        draft.align = draft.align == "center" ? "left" : draft.align == "left" ? "right" : "center"
    }

    private func finish() {
        focused = false
        onDone(draft)
    }
}
