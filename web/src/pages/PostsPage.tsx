import { useState, useEffect, useCallback } from 'react';
import { api, type DashboardPost, type PostsSummary, type DraftStatus, type PostFormat, type Topic } from '../api/client.ts';
import './PostsPage.css';

type Filter = 'all' | DraftStatus;

const FORMAT_OPTIONS: { value: PostFormat; label: string; desc: string }[] = [
  { value: 'explainer',      label: 'Explainer',      desc: 'Teach a concept in depth' },
  { value: 'standard',       label: 'Standard',       desc: 'Hook → insight → example → takeaway' },
  { value: 'hot-take',       label: 'Hot Take',       desc: 'Contrarian opinion, under 220 chars' },
  { value: 'tutorial',       label: 'Tutorial',       desc: '3-step mini how-to with code' },
  { value: 'comparison',     label: 'Comparison',     desc: 'X vs Y with real tradeoffs' },
  { value: 'common-mistake', label: 'Common Mistake', desc: 'Wrong approach → right approach' },
];

export default function PostsPage() {
  const [posts, setPosts] = useState<DashboardPost[]>([]);
  const [summary, setSummary] = useState<PostsSummary | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [generating, setGenerating] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Modal state
  const [topics, setTopics] = useState<Topic[]>([]);
  const [topicId, setTopicId] = useState<string>('');
  const [format, setFormat] = useState<PostFormat | ''>('');
  const [platforms, setPlatforms] = useState<Set<'linkedin' | 'x'>>(new Set(['linkedin', 'x']));

  const loadPosts = useCallback(async () => {
    try {
      const data = await api.getPosts();
      setPosts(data.posts);
      setSummary(data.summary);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load posts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  async function openModal() {
    const data = await api.getTopics();
    setTopics(data.topics);
    setTopicId('');
    setFormat('');
    setPlatforms(new Set(['linkedin', 'x']));
    setShowModal(true);
  }

  function showToast(msg: string, type: 'success' | 'error') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  }

  function withBusy(id: string, fn: () => Promise<void>) {
    return async () => {
      setBusy((prev) => new Set(prev).add(id));
      try {
        await fn();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Something went wrong', 'error');
      } finally {
        setBusy((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    };
  }

  async function handleGenerate() {
    setGenerating(true);
    setShowModal(false);
    try {
      const result = await api.generate({
        topicId: topicId || undefined,
        format: format || undefined,
        platforms: platforms.size === 2 ? undefined : [...platforms],
      });
      const count = result.drafts.length;
      showToast(
        count > 0 ? `Generated ${count} draft(s)` : 'No new drafts (check topic bank or quality gate)',
        count > 0 ? 'success' : 'error',
      );
      await loadPosts();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Generation failed', 'error');
    } finally {
      setGenerating(false);
    }
  }

  function togglePlatform(p: 'linkedin' | 'x') {
    setPlatforms((prev) => {
      const next = new Set(prev);
      if (next.has(p)) {
        if (next.size === 1) return prev; // must keep at least one
        next.delete(p);
      } else {
        next.add(p);
      }
      return next;
    });
  }

  const FILTERS: Filter[] = ['all', 'generated', 'approved', 'published', 'rejected'];
  const filtered = posts.filter((p) => filter === 'all' || p.draft.status === filter);

  function summaryCount(f: Filter): number {
    if (!summary) return 0;
    if (f === 'all') return summary.total;
    return summary[f] ?? 0;
  }

  return (
    <div className="posts-page">
      {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}

      <div className="posts-toolbar">
        <div className="posts-filters">
          {FILTERS.map((f) => (
            <button
              key={f}
              className={`filter-btn ${filter === f ? 'active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f}
              <span className="filter-count">{summaryCount(f)}</span>
            </button>
          ))}
        </div>
        <button className="btn-primary" onClick={openModal} disabled={generating}>
          {generating ? <><span className="spinner" />Generating…</> : '+ Generate'}
        </button>
      </div>

      {loading && <div className="loading">Loading posts…</div>}
      {error && <div className="error-msg">{error}</div>}

      {!loading && !error && filtered.length === 0 && (
        <div className="empty-state">
          <p>No posts yet.</p>
          <p>Click <strong>+ Generate</strong> to create your first posts.</p>
        </div>
      )}

      <div className="posts-grid">
        {filtered.map((item) => (
          <PostCard
            key={item.draft.id}
            item={item}
            isBusy={busy.has(item.draft.id)}
            onPublish={withBusy(item.draft.id, async () => {
              const result = await api.publishDraft(item.draft.id);
              if (result.mode === 'dry-run') {
                showToast('Dry run — post was not published. Disable Dry Run in Settings.', 'error');
              } else if (result.mode === 'mock') {
                showToast('Mock publish — simulated only, no real post created. Disable Mock Publish in Settings.', 'error');
              } else {
                const url = result.publication?.postUrl;
                showToast(url ? `Published! ${url}` : `Published to ${item.draft.platform}`, 'success');
              }
              await loadPosts();
            })}
            onApprove={withBusy(item.draft.id, async () => {
              await api.approveDraft(item.draft.id);
              showToast('Draft approved', 'success');
              await loadPosts();
            })}
            onReject={withBusy(item.draft.id, async () => {
              await api.rejectDraft(item.draft.id, 'Manually rejected');
              showToast('Draft rejected', 'success');
              await loadPosts();
            })}
            onRegenerate={withBusy(item.draft.id, async () => {
              await api.regenerateDraft(item.draft.id);
              showToast('Regenerated — new draft created', 'success');
              await loadPosts();
            })}
            onContentSaved={(newContent) => {
              setPosts((prev) =>
                prev.map((p) =>
                  p.draft.id === item.draft.id
                    ? { ...p, draft: { ...p.draft, content: newContent } }
                    : p,
                ),
              );
              showToast('Draft saved', 'success');
            }}
          />
        ))}
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Generate Draft</h2>
              <button className="modal-close btn-ghost" onClick={() => setShowModal(false)}>✕</button>
            </div>

            <div className="modal-body">
              {/* Topic */}
              <div className="modal-field">
                <label>Topic</label>
                <select value={topicId} onChange={(e) => setTopicId(e.target.value)}>
                  <option value="">Auto — system picks</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
              </div>

              {/* Format */}
              <div className="modal-field">
                <label>Format</label>
                <div className="format-pills">
                  <button
                    className={`format-pill ${format === '' ? 'active' : ''}`}
                    onClick={() => setFormat('')}
                  >
                    <span className="pill-label">Auto</span>
                    <span className="pill-desc">System rotates formats</span>
                  </button>
                  {FORMAT_OPTIONS.map((f) => (
                    <button
                      key={f.value}
                      className={`format-pill ${format === f.value ? 'active' : ''}`}
                      onClick={() => setFormat(f.value)}
                    >
                      <span className="pill-label">{f.label}</span>
                      <span className="pill-desc">{f.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Platform */}
              <div className="modal-field">
                <label>Platform</label>
                <div className="platform-toggles">
                  {(['linkedin', 'x'] as const).map((p) => (
                    <button
                      key={p}
                      className={`platform-toggle ${platforms.has(p) ? 'active' : ''}`}
                      onClick={() => togglePlatform(p)}
                    >
                      <span className={`badge badge-${p}`}>{p}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
              <button
                className="btn-primary"
                onClick={handleGenerate}
                disabled={platforms.size === 0}
              >
                Generate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PostCard({
  item,
  isBusy,
  onPublish,
  onApprove,
  onReject,
  onRegenerate,
  onContentSaved,
}: {
  item: DashboardPost;
  isBusy: boolean;
  onPublish: () => void;
  onApprove: () => void;
  onReject: () => void;
  onRegenerate: () => void;
  onContentSaved: (newContent: string) => void;
}) {
  const { draft, publication } = item;
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(draft.content);
  const [saving, setSaving] = useState(false);

  const previewLen = 200;
  const needsExpand = !editing && draft.content.length > previewLen;
  const displayContent =
    expanded ? draft.content : draft.content.slice(0, previewLen) + (needsExpand ? '…' : '');

  function startEdit() {
    setEditText(draft.content);
    setExpanded(false);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setEditText(draft.content);
  }

  async function saveEdit() {
    if (!editText.trim() || editText === draft.content) { setEditing(false); return; }
    setSaving(true);
    try {
      await api.updateDraftContent(draft.id, editText);
      onContentSaved(editText);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  const canEdit = draft.status !== 'published';

  return (
    <div className={`post-card card ${draft.status}`}>
      <div className="post-card-header">
        <div className="post-card-meta">
          <span className={`badge badge-${draft.platform}`}>{draft.platform}</span>
          <span className={`badge badge-format`}>{draft.format}</span>
          <span className={`badge badge-${draft.status}`}>{draft.status}</span>
        </div>
        <span className="post-card-date">{draft.createdAt.slice(0, 10)}</span>
      </div>

      <div className="post-card-topic">{draft.topicTitle}</div>

      <div className="post-card-content">
        {editing ? (
          <textarea
            className="edit-textarea"
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            rows={10}
            autoFocus
          />
        ) : (
          <>
            <pre>{displayContent}</pre>
            {needsExpand && (
              <button className="btn-ghost expand-btn" onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Show less' : 'Show more'}
              </button>
            )}
          </>
        )}
      </div>

      {draft.reason && !editing && <div className="post-card-reason">⚠ {draft.reason}</div>}

      {publication?.postUrl && !editing && (
        <div className="post-card-link">
          <a href={publication.postUrl} target="_blank" rel="noopener noreferrer">
            View post ↗
          </a>
        </div>
      )}

      <div className="post-card-actions">
        {editing ? (
          <>
            <button className="btn-primary" onClick={saveEdit} disabled={saving || !editText.trim()}>
              {saving ? <><span className="spinner" />Saving…</> : 'Save'}
            </button>
            <button className="btn-ghost" onClick={cancelEdit} disabled={saving}>Cancel</button>
          </>
        ) : (
          <>
            {(draft.status === 'generated' || draft.status === 'approved') && (
              <button className="btn-primary" onClick={onPublish} disabled={isBusy}>
                {isBusy ? <><span className="spinner" />Publishing…</> : 'Publish'}
              </button>
            )}
            {draft.status === 'generated' && (
              <button className="btn-secondary" onClick={onApprove} disabled={isBusy}>Approve</button>
            )}
            {(draft.status === 'generated' || draft.status === 'approved') && (
              <button className="btn-ghost" onClick={onReject} disabled={isBusy}>Reject</button>
            )}
            {draft.status === 'rejected' && (
              <button className="btn-secondary" onClick={onRegenerate} disabled={isBusy}>
                {isBusy ? <><span className="spinner" />Regenerating…</> : 'Regenerate'}
              </button>
            )}
            {canEdit && (
              <button className="btn-ghost" onClick={startEdit} disabled={isBusy}>Edit</button>
            )}
            <button className="btn-ghost" onClick={() => navigator.clipboard.writeText(draft.content)}>
              Copy
            </button>
          </>
        )}
      </div>
    </div>
  );
}
