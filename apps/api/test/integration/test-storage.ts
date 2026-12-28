import { randomBytes } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { afterAll, beforeAll } from "vitest";
import { createS3Client, createStorage } from "../../src/storage";

/**
 * Gives a test file a new, empty bucket on the server in TEST_S3_ENDPOINT, and deletes it at
 * the end. There is no fallback to S3_ENDPOINT, so tests cannot reach another server by
 * accident.
 */
export function useTestStorage() {
  const { TEST_S3_ENDPOINT, TEST_S3_ACCESS_KEY_ID, TEST_S3_SECRET_ACCESS_KEY } =
    process.env;
  if (!TEST_S3_ENDPOINT || !TEST_S3_ACCESS_KEY_ID || !TEST_S3_SECRET_ACCESS_KEY) {
    throw new Error("Set TEST_S3_… to run integration tests. See .env.example.");
  }
  const settings = {
    S3_ENDPOINT: TEST_S3_ENDPOINT,
    S3_REGION: "auto",
    S3_BUCKET: `przepisy-test-${randomBytes(6).toString("hex")}`,
    S3_ACCESS_KEY_ID: TEST_S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: TEST_S3_SECRET_ACCESS_KEY,
    S3_FORCE_PATH_STYLE: true,
  };
  const client = createS3Client(settings);
  const Bucket = settings.S3_BUCKET;
  const files = createStorage(settings);

  async function list(): Promise<string[]> {
    const { Contents = [] } = await client.send(new ListObjectsV2Command({ Bucket }));
    return Contents.map((file) => file.Key!);
  }

  beforeAll(async () => {
    await client.send(new CreateBucketCommand({ Bucket }));
  });
  afterAll(async () => {
    for (const key of await list()) await files.remove(key);
    await client.send(new DeleteBucketCommand({ Bucket }));
    client.destroy();
  });

  return { files, list, address: `${TEST_S3_ENDPOINT}/${Bucket}` };
}
