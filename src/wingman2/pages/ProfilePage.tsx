import { WorkflowPages } from "../components/WorkflowPages";
import { SolutionDocumentDefaults } from "../components/SolutionDocumentDefaults";
import { clearProductIntelligenceIndexCache } from "../lib/productIntelligenceIndexCache";
import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  getWingmanSession,
  loginWingmanWorkspace,
  logoutWingmanWorkspace,
  openDevelopmentWorkspace,
  signUpWingmanWorkspace,
  type WingmanWorkspaceSession,
} from "../api/wingmanApi";
import {
  forgetDevelopmentWorkspace,
  rememberDevelopmentWorkspace,
} from "../utils/devWorkspaceSession";
import {
  hydrateProjectStoreFromBackend,
  projectBackendSyncEnabled,
  resetProjectBackendSyncSessionState,
} from "../data/projectStore";

import {
  readGlossaryHighlightsEnabled,
  writeGlossaryHighlightsEnabled,
} from "../lib/glossaryHighlightPreference";

type ProfileSettings = {
  companyName: string;
  regionMarket: string;
  preparedBy: string;
  defaultAudience: string;
  displayName: string;
  role: string;
  email: string;
  phone: string;
  regionPreference: string;
  speechLanguage: string;
  footerText: string;
  productUpdateMode: string;
  logoDataUrl: string;
  workspaceSyncMode: string;
  workspaceEmail: string;
  workspacePassword: string;
};

const storageKeys = [
  "wingman.localProfile.v2",
  "wingmanProfile",
  "wingman:profile",
  "wingman-profile-settings",
];

const defaultProfile: ProfileSettings = {
  companyName: "WyreStorm",
  regionMarket: "United Kingdom",
  preparedBy: "",
  defaultAudience: "Dealer / reseller",
  displayName: "Mr Steve",
  role: "",
  email: "",
  phone: "",
  regionPreference: "GB - English",
  speechLanguage: "GB - English",
  footerText: "Prepared using WyreStorm Wingman.",
  productUpdateMode: "Auto-draft, require approval",
  logoDataUrl: "",
  workspaceSyncMode: "Local only",
  workspaceEmail: "",
  workspacePassword: "",
};

const audienceOptions = [
  "Dealer / reseller",
  "Integrator",
  "Distributor sales team",
  "Technical consultant",
  "End user",
  "Internal WyreStorm team",
];

const languageOptions = [
  "GB - English",
  "US - English",
  "IE - English",
  "AU - English",
];

const updateModeOptions = [
  "Auto-draft, require approval",
  "Manual review only",
  "Trusted WyreStorm updates only",
];

const syncModeOptions = [
  "Local only",
  "Sign in",
];

function readStoredProfile(): ProfileSettings {
  for (const key of storageKeys) {
    const raw = window.localStorage.getItem(key);

    if (!raw) {
      continue;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<ProfileSettings>;

      if (parsed && typeof parsed === "object") {
        return {
          ...defaultProfile,
          ...parsed,
          workspacePassword: "",
        };
      }
    } catch {
      continue;
    }
  }

  return defaultProfile;
}

