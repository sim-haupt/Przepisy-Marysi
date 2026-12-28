import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Env } from "./env";
import { AppError } from "./lib/app-error";

/** Private object storage. Only the API reaches it, and nothing in it has a public address. */
export interface FileStorage {
  /** Stores a new file. Keys are never used twice, so nothing is ever replaced. */
  put(key: string, data: Buffer): Promise<void>;
  open(key: string): Promise<{ stream: Readable; byteSize: number | undefined }>;
  read(key: string): Promise<Buffer>;
  /** The size of every stored file by its key. */
  sizes(): Promise<Map<string, number>>;
  /** Also succeeds when the file does not exist. */
  remove(key: string): Promise<void>;
}

export type StorageSettings = Pick<
  Env,
  | "S3_ENDPOINT"
  | "S3_REGION"
  | "S3_BUCKET"
  | "S3_ACCESS_KEY_ID"
  | "S3_SECRET_ACCESS_KEY"
  | "S3_FORCE_PATH_STYLE"
>;

/** Shorter than the time limit of the database transaction that deletes a file. */
const DELETE_TIMEOUT_MS = 8_000;
const TIMEOUT_MS = 60_000;

export function createS3Client(settings: StorageSettings): S3Client {
  return new S3Client({
    endpoint: settings.S3_ENDPOINT,
    region: settings.S3_REGION,
    forcePathStyle: settings.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: settings.S3_ACCESS_KEY_ID,
      secretAccessKey: settings.S3_SECRET_ACCESS_KEY,
    },
    // Not every S3-compatible service knows the newer checksums of Amazon. `put` sends an
    // older one that all of them check.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    requestHandler: { connectionTimeout: 5_000, requestTimeout: TIMEOUT_MS },
  });
}

export function createStorage(settings: StorageSettings): FileStorage {
  const client = createS3Client(settings);
  const Bucket = settings.S3_BUCKET;

  async function open(key: string) {
    const { Body, ContentLength } = await client
      .send(new GetObjectCommand({ Bucket, Key: key }))
      .catch(refuse);
    return { stream: Body as Readable, byteSize: ContentLength };
  }

  return {
    async put(key, data) {
      const command = new PutObjectCommand({
        Bucket,
        Key: key,
        Body: data,
        ContentLength: data.length,
        // The storage refuses a file that arrives damaged.
        ContentMD5: createHash("md5").update(data).digest("base64"),
        // Some services change files that they recognize by their type. The real type is in
        // the database.
        ContentType: "application/octet-stream",
      });
      await client.send(command).catch(refuse);
    },
    open,
    async read(key) {
      const { stream } = await open(key);
      const parts: Buffer[] = [];
      try {
        for await (const part of stream) parts.push(part as Buffer);
      } catch (error) {
        refuse(error);
      }
      return Buffer.concat(parts);
    },
    async sizes() {
      const sizes = new Map<string, number>();
      let ContinuationToken: string | undefined;
      do {
        const page = await client
          .send(new ListObjectsV2Command({ Bucket, ContinuationToken }))
          .catch(refuse);
        for (const { Key, Size } of page.Contents ?? []) sizes.set(Key!, Size ?? 0);
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return sizes;
    },
    async remove(key) {
      await client
        .send(new DeleteObjectCommand({ Bucket, Key: key }), {
          abortSignal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
        })
        .catch(refuse);
    },
  };
}

/** Creates the bucket of a local development storage if it does not exist. */
export async function createMissingBucket(settings: StorageSettings): Promise<void> {
  const client = createS3Client(settings);
  const Bucket = settings.S3_BUCKET;
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } catch (error) {
    if ((error as Error).name !== "NotFound") throw error;
    await client.send(new CreateBucketCommand({ Bucket }));
  } finally {
    client.destroy();
  }
}

function refuse(cause: unknown): never {
  throw new AppError("STORAGE_UNAVAILABLE", "The object storage does not answer", {
    cause,
  });
}
