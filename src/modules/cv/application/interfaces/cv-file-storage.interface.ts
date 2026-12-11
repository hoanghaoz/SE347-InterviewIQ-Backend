import { Result } from 'neverthrow';

export type CvSignedUpload = {
  assetFolder: string;
  uploadUrl: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  cloudinaryPublicId: string;
  allowedFormats: string;
};

// What the storage provider reports about an uploaded file (trusted, unlike the client).
export type CvStoredFile = {
  url: string;
  bytes: number;
  format: string;
};

// Port for the file storage (Cloudinary today). The service never imports the SDK.
export abstract class ICvFileStorage {
  // Signs the upload locally with the API secret; no network call.
  abstract createSignedUpload(
    cloudinaryPublicId: string,
  ): Result<CvSignedUpload, Error>;

  // null when no file exists under that id.
  abstract getFile(
    cloudinaryPublicId: string,
  ): Promise<Result<CvStoredFile | null, Error>>;

  // A signed, short-lived link a browser can open to view the file. Signed locally,
  // no network call. Needed because the public delivery URL of a PDF answers 401.
  abstract createViewUrl(cloudinaryPublicId: string): Result<string, Error>;

  // The file bytes. null when no file exists under that id.
  abstract downloadFile(
    cloudinaryPublicId: string,
  ): Promise<Result<Uint8Array | null, Error>>;

  // Idempotent: a file that is already gone counts as deleted.
  abstract deleteFile(cloudinaryPublicId: string): Promise<Result<void, Error>>;
}
