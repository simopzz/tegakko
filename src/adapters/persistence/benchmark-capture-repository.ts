import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CaptureDraft } from '../../domain/benchmark-capture';
import type { BenchmarkCaptureRepository } from '../../ports/benchmark-capture-repository';

const DB_NAME = 'tegakko-benchmark-capture';
const DB_VERSION = 1;
const STORE = 'drafts';

interface BenchmarkCaptureDb extends DBSchema {
  drafts: {
    key: string;
    value: CaptureDraft;
  };
}

export class IdbBenchmarkCaptureRepository implements BenchmarkCaptureRepository {
  private database: Promise<IDBPDatabase<BenchmarkCaptureDb>> | undefined;

  async load(): Promise<CaptureDraft | null> {
    return (await (await this.db()).get(STORE, 'active')) ?? null;
  }

  async save(draft: CaptureDraft): Promise<void> {
    await (await this.db()).put(STORE, draft, 'active');
  }

  async clear(): Promise<void> {
    await (await this.db()).delete(STORE, 'active');
  }

  private db(): Promise<IDBPDatabase<BenchmarkCaptureDb>> {
    this.database ??= openDB<BenchmarkCaptureDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore(STORE);
      },
    });
    return this.database;
  }
}
