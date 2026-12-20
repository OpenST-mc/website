interface StoredObject {
  bytes: Blob;
  size: number;
  httpMetadata: { contentType?: string; contentDisposition?: string };
  customMetadata: Record<string, string>;
}

/** Local object storage with fresh streams for every read. */
export class TestBucket {
  readonly objects = new Map<string, StoredObject>();
  failWriteAt = 0;
  writes = 0;
  failRead = false;

  async put(
    key: string,
    bytes: Blob,
    options: Pick<StoredObject, 'httpMetadata' | 'customMetadata'>,
  ): Promise<StoredObject> {
    this.writes += 1;
    if (this.writes === this.failWriteAt) throw new Error('Private storage details');
    const object = { bytes, size: bytes.size, ...options };
    this.objects.set(key, object);
    return object;
  }

  async head(key: string): Promise<Omit<StoredObject, 'bytes'> | null> {
    if (this.failRead) throw new Error('Private storage details');
    const object = this.objects.get(key);
    if (!object) return null;
    return { size: object.size, httpMetadata: object.httpMetadata, customMetadata: object.customMetadata };
  }

  async get(key: string) {
    const object = await this.head(key);
    return object ? { ...object, body: this.objects.get(key)!.bytes.stream() } : null;
  }
}
