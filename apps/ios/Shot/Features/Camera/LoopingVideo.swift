import SwiftUI
import AVFoundation

/// Видео по кругу без кнопок — для превью снятого и выбранного
struct LoopingVideo: View {
    @StateObject private var looper: Looper

    init(url: URL) {
        _looper = StateObject(wrappedValue: Looper(url: url))
    }

    var body: some View {
        PlayerLayerView(player: looper.player)
            .onAppear { looper.player.play() }
            .onDisappear { looper.player.pause() }
    }

    final class Looper: ObservableObject {
        let player = AVQueuePlayer()
        private var loop: AVPlayerLooper?

        init(url: URL) {
            loop = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
            player.actionAtItemEnd = .advance
        }
    }
}
