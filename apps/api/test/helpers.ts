import type { DatabaseClient } from "@przepisy/database";
import { createPhotoService } from "../src/photos/photo-service";
import type { FileStorage } from "../src/storage";

const refuse = () => Promise.reject(new Error("This test has no storage"));
export const noStorage: FileStorage = {
  put: refuse,
  open: refuse,
  read: refuse,
  sizes: refuse,
  remove: refuse,
};

/** For tests of other parts of the API. */
export const noPhotos = (client: DatabaseClient) => ({
  photos: createPhotoService({
    client: client as Parameters<typeof createPhotoService>[0]["client"],
    storage: noStorage,
    maxPixels: 1,
  }),
});
