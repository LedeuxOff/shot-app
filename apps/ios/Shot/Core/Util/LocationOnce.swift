import CoreLocation

/// Разовая геопозиция, если гость уже разрешил доступ. Не спрашивает разрешение сам
@MainActor
final class LocationOnce: NSObject, CLLocationManagerDelegate {
    static let shared = LocationOnce()
    private let manager = CLLocationManager()
    private var waiting: CheckedContinuation<CLLocation?, Never>?

    func current() async -> CLLocation? {
        let st = manager.authorizationStatus
        guard st == .authorizedWhenInUse || st == .authorizedAlways else { return nil }
        if let l = manager.location, -l.timestamp.timeIntervalSinceNow < 300 { return l }
        guard waiting == nil else { return manager.location }
        return await withCheckedContinuation { c in
            waiting = c
            manager.delegate = self
            manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
            manager.requestLocation()
        }
    }

    private var authWait: CheckedContinuation<Void, Never>?

    var allowed: Bool { [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus) }

    /// Спросить доступ к геопозиции (один раз — потом решает система)
    func requestAccess() async {
        guard manager.authorizationStatus == .notDetermined, authWait == nil else { return }
        manager.delegate = self
        await withCheckedContinuation { c in
            authWait = c
            manager.requestWhenInUseAuthorization()
        }
    }

    private func authChanged(_ s: CLAuthorizationStatus) {
        guard s != .notDetermined else { return }
        authWait?.resume()
        authWait = nil
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let s = manager.authorizationStatus
        Task { @MainActor in self.authChanged(s) }
    }

    private func finish(_ l: CLLocation?) {
        waiting?.resume(returning: l)
        waiting = nil
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let l = locations.last
        Task { @MainActor in self.finish(l) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.finish(nil) }
    }
}
