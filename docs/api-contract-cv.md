# API contract: CV (Luồng 1)

All routes live under `/api/cvs`, need `Authorization: Bearer <accessToken>` (roles `USER` or `ADMIN`) and answer with the envelope described in `api-response-convention.md`. A CV that belongs to someone else is reported as `404`, never `403`.

## Upload flow (3 steps)

The file never passes through the backend. The browser uploads it straight to Cloudinary.

1. `POST /api/cvs/signed-params`: the backend signs one upload.
2. Browser `POST`s the file to `uploadUrl` (Cloudinary) with the signed fields.
3. `POST /api/cvs`: the backend reads the real size and format from Cloudinary and saves the CV as `PENDING`.

Then `POST /api/cvs/:id/parse` fills `parsedData`. To change the file of an existing CV, repeat steps 1 and 2 and finish with `PUT /api/cvs/:id/file` instead of step 3.

## Endpoints

| Method | Path | Purpose | Success |
|---|---|---|---|
| POST | `/api/cvs/signed-params` | Signed upload params for one PDF | 200 |
| POST | `/api/cvs` | Save the uploaded file as a CV (`PENDING`) | 201 |
| GET | `/api/cvs` | The user's CVs, newest first | 200 |
| GET | `/api/cvs/:id` | One CV with `fileUrl` and `parsedData` | 200 |
| GET | `/api/cvs/:id/file-url` | Short-lived link to view the PDF | 200 |
| POST | `/api/cvs/:id/parse` | Read the PDF and fill `parsedData` | 200 |
| PATCH | `/api/cvs/:id/parsed-data` | Replace `parsedData` by hand | 200 |
| PUT | `/api/cvs/:id/file` | Point the CV at a newly uploaded file | 200 |
| DELETE | `/api/cvs/:id` | Delete the CV and its file | 200 |

`:id` is the CV `publicId` (UUID). A malformed id is rejected with `400`.

### POST /api/cvs/signed-params

Response `data`:

| Field | Send to Cloudinary as | Note |
|---|---|---|
| `uploadUrl` | the URL to POST to | |
| `apiKey` | `api_key` | |
| `timestamp` | `timestamp` | Unix seconds; the signature expires after 1 hour |
| `signature` | `signature` | |
| `cloudinaryPublicId` | `public_id` | `cvs/<userPublicId>/<uuid>`; also sent back in step 3 |
| `assetFolder` | `asset_folder` | `InterviewIQ/cvs/<userPublicId>`; display only |
| `allowedFormats` | `allowed_formats` | `pdf` |

Every field above is part of the signature. Sending one that was not signed, or changing one, makes Cloudinary answer `Invalid Signature`.

### POST /api/cvs

Body: `{ "fileName": string (max 255), "cloudinaryPublicId": string }`.

| Status | When |
|---|---|
| 201 | Saved, `parseStatus: "PENDING"` |
| 400 | `cloudinaryPublicId` is not under the caller's prefix, the file does not exist, or it is not a PDF or is over 5 MB |
| 409 | The same Cloudinary file was already saved |
| 429 | The user already has 10 CVs (`MAX_CVS_PER_USER`, a placeholder until the team confirms the quota) |

A file the backend rejects (not a PDF, over 5 MB, or over the CV limit) is deleted from Cloudinary, so a rejected upload leaves nothing behind. A duplicate (409) is never deleted: it already belongs to a CV.

### POST /api/cvs/:id/parse

Runs synchronously and can take tens of seconds (set the client timeout to about 90 s). Steps: claim the CV (`PROCESSING`), download the PDF, extract the text, ask the LLM for JSON, validate it, save.

| Status | When |
|---|---|
| 200 | The CV is now `COMPLETED` with `parsedData` and `failureReason: null`, **or `FAILED`** with `parsedData: null` and a `failureReason` |
| 404 | The CV does not exist or is not the caller's |
| 409 | The CV is `COMPLETED`, or another request is already parsing it |

`failureReason` (only in this response, never stored: a later `GET` has no such field) tells the user what to do next:

