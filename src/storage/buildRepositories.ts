import type Database from 'better-sqlite3';
import type { Repositories } from '../types/domain.js';
import { createTopicRepository } from './repositories/topicRepository.js';
import { createDraftRepository } from './repositories/draftRepository.js';
import { createPublicationRepository } from './repositories/publicationRepository.js';
import { createRunRepository } from './repositories/runRepository.js';

export function buildRepositories(db: Database.Database): Repositories {
  return {
    topics: createTopicRepository(db),
    drafts: createDraftRepository(db),
    publications: createPublicationRepository(db),
    runs: createRunRepository(db),
  };
}
