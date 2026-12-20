import AppIntents
import CoreSpotlight
import Foundation
import T9Platform

/// Connects the shared intents to the JS runtime and keeps Siri and Spotlight in step with the catalog.
enum T9IntentsBridge {
  private static var refresh: Task<Void, Never>?

  static func install() {
    T9IntentDispatch.handler = { request in
      do {
        return try await T9AppEvents.shared.dispatchIntent(request)
      } catch is T9AppEvents.IntentTimeout {
        throw T9IntentError.timedOut
      }
    }
    NotificationCenter.default.addObserver(
      forName: T9AppEvents.intentCatalogDidChange,
      object: nil,
      queue: .main
    ) { _ in
      MainActor.assumeIsolated {
        // One refresh at a time, so an older catalog never re-indexes after a newer one.
        refresh = Task { [previous = refresh] in
          await previous?.value
          await catalogDidChange()
        }
      }
    }
  }

  private static func catalogDidChange() async {
    T9AppShortcuts.updateAppShortcutParameters()
    if #available(iOS 18.0, *) {
      let threads = T9IntentCatalog.load().threads.map(ThreadEntity.init)
      try? await CSSearchableIndex.default().deleteAppEntities(ofType: ThreadEntity.self)
      try? await CSSearchableIndex.default().indexAppEntities(threads)
    }
  }
}
