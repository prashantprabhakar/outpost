export type PostFormat =
  | 'standard'
  | 'hot-take'
  | 'tutorial'
  | 'common-mistake'
  | 'question'
  | 'comparison'
  | 'thread'
  | 'explainer';

export type DraftStatus = 'generated' | 'approved' | 'rejected' | 'published';

export interface Topic {
  id: string;
  title: string;
  category: string;
  tags?: string[];
  createdAt: string;
}

export interface Draft {
  id: string;
  topicId: string;
  topicTitle: string;
  platform: 'linkedin' | 'x';
  format: PostFormat;
  content: string;
  status: DraftStatus;
  reason?: string;
  createdAt: string;
}

export interface Publication {
  id: string;
  draftId: string;
  platform: string;
  status: 'published' | 'failed';
  postUrl?: string;
  externalId?: string;
  error?: string;
  createdAt: string;
}

export interface DashboardPost {
  draft: Draft;
  publication?: Publication;
  topic?: Topic;
}

export interface PostsSummary {
  total: number;
  generated: number;
  approved: number;
  published: number;
  rejected: number;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text();
    let message: string;
    try {
      message = (JSON.parse(body) as { error: string }).error;
    } catch {
      message = body || `HTTP ${res.status}`;
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getPosts(): Promise<{ posts: DashboardPost[]; summary: PostsSummary }> {
    return request('/api/posts');
  },

  publishDraft(id: string): Promise<{ draft: Draft; publication?: Publication; mode: 'dry-run' | 'mock' | 'real' }> {
    return request(`/api/posts/${id}/publish`, { method: 'POST' });
  },

  approveDraft(id: string): Promise<{ draft: Draft }> {
    return request(`/api/posts/${id}/approve`, { method: 'POST' });
  },

  rejectDraft(id: string, reason?: string): Promise<{ draft: Draft }> {
    return request(`/api/posts/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  regenerateDraft(id: string): Promise<{ draft: Draft }> {
    return request(`/api/posts/${id}/regenerate`, { method: 'POST' });
  },

  updateDraftContent(id: string, content: string): Promise<{ draft: Draft }> {
    return request(`/api/posts/${id}/content`, {
      method: 'PATCH',
      body: JSON.stringify({ content }),
    });
  },

  generate(opts?: {
    topicId?: string;
    format?: PostFormat;
    platforms?: ('linkedin' | 'x')[];
  }): Promise<{ drafts: Draft[]; rejections: unknown[] }> {
    return request('/api/generate', {
      method: 'POST',
      body: JSON.stringify(opts ?? {}),
    });
  },

  getTopics(): Promise<{ topics: Topic[] }> {
    return request('/api/topics');
  },

  addTopic(data: { title: string; category: string; tags?: string[] }): Promise<{ topic: Topic }> {
    return request('/api/topics', { method: 'POST', body: JSON.stringify(data) });
  },

  deleteTopic(id: string): Promise<{ success: boolean }> {
    return request(`/api/topics/${id}`, { method: 'DELETE' });
  },

  getConfig(): Promise<{ config: unknown }> {
    return request('/api/config');
  },

  updateConfig(patch: unknown): Promise<{ ok: boolean }> {
    return request('/api/config', { method: 'PUT', body: JSON.stringify(patch) });
  },

  getExamples(): Promise<{ examples: FewShotExample[] }> {
    return request('/api/examples');
  },

  addExample(ex: Omit<FewShotExample, never>): Promise<{ example: FewShotExample; index: number }> {
    return request('/api/examples', { method: 'POST', body: JSON.stringify(ex) });
  },

  deleteExample(index: number): Promise<{ success: boolean }> {
    return request(`/api/examples/${index}`, { method: 'DELETE' });
  },

  getSessions(): Promise<{ linkedin: { connected: boolean }; x: { connected: boolean } }> {
    return request('/api/sessions');
  },

  connectSession(platform: 'linkedin' | 'x'): Promise<{ connected: boolean }> {
    return request(`/api/sessions/${platform}/connect`, { method: 'POST' });
  },

  disconnectSession(platform: 'linkedin' | 'x'): Promise<{ success: boolean }> {
    return request(`/api/sessions/${platform}`, { method: 'DELETE' });
  },
};

export interface FewShotExample {
  format: PostFormat;
  platform?: 'linkedin' | 'x';
  text: string;
}
