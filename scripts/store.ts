import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type _Object,
} from '@aws-sdk/client-s3';

export const md5 = (body: Uint8Array | string): string => createHash('md5').update(body).digest('hex');

export interface PutOptions {
  contentType: string;
  cacheControl?: string;
}

export interface Store {
  /** Returns key -> md5 of the stored object for every key under the prefix. */
  list(prefix: string): Promise<Map<string, string>>;
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, body: Uint8Array | string, options: PutOptions): Promise<void>;
}

/** A directory that mirrors the bucket layout. Used for local runs and tests. */
export class DirectoryStore implements Store {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  async list(prefix: string): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const walk = async (dir: string): Promise<void> => {
      let names: string[];
      try {
        names = await readdir(dir);
      } catch {
        return;
      }
      for (const name of names) {
        const full = path.join(dir, name);
        if ((await stat(full)).isDirectory()) await walk(full);
        else {
          const key = path.relative(this.root, full).split(path.sep).join('/');
          if (key.startsWith(prefix)) result.set(key, md5(await readFile(full)));
        }
      }
    };
    await walk(this.root);
    return result;
  }

  async get(key: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(path.join(this.root, key)));
    } catch {
      return null;
    }
  }

  async put(key: string, body: Uint8Array | string): Promise<void> {
    const file = path.join(this.root, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

/** Cloudflare R2 through its S3-compatible API. */
export class R2Store implements Store {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: R2Config) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    });
  }

  async list(prefix: string): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      for (const object of (page.Contents ?? []) as _Object[]) {
        // Single-part uploads have the md5 as ETag.
        if (object.Key) result.set(object.Key, (object.ETag ?? '').replaceAll('"', ''));
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return result;
  }

  async get(key: string): Promise<Uint8Array | null> {
    try {
      const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return response.Body ? await response.Body.transformToByteArray() : null;
    } catch (error) {
      if ((error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async put(key: string, body: Uint8Array | string, options: PutOptions): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: options.contentType,
        CacheControl: options.cacheControl,
      }),
    );
  }
}

/** Builds the store selected by `--target`: `r2` (credentials from env) or `dir:<path>`. */
export function openStore(target: string, env: NodeJS.ProcessEnv = process.env): Store {
  if (target.startsWith('dir:')) return new DirectoryStore(target.slice(4));
  if (target === 'r2') {
    const need = (name: string): string => {
      const value = env[name];
      if (!value) throw new Error(`Missing environment variable ${name}`);
      return value;
    };
    return new R2Store({
      accountId: need('R2_ACCOUNT_ID'),
      accessKeyId: need('R2_ACCESS_KEY_ID'),
      secretAccessKey: need('R2_SECRET_ACCESS_KEY'),
      bucket: need('R2_BUCKET'),
    });
  }
  throw new Error(`Unknown target "${target}". Use "r2" or "dir:<path>".`);
}
