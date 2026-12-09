/** In-memory cache whose entries expire after `ttlMs`. Lives as long as the server process. */
export class TtlCache<V> {
  private readonly entries = new Map<string, { at: number; value: V }>();
  constructor(private readonly ttlMs: number) {}

  /** The fresh entry for `key`, with the time it was stored. */
  get(key: string): { at: number; value: V } | undefined {
    const hit = this.entries.get(key);
    return hit && Date.now() - hit.at < this.ttlMs ? hit : undefined;
  }

  set(key: string, value: V) {
    const entry = { at: Date.now(), value };
    this.entries.set(key, entry);
    return entry;
  }
}

/** Cache for values derived from a file: an entry stays valid while the file's mtime is unchanged. */
export class FileCache<V> {
  private readonly entries = new Map<string, { mtime: number; value: V }>();

  async getOrBuild(file: string, mtime: number, build: () => V | Promise<V>): Promise<V> {
    const hit = this.entries.get(file);
    if (hit?.mtime === mtime) return hit.value;
    const value = await build();
    this.entries.set(file, { mtime, value });
    return value;
  }

  /** Synchronous variant for builders that do not await. */
  getOrBuildSync(file: string, mtime: number, build: () => V): V {
    const hit = this.entries.get(file);
    if (hit?.mtime === mtime) return hit.value;
    const value = build();
    this.entries.set(file, { mtime, value });
    return value;
  }

  /** Drops entries for files that no longer exist. */
  retain(files: Iterable<string>) {
    const keep = new Set(files);
    for (const key of this.entries.keys()) if (!keep.has(key)) this.entries.delete(key);
  }

  values() {
    return this.entries.values();
  }
}
