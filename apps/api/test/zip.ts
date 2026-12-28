import { createHash } from "node:crypto";
import * as yauzl from "yauzl";
import yazl from "yazl";
import { PATHS } from "../src/backup/format";

/** The files of an archive in their order. */
export type Files = Map<string, Buffer>;

export async function unpack(archive: Buffer): Promise<Files> {
  const zip = await yauzl.fromBufferPromise(archive, { lazyEntries: true });
  const files: Files = new Map();
  for await (const entry of zip.eachEntry()) {
    const parts: Buffer[] = [];
    for await (const part of await zip.openReadStreamPromise(entry)) {
      parts.push(part as Buffer);
    }
    files.set(entry.fileName, Buffer.concat(parts));
  }
  return files;
}

export async function pack(files: Files, options: Partial<yazl.Options> = {}) {
  const zip = new yazl.ZipFile();
  for (const [path, data] of files) zip.addBuffer(data, path, options);
  zip.end();
  const parts: Buffer[] = [];
  for await (const part of zip.outputStream) parts.push(part as Buffer);
  return Buffer.concat(parts);
}

export const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

type ManifestFile = { path: string; byteSize: number; sha256: string };

/** Changes files and describes them correctly, like someone who knows the format. */
export function forge(files: Files, changes: Record<string, Buffer>): Files {
  const forged = new Map([...files, ...Object.entries(changes)]);
  return editManifest(forged, (manifest) => {
    for (const [path, data] of Object.entries(changes)) {
      const entry = { path, byteSize: data.length, sha256: sha256(data) };
      const index = manifest.files.findIndex((file) => file.path === path);
      if (index < 0) manifest.files.push(entry);
      else manifest.files[index] = entry;
    }
  });
}

export function editManifest(
  files: Files,
  edit: (manifest: {
    files: ManifestFile[];
    counts: Record<string, number>;
    [key: string]: unknown;
  }) => void,
): Files {
  const manifest = JSON.parse(files.get(PATHS.manifest)!.toString()) as Parameters<
    typeof edit
  >[0];
  edit(manifest);
  return new Map([...files, [PATHS.manifest, Buffer.from(JSON.stringify(manifest))]]);
}

/** Replaces bytes in an archive, also where a library would refuse to write them. */
export function replaceBytes(archive: Buffer, from: string, to: string): Buffer {
  if (from.length !== to.length) throw new Error("The length must stay the same");
  return Buffer.from(archive.toString("latin1").replaceAll(from, to), "latin1");
}