| `failureReason` | Meaning | Suggested next step |
|---|---|---|
| `FILE_UNAVAILABLE` | The file is missing from Cloudinary or could not be downloaded | Replace the file (or delete the CV) |
| `FILE_UNREADABLE` | The PDF is damaged, password-protected or has more than 20 pages | Replace the file |
| `NO_TEXT` | Under 50 characters of text: a scanned image | Replace with a PDF whose text can be selected |
| `AI_FAILED` | The LLM failed or answered with nothing usable | Parse again |

The exact technical cause is in the server log.

Only `PENDING` and `FAILED` CVs can be parsed, so a retry after `FAILED` is allowed and a manual edit is never overwritten. A CV stuck in `PROCESSING` for more than 3 minutes (the server died) can be parsed again.

### GET /api/cvs/:id/file-url

A short-lived link to view the PDF. Open `data.url` in a new tab; do not store it.
`fileUrl` in the CV response cannot be opened by a browser: Cloudinary refuses public
delivery of PDFs (HTTP 401).

```json
{ "url": "https://api.cloudinary.com/v1_1/<cloud>/image/download?...&signature=..." }
```

- The link expires after 5 minutes; ask again for a new one.
- The browser shows the file inline (`application/pdf`).
- 404 if the CV does not exist or belongs to someone else (no link is signed).

### PUT /api/cvs/:id/file

Body: the same `{ "fileName", "cloudinaryPublicId" }` as `POST /api/cvs`, with the id of a file just uploaded in steps 1 and 2. The CV keeps its `publicId`, `isActive` and `createdAt`; everything read from the old file (`rawText`, `parsedData`, `parserVersion`) is cleared and `parseStatus` goes back to `PENDING`. It does not count against the CV limit. The old file is deleted from Cloudinary afterwards (best effort).

| Status | When |
|---|---|
| 200 | Replaced; returns the CV with `parseStatus: "PENDING"` |
| 400 | Same rules as `POST /api/cvs` (prefix, missing file, not a PDF, over 5 MB); the rejected new file is deleted and the CV keeps its current file |
| 404 | The CV does not exist or is not the caller's |
| 409 | The CV is being parsed, another replace won the race, or the new file already belongs to a CV |

### DELETE /api/cvs/:id

Deletes the file from Cloudinary first, then the row. If Cloudinary fails the row stays (`500`), so the user can try again; a file that is already gone counts as deleted. Interview sessions that used the CV keep their own `cv_snapshot`; only their `cv_id` becomes `null`.

| Status | When |
|---|---|
| 200 | Deleted (`data` is `null`) |
| 404 | The CV does not exist (also when it was already deleted) or is not the caller's |
| 409 | The CV is being parsed (a parse stuck for over 3 minutes does not block it) |

### PATCH /api/cvs/:id/parsed-data

Body: the whole `CvParsedData` object (it replaces the stored one).

| Status | When |
|---|---|
| 200 | Saved; returns the CV |
| 400 | Validation failed; `errors[].field` is the exact path, for example `experiences[0].startDate` |
| 404 | The CV does not exist or is not the caller's |
| 409 | The CV is not `COMPLETED` |

## parsedData (`CvParsedData`)

Lists are `[]`, never `null`. Single values may be `null`. Other tracks read this shape (scoring, interview `cv_snapshot`), so a change must be announced.

```json
{
  "summary": "string | null (max 2000)",
  "skills": { "languages": [], "frameworks": [], "databases": [], "tools": [] },
  "experiences": [
    {
      "company": "string (required, max 150)",
      "position": "string (required, max 150)",
      "startDate": "YYYY-MM | null",
      "endDate": "YYYY-MM | null  (null = still working there)",
      "description": "string | null (max 1000)",
      "technologies": []
    }
  ],
  "education": [
    { "institution": "string (required)", "degree": "string | null", "graduationYear": "integer 1950-2100 | null" }
  ],
  "projects": [
    { "name": "string (required)", "description": "string | null", "role": "string | null (max 100)" }
  ]
}
```

Limits: 50 items per skill list (60 characters each), 20 experiences, 10 education items, 20 projects, 20 technologies per experience.

`parsedData` written by the LLM goes through the same cleaning as a manual edit: strings are trimmed, duplicates in lists are removed (ignoring case), items missing a required field are dropped, and dates or years that do not fit the format become `null`.

## parseStatus

`PENDING` (saved, never parsed) → `PROCESSING` → `COMPLETED` or `FAILED`. `FAILED` → `PROCESSING` again on a retry.
