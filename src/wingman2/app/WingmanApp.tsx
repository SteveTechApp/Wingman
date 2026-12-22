import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, useLocation, useRoutes } from "react-router-dom";

import { OfflineBanner } from "../components/OfflineBanner";
import { RetiredStorageNote } from "../components/RetiredStorageNote";
import { UiModeProvider } from "../data/uiMode";
import { trackFeatureEvent } from "../lib/featureAnalytics";
import { routeByPath } from "./routeCatalog";

import { wingmanRoutes } from "./routes";

const VoiceAnswerCaptureOverlay = lazy(() =>
  import("../components/VoiceAnswerCaptureOverlay").then((module) => ({ default: module.VoiceAnswerCaptureOverlay })),
);

export default function WingmanApp() {
  const location = useLocation();
  const [voiceCaptureRequested, setVoiceCaptureRequested] = useState(false);

  // Track page views when the route changes.
  useEffect(() => {
    trackFeatureEvent("feature_open", routeByPath(location.pathname)?.key ?? "unknown", { path: location.pathname });
  }, [location.pathname]);

  // Load the dictation overlay only after a rep focuses an answer field, so its
  // code and speech setup are not part of startup JavaScript.
  useEffect(() => {
    function handleFocusIn(event: FocusEvent) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        setVoiceCaptureRequested(true);
        window.removeEventListener("focusin", handleFocusIn, true);
      }
    }

    window.addEventListener("focusin", handleFocusIn, true);
    return () => window.removeEventListener("focusin", handleFocusIn, true);
  }, []);

  const routes = useRoutes([
    ...wingmanRoutes,
    { path: "*", element: <Navigate to="/wingman/dashboard" replace /> },
  ]);

  return (
    <UiModeProvider>
      <OfflineBanner />
      {/* Above the routes, like the offline banner: the sweep's work is the
          browser's rather than a room's, so it belongs to no page in particular
          and every page can carry it. */}
      <RetiredStorageNote />
      {routes}
      {voiceCaptureRequested ? (
        <Suspense fallback={null}>
          <VoiceAnswerCaptureOverlay />
        </Suspense>
      ) : null}
    </UiModeProvider>
  );
}
