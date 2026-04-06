import { useState, useEffect } from 'react';
import { api, type FewShotExample } from '../api/client.ts';
import './SettingsPage.css';

type PostFormat = 'standard' | 'hot-take' | 'tutorial' | 'common-mistake' | 'comparison' | 'explainer' | 'thread' | 'question';

const ALL_FORMATS: PostFormat[] = ['explainer', 'standard', 'hot-take', 'tutorial', 'comparison', 'common-mistake', 'thread'];

const PROVIDERS = ['github-copilot', 'openai', 'anthropic', 'gemini', 'ollama', 'mock'] as const;

interface Config {
  llm: { provider: string; model: string };
  persona: { name?: string; bio?: string; writingStyle?: string; avoidPhrases?: string[] };
  content: { tone: string; postFormats: PostFormat[]; postsPerDay: number };
  publishing: {
    dryRun: boolean;
    mockPublish: boolean;
    requireApproval: boolean;
    enabledPlatforms: ('linkedin' | 'x')[];
  };
}

export default function SettingsPage() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Examples state
  const [examples, setExamples] = useState<FewShotExample[]>([]);
  const [exFormat, setExFormat] = useState<PostFormat>('explainer');
  const [exPlatform, setExPlatform] = useState<'linkedin' | 'x' | ''>('linkedin');
  const [exText, setExText] = useState('');
  const [addingEx, setAddingEx] = useState(false);
  const [deletingEx, setDeletingEx] = useState<Set<number>>(new Set());

  // Editable fields
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [writingStyle, setWritingStyle] = useState('');
  const [avoidPhrases, setAvoidPhrases] = useState('');
  const [tone, setTone] = useState('');
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [formats, setFormats] = useState<Set<PostFormat>>(new Set());
  const [postsPerDay, setPostsPerDay] = useState(1);

  // Publishing fields
  const [dryRun, setDryRun] = useState(true);
  const [mockPublish, setMockPublish] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [enabledPlatforms, setEnabledPlatforms] = useState<Set<'linkedin' | 'x'>>(new Set(['linkedin', 'x']));

  // Session state
  const [sessions, setSessions] = useState<{ linkedin: boolean; x: boolean }>({ linkedin: false, x: false });
  const [connecting, setConnecting] = useState<'linkedin' | 'x' | null>(null);
  const [disconnecting, setDisconnecting] = useState<'linkedin' | 'x' | null>(null);

  function showToast(msg: string, type: 'success' | 'error') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }

  function loadSessions() {
    api.getSessions().then((s) => setSessions({ linkedin: s.linkedin.connected, x: s.x.connected })).catch(() => {});
  }

  useEffect(() => {
    api.getExamples().then((data) => setExamples(data.examples)).catch(() => {});
    loadSessions();
    api.getConfig().then((data) => {
      const c = data.config as Config;
      setCfg(c);
      setName(c.persona.name ?? '');
      setBio(c.persona.bio ?? '');
      setWritingStyle(c.persona.writingStyle ?? '');
      setAvoidPhrases((c.persona.avoidPhrases ?? []).join(', '));
      setTone(c.content.tone);
      setProvider(c.llm.provider);
      setModel(c.llm.model);
      setFormats(new Set(c.content.postFormats));
      setPostsPerDay(c.content.postsPerDay);
      setDryRun(c.publishing.dryRun);
      setMockPublish(c.publishing.mockPublish);
      setRequireApproval(c.publishing.requireApproval);
      setEnabledPlatforms(new Set(c.publishing.enabledPlatforms));
    }).catch((err) => {
      showToast(err instanceof Error ? err.message : 'Failed to load config', 'error');
    }).finally(() => setLoading(false));
  }, []);

  function toggleFormat(f: PostFormat) {
    setFormats((prev) => {
      const next = new Set(prev);
      if (next.has(f)) {
        if (next.size === 1) return prev; // must keep at least one
        next.delete(f);
      } else {
        next.add(f);
      }
      return next;
    });
  }

  function toggleEnabledPlatform(p: 'linkedin' | 'x') {
    setEnabledPlatforms((prev) => {
      const next = new Set(prev);
      if (next.has(p)) { if (next.size === 1) return prev; next.delete(p); }
      else next.add(p);
      return next;
    });
  }

  async function handleConnect(platform: 'linkedin' | 'x') {
    setConnecting(platform);
    showToast(`Browser opening for ${platform} login — complete it in the window that appears`, 'success');
    try {
      await api.connectSession(platform);
      setSessions((prev) => ({ ...prev, [platform]: true }));
      showToast(`${platform} connected`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Connection failed', 'error');
    } finally {
      setConnecting(null);
    }
  }

  async function handleDisconnect(platform: 'linkedin' | 'x') {
    setDisconnecting(platform);
    try {
      await api.disconnectSession(platform);
      setSessions((prev) => ({ ...prev, [platform]: false }));
      showToast(`${platform} session cleared`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to disconnect', 'error');
    } finally {
      setDisconnecting(null);
    }
  }

  async function handleAddExample() {
    if (!exText.trim()) return;
    setAddingEx(true);
    try {
      const ex: FewShotExample = {
        format: exFormat,
        ...(exPlatform ? { platform: exPlatform } : {}),
        text: exText.trim(),
      };
      await api.addExample(ex);
      setExamples((prev) => [...prev, ex]);
      setExText('');
      showToast('Example added', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add example', 'error');
    } finally {
      setAddingEx(false);
    }
  }

  async function handleDeleteExample(idx: number) {
    setDeletingEx((prev) => new Set(prev).add(idx));
    try {
      await api.deleteExample(idx);
      setExamples((prev) => prev.filter((_, i) => i !== idx));
      showToast('Example removed', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete', 'error');
    } finally {
      setDeletingEx((prev) => { const n = new Set(prev); n.delete(idx); return n; });
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      await api.updateConfig({
        persona: {
          name: name.trim(),
          bio: bio.trim(),
          writingStyle: writingStyle.trim(),
          avoidPhrases: avoidPhrases.split(',').map((s) => s.trim()).filter(Boolean),
        },
        content: {
          tone: tone.trim(),
          postFormats: ALL_FORMATS.filter((f) => formats.has(f)),
          postsPerDay,
        },
        publishing: {
          dryRun,
          mockPublish,
          requireApproval,
          enabledPlatforms: (['linkedin', 'x'] as const).filter((p) => enabledPlatforms.has(p)),
        },
        llm: {
          provider,
          model: model.trim(),
        },
      });
      showToast('Settings saved', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="loading">Loading settings…</div>;
  if (!cfg) return null;

  return (
    <div className="settings-page">
      {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}

      <div className="settings-header">
        <h2>Settings</h2>
        <button className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? <><span className="spinner" />Saving…</> : 'Save Changes'}
        </button>
      </div>

      {/* Persona */}
      <section className="settings-section card">
        <h3>Persona <span className="section-hint">Shapes every post — fill this in first</span></h3>

        <div className="field-row">
          <label>Name</label>
          <input
            type="text"
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="field-row">
          <label>Bio</label>
          <textarea
            rows={3}
            placeholder="8 years building backend systems at scale. Currently focused on applied AI and LLM tooling."
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
          <p className="field-hint">Your real background — domain, years, company type, what you're working on now.</p>
        </div>

        <div className="field-row">
          <label>Writing style</label>
          <textarea
            rows={3}
            placeholder="Direct and opinionated. Short sentences. I name the actual algorithm or tradeoff — never abstract platitudes. No hedging."
            value={writingStyle}
            onChange={(e) => setWritingStyle(e.target.value)}
          />
          <p className="field-hint">Describe how you actually write. "Concise and clear" is too vague — be specific about structure and voice.</p>
        </div>

        <div className="field-row">
          <label>Avoid phrases</label>
          <input
            type="text"
            placeholder="game-changer, leverage, utilize, synergy, delve into, it's worth noting"
            value={avoidPhrases}
            onChange={(e) => setAvoidPhrases(e.target.value)}
          />
          <p className="field-hint">Comma-separated. LLM clichés to ban from every post.</p>
        </div>
      </section>

      {/* Content */}
      <section className="settings-section card">
        <h3>Content</h3>

        <div className="field-row">
          <label>Tone</label>
          <input
            type="text"
            placeholder="clear, practical, senior-engineer, human"
            value={tone}
            onChange={(e) => setTone(e.target.value)}
          />
          <p className="field-hint">Goes directly into the prompt. Be specific: "writes like someone who has been paged at 3am for this problem" beats "concise".</p>
        </div>

        <div className="field-row">
          <label>Active formats</label>
          <div className="format-toggles">
            {ALL_FORMATS.map((f) => (
              <button
                key={f}
                className={`format-toggle-btn ${formats.has(f) ? 'active' : ''}`}
                onClick={() => toggleFormat(f)}
              >
                {f}
              </button>
            ))}
          </div>
          <p className="field-hint">Enabled formats rotate during auto generation. Pick at least one.</p>
        </div>

        <div className="field-row">
          <label>Posts per day</label>
          <input
            type="number"
            min={1}
            max={10}
            value={postsPerDay}
            onChange={(e) => setPostsPerDay(Number(e.target.value))}
            style={{ width: '80px' }}
          />
        </div>
      </section>

      {/* LLM */}
      <section className="settings-section card">
        <h3>LLM <span className="section-hint">Quality ranking: claude-sonnet-4-6 `{'>'}` gpt-4o `{'>'}` gemini-2.0-flash</span></h3>

        <div className="field-row">
          <label>Provider</label>
          <select value={provider} onChange={(e) => setProvider(e.target.value)}>
            {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        <div className="field-row">
          <label>Model</label>
          <input
            type="text"
            placeholder="e.g. claude-sonnet-4-6, gpt-4o, gemini-2.0-flash"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </div>

        <p className="field-hint api-key-hint">
          API keys are set in <code>.env</code> — not stored here. Set <code>ANTHROPIC_API_KEY</code>, <code>OPENAI_API_KEY</code>, or <code>GEMINI_API_KEY</code> as needed.
        </p>
      </section>

      {/* Publishing */}
      <section className="settings-section card">
        <h3>Publishing</h3>

        <div className="field-row">
          <label>Enabled platforms</label>
          <div className="platform-toggles">
            {(['linkedin', 'x'] as const).map((p) => (
              <button
                key={p}
                className={`format-toggle-btn ${enabledPlatforms.has(p) ? 'active' : ''}`}
                onClick={() => toggleEnabledPlatform(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="toggle-rows">
          <label className="toggle-row">
            <div className="toggle-info">
              <span className="toggle-label">Dry run</span>
              <span className="toggle-desc">Generate drafts but never publish — safe to leave ON while testing</span>
            </div>
            <button
              className={`toggle-switch ${dryRun ? 'on' : 'off'}`}
              onClick={() => setDryRun((v) => !v)}
              role="switch"
              aria-checked={dryRun}
            >
              <span className="toggle-knob" />
            </button>
          </label>

          <label className="toggle-row">
            <div className="toggle-info">
              <span className="toggle-label">Mock publish</span>
              <span className="toggle-desc">Simulate publishing without opening a browser — turn OFF to publish for real</span>
            </div>
            <button
              className={`toggle-switch ${mockPublish ? 'on' : 'off'}`}
              onClick={() => setMockPublish((v) => !v)}
              role="switch"
              aria-checked={mockPublish}
            >
              <span className="toggle-knob" />
            </button>
          </label>

          <label className="toggle-row">
            <div className="toggle-info">
              <span className="toggle-label">Require approval</span>
              <span className="toggle-desc">Only publish drafts you explicitly approved — recommended when publishing for real</span>
            </div>
            <button
              className={`toggle-switch ${requireApproval ? 'on' : 'off'}`}
              onClick={() => setRequireApproval((v) => !v)}
              role="switch"
              aria-checked={requireApproval}
            >
              <span className="toggle-knob" />
            </button>
          </label>
        </div>

        {(!mockPublish || !dryRun) && (
          <p className="field-hint" style={{ color: 'var(--warning)' }}>
            Real publishing is active. Make sure you're connected below and have approved the drafts you want to post.
          </p>
        )}
      </section>

      {/* Sessions */}
      <section className="settings-section card">
        <h3>
          Platform Sessions
          <span className="section-hint">One-time login per platform — session persists across restarts</span>
        </h3>

        <p className="field-hint">
          Click Connect to open a browser window. Log in manually (or set <code>LINKEDIN_EMAIL</code> / <code>LINKEDIN_PASSWORD</code> / <code>X_USERNAME</code> / <code>X_PASSWORD</code> in <code>.env</code> for auto-fill). The session is saved and reused for all future publishes.
        </p>

        <div className="session-list">
          {(['linkedin', 'x'] as const).map((platform) => {
            const connected = sessions[platform];
            const isConnecting = connecting === platform;
            const isDisconnecting = disconnecting === platform;
            return (
              <div key={platform} className="session-row">
                <div className="session-platform">
                  <span className={`session-dot ${connected ? 'connected' : 'disconnected'}`} />
                  <span className="session-name">{platform}</span>
                  <span className="session-status">{connected ? 'Connected' : 'Not connected'}</span>
                </div>
                <div className="session-actions">
                  {connected ? (
                    <button
                      className="btn-danger"
                      onClick={() => handleDisconnect(platform)}
                      disabled={isDisconnecting || isConnecting}
                    >
                      {isDisconnecting ? '…' : 'Disconnect'}
                    </button>
                  ) : (
                    <button
                      className="btn-secondary"
                      onClick={() => handleConnect(platform)}
                      disabled={isConnecting || isDisconnecting}
                    >
                      {isConnecting
                        ? <><span className="spinner" />Waiting for login…</>
                        : 'Connect'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Examples */}
      <section className="settings-section card">
        <h3>
          Few-shot Examples
          <span className="section-hint">Highest leverage quality improvement — the LLM mirrors these</span>
        </h3>

        {/* Add form */}
        <div className="example-add-form">
          <div className="example-add-meta">
            <select value={exFormat} onChange={(e) => setExFormat(e.target.value as PostFormat)}>
              {ALL_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <select value={exPlatform} onChange={(e) => setExPlatform(e.target.value as 'linkedin' | 'x' | '')}>
              <option value="linkedin">linkedin</option>
              <option value="x">x</option>
              <option value="">any platform</option>
            </select>
          </div>
          <textarea
            rows={5}
            placeholder="Paste a real post you wrote or would be proud to post. The LLM will copy its voice and structure."
            value={exText}
            onChange={(e) => setExText(e.target.value)}
          />
          <button
            className="btn-secondary"
            onClick={handleAddExample}
            disabled={addingEx || !exText.trim()}
          >
            {addingEx ? <><span className="spinner" />Adding…</> : '+ Add Example'}
          </button>
        </div>

        {/* List */}
        {examples.length === 0 ? (
          <p className="field-hint">No examples yet. Add at least one per format you use.</p>
        ) : (
          <div className="example-list">
            {examples.map((ex, idx) => (
              <div key={idx} className="example-item">
                <div className="example-item-meta">
                  <span className="badge badge-format">{ex.format}</span>
                  {ex.platform && <span className={`badge badge-${ex.platform}`}>{ex.platform}</span>}
                </div>
                <pre className="example-item-text">{ex.text}</pre>
                <button
                  className="btn-danger example-delete"
                  onClick={() => handleDeleteExample(idx)}
                  disabled={deletingEx.has(idx)}
                >
                  {deletingEx.has(idx) ? '…' : 'Remove'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
