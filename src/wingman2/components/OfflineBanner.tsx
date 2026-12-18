// Offline banner — shows a subtle notice when the app is serving cached data
// instead of live network data. Appears at the top of the viewport and
// auto-dismisses when the connection is restored.

import { useEffect, useRef, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import { useOfflineStatus } from "../lib/useOfflineStatus";

export function OfflineBanner() {
  const { isOffline } = useOfflineStatus();
  const wasOfflineRef = useRef(isOffline);
  const [dismissed, setDismissed] = useState(false);
  const [showRestored, setShowRestored] = useState(false);

  // Show "Connection restored" only after an offline period, then dismiss it.
  useEffect(() => {
    if (isOffline) {
      wasOfflineRef.current = true;
      setDismissed(false);
      setShowRestored(false);
      return;
    }

    if (!wasOfflineRef.current) return;
    wasOfflineRef.current = false;
    setShowRestored(true);
    const timer = window.setTimeout(() => setShowRestored(false), 4000);
    return () => window.clearTimeout(timer);
  }, [isOffline]);

  if (dismissed || (!isOffline && !showRestored)) return null;

  return (
    <div
      className={`wm-offline-banner ${isOffline ? "wm-offline-banner--offline" : "wm-offline-banner--restored"}`}
      role="status"
      aria-live="polite"
    >
      <div className="wm-offline-banner-inner">
        {isOffline ? (
          <>
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>Offline</strong> — Using cached product data. Call cards and battle cards are available.
            </span>
          </>
        ) : (
          <>
            <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Connection restored.</span>
          </>
        )}
        <button
          type="button"
          className="wm-offline-banner-dismiss"
          onClick={() => {
            setDismissed(true);
            setShowRestored(false);
          }}
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
    </div>
  );
}
