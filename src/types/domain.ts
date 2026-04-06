export type Platform = 'linkedin' | 'x';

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
export type PublicationStatus = 'published' | 'failed';
export type RunCommand = 'init' | 'generate' | 'publish' | 'run-daily';
export type RunStatus = 'ok' | 'failed';
export type TopicCategory = 'ai' | 'software-engineering' | 'career' | 'systems';

export interface Topic {
  id: string;
  title: string;
  category: TopicCategory;
  tags?: string[];
  preferredFormat?: PostFormat;
  createdAt: string;
}

export interface Draft {
  id: string;
  topicId: string;
  topicTitle: string;
  platform: Platform;
  format: PostFormat;
  content: string;
  status: DraftStatus;
  reason?: string;
  createdAt: string;
}

export interface PublicationRecord {
  id: string;
  draftId: string;
  platform: Platform;
  status: PublicationStatus;
  postUrl?: string;
  externalId?: string;
  error?: string;
  createdAt: string;
}

export interface RunRecord {
  id: string;
  command: RunCommand;
  status: RunStatus;
  postsAttempted: number;
  postsPublished: number;
  error?: string;
  createdAt: string;
}

export interface Feedback {
  id: string;
  draftId: string;
  platform: Platform;
  comment: string;
  rating?: number;
  createdAt: string;
}

export interface FewShotExample {
  format: PostFormat;
  platform?: Platform;
  text: string;
}

export interface DashboardPost {
  draft: Draft;
  publication?: PublicationRecord;
  topic?: Topic;
}

export interface AppConfig {
  llm: {
    provider: 'github-copilot' | 'openai' | 'anthropic' | 'ollama' | 'gemini' | 'mock';
    model: string;
    apiKey?: string;
    ollamaBaseUrl?: string;
  };
  persona: {
    name?: string;
    bio?: string;
    writingStyle?: string;
    avoidPhrases?: string[];
  };
  content: {
    postsPerDay: number;
    tone: string;
    language: 'english';
    hashtagsEnabled: boolean;
    includeCTA: boolean;
    avoidRecentTopicDays: number;
    postFormats: PostFormat[];
  };
  publishing: {
    dryRun: boolean;
    requireApproval: boolean;
    timezone: string;
    enabledPlatforms: Platform[];
    xThreadMode: boolean;
    mockPublish: boolean;
  };
  limits: {
    x: { min: number; max: number };
    linkedin: { min: number; max: number };
  };
}

export interface GenerationResult {
  drafts: Draft[];
  rejections: Array<{ topic: Topic; platform: Platform; reason: string }>;
}

export interface Publisher {
  publish(draft: Draft): Promise<PublishResult>;
}

export interface PublishResult {
  success: boolean;
  postUrl?: string;
  externalId?: string;
  error?: string;
}

export interface Repositories {
  topics: TopicRepository;
  drafts: DraftRepository;
  publications: PublicationRepository;
  runs: RunRepository;
}

export interface TopicRepository {
  findAll(): Topic[];
  findById(id: string): Topic | undefined;
  insert(topic: Omit<Topic, 'id' | 'createdAt'>): Topic;
  deleteById(id: string): boolean;
}

export interface DraftRepository {
  findAll(): Draft[];
  findById(id: string): Draft | undefined;
  findByStatus(status: DraftStatus): Draft[];
  findRecent(limit: number): Draft[];
  insert(draft: Omit<Draft, 'id' | 'createdAt'>): Draft;
  updateStatus(id: string, status: DraftStatus, reason?: string): boolean;
  updateContent(id: string, content: string): boolean;
}

export interface PublicationRepository {
  findAll(): PublicationRecord[];
  findByDraftId(draftId: string): PublicationRecord | undefined;
  insert(record: Omit<PublicationRecord, 'id' | 'createdAt'>): PublicationRecord;
}

export interface RunRepository {
  insert(record: Omit<RunRecord, 'id' | 'createdAt'>): RunRecord;
  findRecent(limit: number): RunRecord[];
}