export function ProfilePage() {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [profile, setProfile] = useState<ProfileSettings>(defaultProfile);
  const [status, setStatus] = useState("Local settings ready.");
  const [session, setSession] = useState<WingmanWorkspaceSession | null>(null);
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [glossaryHighlightsEnabled, setGlossaryHighlightsEnabled] = useState(readGlossaryHighlightsEnabled);

  useEffect(() => {
    setProfile(readStoredProfile());

    getWingmanSession()
      .then((response) => {
        setSession(response.session ?? null);
        if (response.session?.user) {
          setStatus(`Signed in as ${response.session.user.email || response.session.user.name || "Wingman user"}.`);
        }
      })
      .catch((error) => {
        console.error("[wingman] ProfilePage: session check failed", error);
        setSession(null);
      });
  }, []);

  function updateField<K extends keyof ProfileSettings>(field: K, value: ProfileSettings[K]) {
    setProfile((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function updateGlossaryHighlights(enabled: boolean) {
    setGlossaryHighlightsEnabled(enabled);
    writeGlossaryHighlightsEnabled(enabled);
    setStatus(enabled ? "Glossary keyword links enabled." : "Glossary keyword links hidden.");
  }

  function saveProfile() {
    const payload = JSON.stringify({ ...profile, workspacePassword: "" });

    for (const key of storageKeys) {
      window.localStorage.setItem(key, payload);
    }

    setStatus(`Saved locally at ${new Date().toLocaleTimeString()}.`);
  }

  function resetProfile() {
    const confirmed = window.confirm("Reset the local Wingman profile settings?");

    if (!confirmed) {
      return;
    }

    for (const key of storageKeys) {
      window.localStorage.removeItem(key);
    }

    setProfile(defaultProfile);
    setGlossaryHighlightsEnabled(true);
    writeGlossaryHighlightsEnabled(true);
    setStatus("Local profile reset.");
  }

  function printProfile() {
    window.print();
  }

  function uploadLogo(file: File | undefined) {
    if (!file) {
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";

      updateField("logoDataUrl", result);
      setStatus(`Logo loaded locally: ${file.name}`);
    };

    reader.readAsDataURL(file);
  }

  function clearLogo() {
    updateField("logoDataUrl", "");
    setStatus("Logo removed.");
  }

  async function activateWorkspace(responseSession: WingmanWorkspaceSession | undefined, action: string) {
    clearProductIntelligenceIndexCache();
    setSession(responseSession ?? null);
    resetProjectBackendSyncSessionState();

    if (projectBackendSyncEnabled()) {
      await hydrateProjectStoreFromBackend();
      setStatus(`${action}. Workspace projects are now synchronised.`);
      return;
    }

    setStatus(`${action}. Project sync is disabled for this build, so projects remain in this browser.`);
  }

  async function handleSignIn() {
    if (!profile.workspaceEmail.trim() || !profile.workspacePassword) {
      setStatus("Enter your workspace email and password.");
      return;
    }

    setWorkspaceBusy(true);
    try {
      const response = await loginWingmanWorkspace({
        email: profile.workspaceEmail.trim(),
        password: profile.workspacePassword,
      });
      await activateWorkspace(response.session, "Signed in");
      updateField("workspacePassword", "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Sign in failed.");
    } finally {
      setWorkspaceBusy(false);
    }
  }

  async function handleCreateWorkspace() {
    const email = profile.workspaceEmail.trim() || profile.email.trim();
    const name = profile.displayName.trim() || profile.preparedBy.trim();
    const company = profile.companyName.trim();

    if (!name || !company || !email || !profile.workspacePassword) {
      setStatus("Enter your name, company, workspace email and a password of at least 10 characters.");
      return;
    }

    setWorkspaceBusy(true);
    try {
      const response = await signUpWingmanWorkspace({
        name,
        company,
        email,
        password: profile.workspacePassword,
      });
      await activateWorkspace(response.session, "Workspace created");
      updateField("workspaceEmail", email);
      updateField("workspacePassword", "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Workspace creation failed.");
    } finally {
      setWorkspaceBusy(false);
    }
  }

  /**
   * The development API's own workspace, chosen once per browser: the session it
   * answers with is a real one, so project sync in dev reaches the server.
   */
  async function handleLocalDevSignIn() {
    setWorkspaceBusy(true);
    try {
      const response = await openDevelopmentWorkspace();
      rememberDevelopmentWorkspace();
      await activateWorkspace(response.session, "Signed in to the local development workspace");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The local development workspace is not available.");
    } finally {
      setWorkspaceBusy(false);
    }
  }

  async function handleSignOut() {
    setWorkspaceBusy(true);
    try {
      await logoutWingmanWorkspace();
      // A signed-out browser must stay signed out: the local development
      // workspace is restored on load only for a rep who chose it.
      forgetDevelopmentWorkspace();
      clearProductIntelligenceIndexCache();
      setSession(null);
      resetProjectBackendSyncSessionState();
      setStatus(projectBackendSyncEnabled()
        ? "Signed out. Sign in to reopen your workspace projects."
        : "Signed out. Projects remain available in this browser.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Sign out failed.");
    } finally {
      setWorkspaceBusy(false);
    }
  }

  return (
    <main className="wm-page wm-settings-page wm-polish-shell" data-wingman-page="settings">
      <header className="wm-polish-hero wm-polish-aqua wm-settings-header">
        <span className="wm-polish-hero-icon" aria-hidden="true"><SlidersHorizontal /></span>
        <div className="wm-polish-hero-copy">
          <h1 className="wm-page-title">Settings</h1>
        </div>

        <div className="wm-settings-hero-actions wm-action-row" aria-label="Profile actions">
          <button className="wm-button wm-button-primary" type="button" onClick={saveProfile}>Save</button>
          <button className="wm-button wm-button-secondary" type="button" onClick={printProfile}>Print this page</button>
          <button className="wm-button wm-button-ghost" type="button" onClick={resetProfile}>Reset</button>
        </div>
      </header>

      <p role="status">{status}</p>
      <WorkflowPages label="Settings pages" pages={[
        { id: "company", label: "Company", content: <><section className="wm-section-card" aria-labelledby="wingman-settings-brand">
          <h2 id="wingman-settings-brand" className="wm-card-title">Company details</h2>

          <div className="wm-form-grid">
            <button
              className="wm-button wm-button-ghost wm-settings-logo-button"
              type="button"
              onClick={() => logoInputRef.current?.click()}
              aria-label="Upload company logo"
            >
              {profile.logoDataUrl ? (
                <img src={profile.logoDataUrl} alt="Company logo preview" />
              ) : (
                <span>Logo preview</span>
              )}
            </button>

            <div className="wm-action-row">
              <button className="wm-button wm-button-secondary" type="button" onClick={() => logoInputRef.current?.click()}>Upload</button>
              <button className="wm-button wm-button-ghost" type="button" onClick={clearLogo}>Clear</button>
            </div>
          </div>

          <input
            ref={logoInputRef}
            hidden
            type="file"
            accept="image/*"
            onChange={(event) => uploadLogo(event.target.files?.[0])}
          />

          <div className="wm-form-grid">
            <label className="wm-field">
              Company
              <input className="wm-input" value={profile.companyName} onChange={(event) => updateField("companyName", event.target.value)} />
            </label>

            <label className="wm-field">
              Market
              <input className="wm-input" value={profile.regionMarket} onChange={(event) => updateField("regionMarket", event.target.value)} />
            </label>

            <label className="wm-field">
              Prepared by
              <input className="wm-input" value={profile.preparedBy} onChange={(event) => updateField("preparedBy", event.target.value)} />
            </label>

            <label className="wm-field">
              Audience
              <select className="wm-select" value={profile.defaultAudience} onChange={(event) => updateField("defaultAudience", event.target.value)}>
                {audienceOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
          </div>
        </section><SolutionDocumentDefaults /></> },
        { id: "contact", label: "Contact", content: <><section className="wm-section-card" aria-labelledby="wingman-settings-user">
          <h2 id="wingman-settings-user" className="wm-card-title">Contact details</h2>

          <div className="wm-form-grid">
            <label className="wm-field">
              Name
              <input className="wm-input" value={profile.displayName} onChange={(event) => updateField("displayName", event.target.value)} />
            </label>

            <label className="wm-field">
              Role
              <input className="wm-input" value={profile.role} onChange={(event) => updateField("role", event.target.value)} />
            </label>

            <label className="wm-field">
              Email
              <input className="wm-input" value={profile.email} onChange={(event) => updateField("email", event.target.value)} />
            </label>

            <label className="wm-field">
              Phone
              <input className="wm-input" value={profile.phone} onChange={(event) => updateField("phone", event.target.value)} />
            </label>
          </div>

          <label className="wm-field">
            Proposal footer
            <textarea className="wm-textarea" value={profile.footerText} onChange={(event) => updateField("footerText", event.target.value)} />
          </label>
        </section></> },
        { id: "preferences", label: "Preferences", content: <><section className="wm-section-card" aria-labelledby="wingman-settings-defaults">
          <h2 id="wingman-settings-defaults" className="wm-card-title">Preferences</h2>

          <div className="wm-form-grid">
            <label className="wm-field">
              Region
              <select className="wm-select" value={profile.regionPreference} onChange={(event) => updateField("regionPreference", event.target.value)}>
                {languageOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>

            <label className="wm-field">
              Speech
              <select className="wm-select" value={profile.speechLanguage} onChange={(event) => updateField("speechLanguage", event.target.value)}>
                {languageOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
          </div>

          <label className="wm-field">
            Product intelligence mode
            <select className="wm-select" value={profile.productUpdateMode} onChange={(event) => updateField("productUpdateMode", event.target.value)}>
              {updateModeOptions.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>

          <div className="wm-output-panel">
            <strong>Recommended</strong>
            <span>Stage new product and competitor findings for review before Finder, Compare or Proposal use them as trusted data.</span>
          </div>
        </section>
<section className="wm-section-card" aria-labelledby="wingman-settings-reading">
          <h2 id="wingman-settings-reading" className="wm-card-title">Guru glossary links</h2>
          <p className="wm-copy">
            Highlight AV terms such as HDBaseT, EDID and HDR so they open the matching Guru glossary entry.
          </p>

          <label className="wm-settings-check-row">
            <input
              aria-label="Highlight technology keywords"
              type="checkbox"
              checked={glossaryHighlightsEnabled}
              onChange={(event) => updateGlossaryHighlights(event.target.checked)}
            />
            <span>
              <strong>Highlight technology keywords</strong>
              <small>Turn this off for uninterrupted plain text across Wingman pages.</small>
            </span>
          </label>
        </section></> },
        { id: "workspace", label: "Workspace", content: <><section className="wm-section-card" aria-labelledby="wingman-settings-workspace">
          <h2 id="wingman-settings-workspace" className="wm-card-title">Workspace account</h2>
          <p className="wm-copy">Control workspace sign-in for project recovery without changing local saved settings.</p>

          <div className="wm-output-panel">
            <strong>{session?.workspace?.name || (projectBackendSyncEnabled() ? "Workspace available" : "Local mode")}</strong>
            <span data-testid={session?.user ? "workspace-signed-in" : undefined}>
              {session?.user
                ? `Signed in as ${session.user.email || session.user.name}.`
                : projectBackendSyncEnabled()
                  ? "Sign in to recover projects across devices."
                  : "This build saves projects in this browser. You can still sign in, but project sync is disabled."}
            </span>
          </div>

          <div className="wm-form-grid">
            <label className="wm-field">
              Mode
              <select className="wm-select" value={profile.workspaceSyncMode} onChange={(event) => updateField("workspaceSyncMode", event.target.value)}>
                {syncModeOptions.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>

            <label className="wm-field">
              Email
              <input className="wm-input" value={profile.workspaceEmail} onChange={(event) => updateField("workspaceEmail", event.target.value)} />
            </label>
          </div>

          <label className="wm-field">
            Password
            <input
              className="wm-input"
              type="password"
              value={profile.workspacePassword}
              onChange={(event) => updateField("workspacePassword", event.target.value)}
            />
          </label>

          <div className="wm-action-row">
            {session?.user ? (
              <button className="wm-button wm-button-secondary" type="button" data-testid="workspace-sign-out" onClick={handleSignOut} disabled={workspaceBusy}>Sign out</button>
            ) : (
              <>
                <button className="wm-button wm-button-secondary" type="button" data-testid="workspace-sign-in" onClick={handleSignIn} disabled={workspaceBusy}>Sign in</button>
                <button className="wm-button wm-button-primary" type="button" onClick={handleCreateWorkspace} disabled={workspaceBusy}>Create workspace</button>
                {import.meta.env.DEV && (
                  <button className="wm-button wm-button-ghost" type="button" data-testid="workspace-local-dev-sign-in" onClick={handleLocalDevSignIn} disabled={workspaceBusy}>Use the local dev workspace</button>
                )}
              </>
            )}
          </div>
        </section></> },
      ]} />
    </main>
  );
}

export default ProfilePage;
