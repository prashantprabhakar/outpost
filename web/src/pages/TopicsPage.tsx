import { useState, useEffect, useCallback } from 'react';
import { api, type Topic } from '../api/client.ts';
import './TopicsPage.css';

const CATEGORIES = ['ai', 'software-engineering', 'career', 'systems'] as const;

export default function TopicsPage() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  // Add form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('software-engineering');
  const [adding, setAdding] = useState(false);

  function showToast(msg: string, type: 'success' | 'error') {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }

  const loadTopics = useCallback(async () => {
    try {
      const data = await api.getTopics();
      setTopics(data.topics);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load topics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTopics();
  }, [loadTopics]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    setAdding(true);
    try {
      await api.addTopic({ title: title.trim(), category });
      setTitle('');
      showToast('Topic added', 'success');
      await loadTopics();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add topic', 'error');
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete(id: string, topicTitle: string) {
    if (!confirm(`Delete topic: "${topicTitle}"?`)) return;

    setDeleting((prev) => new Set(prev).add(id));
    try {
      await api.deleteTopic(id);
      showToast('Topic deleted', 'success');
      await loadTopics();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete topic', 'error');
    } finally {
      setDeleting((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  const byCategory = CATEGORIES.map((cat) => ({
    cat,
    items: topics.filter((t) => t.category === cat),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="topics-page">
      {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}

      <div className="topics-header">
        <h2>Topics <span className="topics-count">{topics.length}</span></h2>
      </div>

      <form className="add-topic-form card" onSubmit={handleAdd}>
        <div className="add-topic-fields">
          <input
            type="text"
            placeholder="Topic title (e.g. What is vector search?)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button type="submit" className="btn-primary" disabled={adding || !title.trim()}>
            {adding ? <><span className="spinner" />Adding…</> : 'Add Topic'}
          </button>
        </div>
      </form>

      {loading && <div className="loading">Loading topics…</div>}
      {error && <div className="error-msg">{error}</div>}

      {!loading && !error && topics.length === 0 && (
        <div className="empty-state">
          <p>No topics yet. Add your first one above.</p>
        </div>
      )}

      {byCategory.map(({ cat, items }) => (
        <div key={cat} className="topic-group">
          <h3 className="topic-group-title">{cat}</h3>
          <div className="topic-list">
            {items.map((topic) => (
              <div key={topic.id} className="topic-item card">
                <div className="topic-item-body">
                  <span className="topic-item-title">{topic.title}</span>
                  {topic.tags && topic.tags.length > 0 && (
                    <div className="topic-tags">
                      {topic.tags.map((tag) => (
                        <span key={tag} className="topic-tag">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="topic-item-meta">
                  <span className="topic-item-date">{topic.createdAt.slice(0, 10)}</span>
                  <button
                    className="btn-danger"
                    onClick={() => handleDelete(topic.id, topic.title)}
                    disabled={deleting.has(topic.id)}
                    aria-label={`Delete ${topic.title}`}
                  >
                    {deleting.has(topic.id) ? '…' : 'Delete'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
