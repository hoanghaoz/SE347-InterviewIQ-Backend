# API Contract: Interview History Module

Hợp đồng giao tiếp (API Contract) cho **Module Lịch sử phỏng vấn (Interview History)** của MockMate AI. Module cung cấp danh sách các buổi phỏng vấn đã thực hiện (phân trang, lọc theo thời gian và trạng thái), dữ liệu cho trang chi tiết một buổi phỏng vấn (câu hỏi, câu trả lời, điểm và nhận xét của AI) số liệu tổng hợp điểm và nhận xét AI về toàn bộ quá trình luyện tập cho dashboard.

Mã nguồn: `src/modules/interview-history/`. Branch: `feat/history-interview`.

---

## 1. Phạm vi module

| Thuộc module này | Không thuộc module này |
| --- | --- |
| `GET /api/interviews` — danh sách lịch sử | Tạo / bắt đầu / nộp buổi phỏng vấn (`InterviewModule`) |
| `GET /api/interviews/stats` — tổng hợp điểm cho dashboard | Chấm điểm, ghi điểm và nhận xét (`ScoringModule`) |
| `GET /api/interviews/insight`, `POST /api/interviews/insight` — nhận xét AI tổng hợp | |
| `GET /api/interviews/:id` — chi tiết một buổi | |
| `DELETE /api/interviews/:id` — xóa mềm một buổi | |
| | Sinh câu hỏi, lưu câu trả lời và video (`InterviewModule`, `QuestionGenerationModule`) |

Module **đọc** `interview_sessions` cùng các quan hệ `cv`, `score`, `interview_summaries`, `questions` → `answers` và `cheat_logs` (cờ gian lận, xem `docs/api-contract-cheat-log.md`), và chỉ sửa đúng một cột trong số đó: `interview_sessions.deleted_at` khi xóa (mục 7). Bảng duy nhất module sở hữu và ghi là `user_insights` (nhận xét AI tổng hợp, mục 6). Hai endpoint ghi là `POST /api/interviews/insight` và `DELETE /api/interviews/:id`.

## 2. Quy ước chung

Áp dụng nguyên `docs/api-response-convention.md`:

1. **Prefix**: mọi endpoint dùng tiền tố `/api/`.
2. **Xác thực**: bắt buộc `Authorization: Bearer <access_token>`. Guard là `@Auth([ADMIN, USER])`, đặt **trên từng method** — `RolesGuard` đọc metadata bằng `reflector.get(Roles, context.getHandler())` nên `@Auth` ở cấp class sẽ không được nhận và route trả 403.
3. **Chủ sở hữu**: định danh người gọi luôn lấy từ `sub` (publicId) của access token. Không endpoint nào nhận user id từ query, param hay body.
4. **Thành công**: bọc trong `ApiSuccessResponse<T>` → `{ statusCode, success: true, data, message, timestamp }`.
5. **Lỗi**: service trả `Result<T, AppError>`, controller đổi sang HTTP bằng `toHttpException(error)`. `AllExceptionsFilter` quyết định shape cuối: `{ statusCode, success: false, code, message, errors?, path, timestamp }`.
6. **Định danh**: mọi `id` xuất hiện trong request và response đều là `publicId` dạng UUID. Id tự tăng của database không bao giờ ra khỏi backend.
7. **Thời gian**: mọi mốc thời gian trong response là chuỗi ISO 8601 UTC (`Date.toISOString()`).

---

## 3. `GET /api/interviews`

Danh sách các buổi phỏng vấn của **chính người gọi**, mới nhất trước.

### 3.1. Request

Không có body.

| Query param | Kiểu | Bắt buộc | Mặc định | Ràng buộc |
| --- | --- | --- | --- | --- |
| `pageNumber` | integer | không | `1` | `>= 1` |
| `pageSize` | integer | không | `20` | `1..100` |
| `fromDate` | ISO 8601 date-time | không | — | lọc `createdAt >= fromDate` |
| `toDate` | ISO 8601 date-time | không | — | lọc `createdAt <= toDate`, bao gồm mốc |
| `status` | enum | không | — | một trong `CREATED`, `IN_PROGRESS`, `SUBMITTED`, `SCORING`, `COMPLETED`, `FAILED`, `CANCELLED` |

Thứ tự sắp xếp là cố định: `createdAt DESC, id DESC`. Không nhận tham số sort từ client.

**Lọc theo `createdAt`, không phải `completedAt`.** Hai lý do: database đã có `@@index([userId, createdAt(sort: Desc)])` nên filter và sort dùng chung một index; và nếu lọc theo `completedAt` thì buổi phỏng vấn chưa chấm xong (`completedAt = null`) sẽ biến mất khỏi danh sách, trong khi người dùng vẫn cần thấy chúng.

`pageSize` bị chặn trên ở 100 trong DTO của module này. `PaginationQueryDto` dùng chung ở `src/shared/common/pagination.ts` chỉ có `@Min(1)`, không có chặn trên.

### 3.2. Response `200 OK`

```jsonc
{
  "statusCode": 200,
  "success": true,
  "message": "Interview history retrieved successfully",
  "timestamp": "2026-10-25T16:40:00.000Z",
  "data": {
    "items": [
      {
        "id": "3f1c2b9e-8a4d-4f6b-9c1e-2d7a5b0e4f11",
        "title": "Backend Intern - NestJS",
        "status": "COMPLETED",
        "totalQuestions": 5,
        "durationSeconds": 842,
        "overallScore": 7.5,
        "isFlagged": true,
        "cheatEventCount": 2,
        "startedAt": "2026-10-20T08:00:00.000Z",
        "completedAt": "2026-10-20T08:14:02.000Z",
        "createdAt": "2026-10-20T07:58:11.000Z"
      }
    ],
    "totalPages": 3,
    "currentPage": 1,
    "pageNumber": 1,
    "pageSize": 20,
    "hasPrevious": false,
    "hasNext": true
  }
}
```

| Field của item | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | string (uuid) | không | `publicId` của buổi phỏng vấn |
| `title` | string | không | Tiêu đề buổi phỏng vấn |
| `status` | enum | không | Trạng thái, xem danh sách ở mục 3.1 |
| `totalQuestions` | integer | không | Số câu hỏi của buổi |
| `durationSeconds` | integer | **có** | `null` khi buổi chưa được nộp |
| `overallScore` | number | **có** | `null` khi chưa chấm xong |
| `isFlagged` | boolean | không | `true` khi buổi có ít nhất 1 cheat log |
| `cheatEventCount` | integer | không | Số cheat log của buổi (`0` khi sạch) |
| `startedAt` | string (date-time) | **có** | `null` khi chưa bắt đầu |
| `completedAt` | string (date-time) | **có** | `null` khi chưa chấm xong |
| `createdAt` | string (date-time) | không | Mốc dùng để sort và lọc |

`overallScore` lấy qua `score: { select: { overallScore: true } }` và `cheatEventCount` lấy qua `_count: { select: { cheatLogs: true } }`, cả hai trong cùng một truy vấn `findMany`, không sinh N+1. Item chỉ mang số đếm, không mang danh sách log.

Item **không** chứa `jobDescription`: cột đó là `@db.Text`, kéo về 20 bản ghi mỗi trang chỉ để màn danh sách không hiển thị là lãng phí. Nó nằm ở API chi tiết.

Khối phân trang là `PageResult<T>` dùng chung. `currentPage` và `pageNumber` hiện luôn mang cùng giá trị — đây là đặc điểm sẵn có của `PageResult`, giữ nguyên để không phá contract của các endpoint khác đang dùng nó.

Danh sách rỗng trả `200` với `items: []`, không trả `404`.

### 3.3. Lỗi

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | Query sai kiểu hoặc ngoài ràng buộc (`pageSize=101`, `pageNumber=0`, `fromDate` không phải ISO date-time, `status` không thuộc enum). Kèm `errors: [{ field, messages }]` |
| 400 | `BAD_REQUEST` | `fromDate > toDate` — `message`: `"fromDate must be before or equal to toDate"` |
| 401 | `UNAUTHORIZED` | Thiếu header, sai scheme, token sai hoặc hết hạn |
| 500 | `INTERNAL_SERVER_ERROR` | Lỗi truy vấn database. `message` là `"Failed to load the interview history"`, không lộ message gốc của database |

---

## 4. `GET /api/interviews/:id`

Chi tiết một buổi phỏng vấn của chính người gọi: thông tin buổi, danh sách câu hỏi kèm câu trả lời đã ghi (URL video, transcript), điểm cấp buổi và nhận xét của AI khi đã chấm xong.

Toàn bộ dữ liệu được đọc bằng **một** lời gọi `findFirst` có điều kiện chủ sở hữu, với nested `select` cho các quan hệ. Số câu SQL cố định theo số quan hệ, không tăng theo số câu hỏi (không N+1). Không đọc cột `cvSnapshot`, `answers.emotion_summary`, `interview_summaries.scoring_model` / `prompt_version`.

### 4.1. Request

| Path param | Kiểu | Ràng buộc |
| --- | --- | --- |
| `id` | string (uuid) | `publicId` của buổi phỏng vấn; validate bằng `ParseUUIDPipe` |

Không có body, không có query param.

### 4.2. Response `200 OK`

```jsonc
{
  "statusCode": 200,
  "success": true,
  "message": "Interview retrieved successfully",
  "timestamp": "2026-10-25T16:40:00.000Z",
  "data": {
    "id": "3f1c2b9e-8a4d-4f6b-9c1e-2d7a5b0e4f11",
    "title": "Backend Intern - NestJS",
    "jobDescription": "Xây dựng REST API với NestJS...",
    "status": "COMPLETED",
    "totalQuestions": 5,
    "durationSeconds": 842,
    "startedAt": "2026-10-20T08:00:00.000Z",
    "submittedAt": "2026-10-20T08:13:40.000Z",
    "completedAt": "2026-10-20T08:14:02.000Z",
    "createdAt": "2026-10-20T07:58:11.000Z",
    "cv": {
      "id": "9b1c2d3e-4f50-4a6b-8c7d-0e1f2a3b4c5d",
      "fileName": "nguyen-van-a-cv.pdf"
    },
    "score": {
      "contentScore": 8.0,
      "relevanceScore": 7.5,
      "confidenceScore": 7.0,
      "overallScore": 7.6,
      "maxScore": 10,
      "scoredAt": "2026-10-20T08:14:02.000Z"
    },
    "summary": {
      "overallFeedback": "Ứng viên nắm vững nền tảng NestJS, trả lời đúng trọng tâm nhưng còn thiếu ví dụ thực tế.",
      "strengths": [
        {
          "category": "TECHNICAL_KNOWLEDGE",
          "title": "Hiểu rõ Dependency Injection",
          "description": "Giải thích đúng vòng đời provider và cách Nest resolve dependency."
        }
      ],
      "improvements": [
        {
          "category": "COMMUNICATION",
          "title": "Thiếu ví dụ từ dự án thật",
          "description": "Câu trả lời thiên về lý thuyết.",
          "suggestion": "Dùng mô hình STAR để kể một tình huống cụ thể."
        }
      ]
    },
    "questions": [
      {
        "id": "5d2e1c4b-7a3f-4e9d-8b6c-1f0a2e3d4c5b",
        "orderIndex": 1,
        "content": "Giải thích cơ chế Dependency Injection trong NestJS.",
        "domain": "TECHNICAL",
        "difficulty": "MEDIUM",
        "answer": {
          "videoUrl": "https://res.cloudinary.com/demo/video/upload/v1/interview-answers/answer.webm",
          "durationSeconds": 95,
          "transcript": "Dependency Injection trong NestJS là..."
        }
      },
      {
        "id": "6e3f2d5c-8b4a-4f0e-9c7d-2a1b3c4d5e6f",
        "orderIndex": 2,
        "content": "Kể về một lần bạn xử lý bug khó trên production.",
        "domain": "BEHAVIORAL",
        "difficulty": "MEDIUM",
        "answer": null
      }
    ],
    "isFlagged": true,
    "cheatSummary": {
      "totalCount": 1,
      "countsByType": {
        "TAB_SWITCH": 1,
        "WINDOW_BLUR": 0,
        "FACE_MISSING": 0,
        "MULTIPLE_FACES": 0
      }
    },
    "cheatLogs": [
      {
        "id": "7a0c1d2e-3b4f-4c5d-8e6f-9a0b1c2d3e4f",
        "eventType": "TAB_SWITCH",
        "description": null,
        "occurredAt": "2026-10-20T08:05:00.000Z",
        "createdAt": "2026-10-20T08:05:01.000Z"
      }
    ]
  }
}
```

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `id` | string (uuid) | không | `publicId` của buổi phỏng vấn |
| `title` | string | không | Tiêu đề |
| `jobDescription` | string | **có** | `null` khi người dùng không nhập JD |
| `status` | enum | không | Trạng thái |
| `totalQuestions` | integer | không | Số câu hỏi |
| `durationSeconds` | integer | **có** | `null` khi chưa nộp |
| `startedAt` | string (date-time) | **có** | `null` khi chưa bắt đầu |
| `submittedAt` | string (date-time) | **có** | `null` khi chưa nộp |
| `completedAt` | string (date-time) | **có** | `null` khi chưa chấm xong |
| `createdAt` | string (date-time) | không | Mốc tạo |
| `cv` | object | **có** | `null` khi buổi phỏng vấn không gắn CV, hoặc CV đã bị xóa (quan hệ là `onDelete: SetNull`) |
| `cv.id` | string (uuid) | không | `publicId` của CV |
| `cv.fileName` | string | không | Tên file CV |
| `score` | object | **có** | Điểm **cấp buổi**. `null` khi `status` khác `COMPLETED` (xem 4.3) |
| `score.contentScore` / `relevanceScore` / `confidenceScore` | number | không | Ba tiêu chí, thang `0..maxScore` |
| `score.overallScore` | number | không | `content × 0.4 + relevance × 0.4 + confidence × 0.2`, làm tròn 1 chữ số |
| `score.maxScore` | number | không | Hiện là `10`, lấy từ `SCORING_LIMITS.maxScore` |
| `score.scoredAt` | string (date-time) | không | Thời điểm chấm |
| `summary` | object | **có** | Nhận xét của AI cho cả buổi. `null` khi `status` khác `COMPLETED` |
| `summary.overallFeedback` | string | không | Nhận xét tổng |
| `summary.strengths` | array | không | `{ category, title, description }`; mảng rỗng nếu không có |
| `summary.improvements` | array | không | `{ category, title, description, suggestion? }`; `suggestion` có thể vắng mặt |
| `questions` | array | không | Sắp theo `orderIndex` tăng dần; **không bao giờ `null`**, có mặt ở mọi `status` kể cả `FAILED` |
| `questions[].id` | string (uuid) | không | `publicId` của câu hỏi |
| `questions[].orderIndex` | integer | không | Thứ tự câu hỏi trong buổi |
| `questions[].content` | string | không | Nội dung câu hỏi |
| `questions[].domain` | enum | không | `TECHNICAL`, `BEHAVIORAL`, `SITUATIONAL` |
| `questions[].difficulty` | enum | không | `EASY`, `MEDIUM`, `HARD` |
| `questions[].answer` | object | **có** | `null` khi câu này chưa được trả lời |
| `questions[].answer.videoUrl` | string | **có** | URL Cloudinary đã lưu lúc save answer; `null` khi không có video |
| `questions[].answer.durationSeconds` | integer | **có** | Độ dài video (giây) |
| `questions[].answer.transcript` | string | **có** | Transcript do frontend gửi; chuỗi rỗng là câu trả lời im lặng |
| `isFlagged` | boolean | không | `true` khi buổi có ít nhất 1 cheat log |
| `cheatSummary` | object | không | `{ totalCount, countsByType }`; `countsByType` luôn đủ 4 loại sự kiện, loại chưa xảy ra là `0` |
| `cheatLogs` | array | không | Nhật ký gian lận sắp theo `occurredAt` tăng dần; mảng rỗng khi sạch, **không bao giờ `null`** |

Response **không** trả `cvSnapshot`: đó là cột `Json` chứa toàn bộ nội dung CV tại thời điểm nộp, không cần cho trang chi tiết và làm payload phình to.

### 4.3. Điểm, nhận xét và trạng thái chấm

`score` và `summary` chỉ có giá trị khi `status = COMPLETED`, **kể cả khi database đã có bản ghi**:

| `status` | `score` / `summary` | `questions` |
| --- | --- | --- |
| `CREATED`, `IN_PROGRESS`, `SUBMITTED`, `CANCELLED` | `null` | có (answer có thể `null`) |
| `SCORING` | `null` — đang chấm, kết quả chưa phải cuối | có |
| `COMPLETED` | có giá trị (nếu bản ghi tồn tại) | có |
| `FAILED` | `null` — không trả kết quả dở dang | có, câu trả lời đã ghi vẫn xem được |

Lý do chặn theo `status` chứ không theo "có bản ghi hay không": worker ghi `scores`, `interview_summaries` và `status = COMPLETED` trong **cùng một transaction**. Nested `select` của Prisma có thể chạy nhiều câu SQL; dưới Read Committed các câu đó có thể thấy dữ liệu ở hai thời điểm khác nhau. `status` được đọc trước các quan hệ, nên thấy `COMPLETED` nghĩa là transaction đã commit và điểm chắc chắn đọc được; còn thấy `SCORING` mà lỡ đọc được điểm thì điểm bị ẩn. Nhờ vậy không cần mở transaction riêng cho API đọc.

Tiến độ chấm (`QUEUED` / `PROCESSING`) vẫn tra qua `GET /api/scoring/jobs/:jobId/status`. API này không trả phần trăm tiến độ vì hệ thống không theo dõi nó.

**Video:** `videoUrl` là URL Cloudinary lưu sẵn khi save answer (asset kiểu `upload`, public). API không gọi Cloudinary khi đọc và không sinh signed URL.

Cờ và nhật ký gian lận do tính năng cheat log ghi vào. `cheatLogs` mang `id`, `eventType`, `description`, `occurredAt`, `createdAt`; xem `docs/api-contract-cheat-log.md`.

### 4.4. Lỗi

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | `:id` không phải UUID. Bị `ParseUUIDPipe` chặn trước khi chạm database |
| 401 | `UNAUTHORIZED` | Thiếu hoặc sai token |
| 404 | `NOT_FOUND` | `message`: `"Interview not found"` |
| 500 | `INTERNAL_SERVER_ERROR` | Lỗi truy vấn database. `message` là `"Failed to load the interview"` |

**Buổi phỏng vấn không tồn tại và buổi phỏng vấn của người khác đều trả `404`, không bao giờ trả `403`.** Nếu phân biệt hai trường hợp này thì kẻ tấn công dò được publicId nào có thật trong hệ thống. Đây cũng là cách module CV đang làm.

---

## 5. `GET /api/interviews/stats`

Số liệu cho dashboard của **chính người gọi**: điểm trung bình theo từng tiêu chí, xu hướng điểm theo thời gian (biểu đồ đường) và so sánh buổi mới nhất với buổi liền trước (biểu đồ radar). Chỉ tính các buổi `COMPLETED`.

### 5.1. Request

Không có body.

| Query param | Kiểu | Bắt buộc | Mặc định | Ràng buộc |
| --- | --- | --- | --- | --- |
| `fromDate` | ISO 8601 date-time | không | — | chỉ tính buổi có `createdAt >= fromDate` |
| `toDate` | ISO 8601 date-time | không | — | chỉ tính buổi có `createdAt <= toDate`, bao gồm mốc |
| `limit` | integer | không | `20` | `1..100`. Số buổi gần nhất trả trong `trend` |

Lọc theo `createdAt` vì cùng lý do với màn danh sách (mục 3.1): cùng index `[userId, createdAt desc]` và cùng nghĩa với filter ngày ở màn danh sách.

Route `stats` được khai báo **trước** `:id` trong controller. Express khớp route theo thứ tự đăng ký, nên nếu đặt sau thì `/api/interviews/stats` rơi vào `:id` và bị `ParseUUIDPipe` trả 400. E2E có test chặn hồi quy này.

### 5.2. Response `200 OK`

```jsonc
{
  "statusCode": 200,
  "success": true,
  "message": "Interview stats retrieved successfully",
  "timestamp": "2026-11-25T09:00:00.000Z",
  "data": {
    "maxScore": 10,
    "completedSessions": 3,
    "answeredQuestions": 14,
    "averages": {
      "contentScore": 6.7,
      "relevanceScore": 6.5,
      "confidenceScore": 5.8,
      "overallScore": 6.4
    },
    "best": {
      "id": "3f1c2b9e-8a4d-4f6b-9c1e-2d7a5b0e4f11",
      "title": "Backend Intern - NestJS",
      "createdAt": "2026-10-20T07:58:11.000Z",
      "contentScore": 8,
      "relevanceScore": 7.6,
      "confidenceScore": 6,
      "overallScore": 7.4
    },
    "trend": [
      { "id": "…", "title": "Frontend Intern", "createdAt": "2026-10-02T08:00:00.000Z", "contentScore": 4.5, "relevanceScore": 5, "confidenceScore": 5, "overallScore": 4.8 },
      { "id": "…", "title": "Java Fresher", "createdAt": "2026-10-10T08:00:00.000Z", "contentScore": 7.5, "relevanceScore": 6.9, "confidenceScore": 6.5, "overallScore": 7.1 },
      { "id": "3f1c2b9e-8a4d-4f6b-9c1e-2d7a5b0e4f11", "title": "Backend Intern - NestJS", "createdAt": "2026-10-20T07:58:11.000Z", "contentScore": 8, "relevanceScore": 7.6, "confidenceScore": 6, "overallScore": 7.4 }
    ],
    "comparison": {
      "latest": { "id": "3f1c2b9e-8a4d-4f6b-9c1e-2d7a5b0e4f11", "…": "…" },
      "previous": { "id": "…", "…": "…" },
      "delta": {
        "contentScore": 0.5,
        "relevanceScore": 0.7,
        "confidenceScore": -0.5,
        "overallScore": 0.3
      }
    }
  }
}
```

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `maxScore` | number | không | Chặn trên của mọi điểm (thang `0..maxScore`), dùng cho trục y |
| `completedSessions` | integer | không | Số buổi `COMPLETED` trong khoảng ngày |
| `answeredQuestions` | integer | không | Số câu trả lời có transcript khác rỗng trong các buổi đó |
| `averages` | object | **có** | Trung bình 4 điểm trên **mọi** buổi trong khoảng ngày, làm tròn 1 chữ số. `null` khi không có buổi nào |
| `best` | object | **có** | Buổi có `overallScore` cao nhất; hòa điểm thì lấy buổi mới hơn |
| `trend` | array | không | Tối đa `limit` buổi gần nhất, **cũ nhất trước**. Luôn là mảng |
| `comparison` | object | **có** | `null` khi không có buổi nào |
| `comparison.latest` | object | không | Buổi mới nhất theo `createdAt` |
| `comparison.previous` | object | **có** | Buổi liền trước; `null` khi mới có 1 buổi |
| `comparison.delta` | object | **có** | `latest - previous` cho từng điểm, làm tròn 1 chữ số; dương là tiến bộ. `null` khi không có `previous` |

Mỗi phần tử của `trend`, `best`, `latest`, `previous` gồm `id`, `title`, `createdAt`, `contentScore`, `relevanceScore`, `confidenceScore`, `overallScore`.

### 5.3. Cách tính

- **Chỉ buổi `COMPLETED`.** Cùng luật với mục 4.3: buổi `SCORING` hay `FAILED` có thể còn bản ghi `scores` nhưng đó chưa phải kết quả cuối.
- **Buổi bị chấm 0 vì bỏ trống được tính.** Scoring module chấm 0 theo luật cố định (`scoringModel = rule-based`) khi không câu nào có transcript. Đó là kết quả thật nên query không lọc theo `scoringModel`; bỏ dở nhiều buổi thì điểm trung bình đi xuống.
- **`averages` phủ cả khoảng ngày, `trend` thì không.** Trung bình do Postgres tính (`_avg`) trên mọi buổi trong khoảng; `trend` chỉ có `limit` buổi gần nhất, nên `trend.length` có thể nhỏ hơn `completedSessions`.
- **Làm tròn:** `averages` và `delta` làm tròn 1 chữ số giống `calculateOverallScore`. Điểm từng buổi giữ nguyên giá trị đã lưu, giống API chi tiết.
- **`comparison` luôn có buổi liền trước khi có từ 2 buổi**, kể cả khi `limit=1`: service luôn đọc ít nhất 2 buổi gần nhất, rồi mới cắt `trend` theo `limit`.
- **Lịch sử rỗng trả `200`**, với `0`, `null` và `trend: []`, không trả `404`.

### 5.4. Lỗi

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | `limit` không phải số nguyên trong `1..100`, `fromDate`/`toDate` không phải ISO date-time. Kèm `errors: [{ field, messages }]` |
| 400 | `BAD_REQUEST` | `fromDate > toDate` — `message`: `"fromDate must be before or equal to toDate"` |
| 401 | `UNAUTHORIZED` | Thiếu hoặc sai token |
| 500 | `INTERNAL_SERVER_ERROR` | Lỗi truy vấn database. `message` là `"Failed to load the interview stats"` |

---

## 6. Nhận xét AI tổng hợp: `GET` và `POST /api/interviews/insight`

Nhận xét điểm mạnh, điểm yếu và gợi ý cải thiện về **toàn bộ** quá trình luyện tập của người gọi, hiển thị trên dashboard. Không dùng vector database: dữ liệu lịch sử được đưa thẳng vào prompt qua `ILlmProvider` (Gemini, fallback Groq).

| Endpoint | Gọi AI? | Dùng khi |
| --- | --- | --- |
| `GET /api/interviews/insight` | **Không bao giờ** | Mở dashboard: đọc bản đã lưu và biết nó còn đúng không |
| `POST /api/interviews/insight` | Chỉ khi lịch sử đã đổi | Người dùng bấm "Tạo / Cập nhật nhận xét" |

Cả hai không có body, không có query. Route `insight` được khai báo trước `:id`, cùng lý do với `stats`.

### 6.1. Response `200 OK` (cả GET và POST)

```jsonc
{
  "statusCode": 200,
  "success": true,
  "message": "Interview insight retrieved successfully", // POST: "Interview insight refreshed successfully"
  "timestamp": "2026-11-25T09:00:00.000Z",
  "data": {
    "completedSessions": 9,
    "minCompletedSessions": 2,
    "canGenerate": true,
    "isStale": true,
    "insight": {
      "overallFeedback": "Điểm nội dung tăng đều qua các buổi, nhưng phần trình bày vẫn là điểm yếu lặp lại.",
      "strengths": [
        { "category": "TECHNICAL_KNOWLEDGE", "title": "Nền tảng NestJS vững", "description": "…" }
      ],
      "weaknesses": [
        { "category": "COMMUNICATION", "title": "Thiếu ví dụ theo STAR", "description": "…" }
      ],
      "recommendations": [
        { "title": "Luyện trả lời theo STAR", "description": "…" }
      ],
      "basedOnSessionCount": 8,
      "generatedAt": "2026-11-20T10:00:00.000Z"
    }
  }
}
```

`POST` luôn trả `200`, không trả `201`: khi lịch sử không đổi thì không có gì mới được tạo.

| Field | Kiểu | Nullable | Ý nghĩa |
| --- | --- | --- | --- |
| `completedSessions` | integer | không | Số buổi `COMPLETED` **hiện tại** |
| `minCompletedSessions` | integer | không | Số buổi tối thiểu để tạo nhận xét (hiện là `2`) |
| `canGenerate` | boolean | không | `completedSessions >= minCompletedSessions` |
| `isStale` | boolean | không | `true` khi đã có nhận xét nhưng từ đó có buổi mới chấm xong hoặc có buổi đã hoàn thành bị xóa. `false` khi chưa có nhận xét |
| `insight` | object | **có** | `null` cho tới lần `POST` thành công đầu tiên |
| `insight.strengths`, `insight.weaknesses` | array | không | `{ category, title, description }`, tối đa 5; `weaknesses` luôn có ít nhất 1 |
| `insight.recommendations` | array | không | `{ title, description }`, tối đa 5 |
| `insight.basedOnSessionCount` | integer | không | Số buổi `COMPLETED` lúc tạo nhận xét |
| `insight.generatedAt` | string (date-time) | không | Thời điểm tạo |

Gợi ý cho frontend: `insight = null` và `canGenerate` thì hiện nút "Tạo nhận xét"; `isStale` thì hiện nút "Cập nhật"; `!canGenerate` thì hiện trạng thái trống "cần ít nhất `minCompletedSessions` buổi".

### 6.2. Luồng của `POST`

1. Đọc dấu vân tay lịch sử: số buổi `COMPLETED` và `completedAt` mới nhất.
2. Dưới `minCompletedSessions` buổi thì trả `400`. Một buổi thì nhận xét tổng hợp chỉ chép lại summary của buổi đó.
3. Đã có nhận xét với **cùng** dấu vân tay thì trả lại bản cũ, **không gọi AI, không tốn lượt rate limit**.
4. Lấy một lượt trong giới hạn **5 lần gọi AI / user / giờ** (Redis, fixed window). Hết lượt thì trả `429`. Không đọc được Redis thì trả `500` chứ không gọi AI không giới hạn.
5. Dựng prompt rồi gọi AI **đồng bộ** (thường vài giây). Output được validate; sai shape thì hỏi lại 1 lần.
6. Ghi đè `user_insights` kèm dấu vân tay đọc ở bước 1. Nếu có buổi chấm xong trong lúc chờ AI, lần đọc sau trả `isStale: true`.

AI lỗi thì nhận xét cũ (nếu có) vẫn giữ nguyên.

### 6.3. Đưa gì vào prompt

- **Số liệu tính bằng code**, lấy từ chính service của `GET /api/interviews/stats` để con số trong nhận xét khớp biểu đồ: số buổi, trung bình 4 điểm trên mọi buổi, chênh lệch buổi mới nhất với buổi liền trước, điểm tổng của tối đa 20 buổi gần nhất. Prompt dặn AI chỉ dùng các con số này, không tự tính.
- **Tần suất category**: số buổi có mỗi `category` trong strengths/improvements, đếm theo buổi chứ không theo item.
- **Chi tiết 20 buổi gần nhất**: tiêu đề, ngày, 4 điểm, strengths/improvements đã lưu (tối đa 1.200 ký tự mỗi buổi). **Không gửi transcript**: mỗi buổi đã được AI tóm tắt lúc chấm, insight chỉ cần gộp các bản tóm tắt đó, nên số token không phình theo độ dài câu trả lời.
- **Buổi bỏ trống** (chấm 0 theo luật, `scoringModel = rule-based`) vẫn có mặt với điểm 0, nhưng được đánh dấu "bỏ trống" thay cho improvement viết sẵn của nó, và không được đếm vào tần suất. Nếu đếm, improvement `COMMUNICATION` viết sẵn đó sẽ khiến AI kết luận sai là người dùng yếu giao tiếp.
- Tiêu đề và nhận xét là dữ liệu không tin cậy, vì nhận xét được sinh từ transcript của người dùng. Chúng được bọc trong `<session_title>` / `<session_feedback>`, các thẻ giả mạo bên trong bị xóa, và system prompt dặn bỏ qua mọi chỉ dẫn nằm trong đó.

### 6.4. Lỗi

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | `POST` khi chưa đủ buổi: `"At least 2 completed interviews are needed to generate an insight"` |
| 401 | `UNAUTHORIZED` | Thiếu hoặc sai token |
| 429 | `TOO_MANY_REQUESTS` | `POST` vượt 5 lần gọi AI trong 1 giờ: `"Too many insight requests, please try again later"`; hoặc nhà cung cấp AI đang giới hạn: `"AI provider is busy, please try again later"` |
| 500 | `INTERNAL_SERVER_ERROR` | `GET`: `"Failed to load the insight"`. `POST`: `"Failed to generate the insight"` (database, Redis, AI trả sai shape hai lần…), không lộ nguyên nhân gốc |

---

## 7. `DELETE /api/interviews/:id`

Xóa mềm một buổi phỏng vấn của **chính người gọi**. Không có body. `:id` là `publicId` dạng UUID.

Chỉ xóa được buổi ở trạng thái `CREATED`, `COMPLETED`, `FAILED`, `CANCELLED`. Buổi `IN_PROGRESS`, `SUBMITTED`, `SCORING` còn đang nhận video hoặc đang được chấm nên bị từ chối.

### 7.1. Response `200 OK`

```jsonc
{
  "statusCode": 200,
  "success": true,
  "data": null,
  "message": "Interview deleted",
  "timestamp": "2026-12-07T08:00:00.000Z"
}
```

### 7.2. Lỗi

| HTTP | `code` | Khi nào |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | `:id` không phải UUID |
| 401 | `UNAUTHORIZED` | Thiếu hoặc sai token |
| 404 | `NOT_FOUND` | Không tồn tại, của người khác, hoặc đã xóa |
| 409 | `CONFLICT` | Buổi đang `IN_PROGRESS`, `SUBMITTED` hoặc `SCORING` |
| 500 | `INTERNAL_SERVER_ERROR` | Lỗi truy vấn database. `message` là `"Failed to delete the interview"` |

### 7.3. Sau khi xóa

Dòng dữ liệu cùng câu hỏi, câu trả lời, điểm, cheat log và video trên Cloudinary vẫn được giữ; chỉ `deleted_at` được ghi. Mọi API đọc hoặc thao tác trên buổi đó (danh sách, chi tiết, thống kê, start, upload câu trả lời, sinh câu hỏi, cheat log, kết quả chấm) coi như buổi không tồn tại. Chưa có API khôi phục.

Nhận xét AI tổng hợp đã lưu không bị viết lại ngay. Xóa một buổi `COMPLETED` làm số buổi thay đổi nên `GET /api/interviews/insight` trả `isStale: true`, và lần `POST` sau tạo lại nhận xét từ các buổi còn lại.

---

## 8. Quan hệ với `GET /api/interview-session`

`GET /api/interview-session` (thuộc `InterviewModule`) đã làm sẵn việc liệt kê session của người gọi có phân trang, nhưng không lọc theo thời gian và không trả điểm. Kể từ module này, endpoint đó được đánh **deprecated** trong Swagger và `GET /api/interviews` là endpoint chính thức cho màn danh sách.

Endpoint cũ vẫn hoạt động để frontend có thời gian chuyển sang endpoint mới. Khác biệt khi chuyển:

| | `GET /api/interview-session` (deprecated) | `GET /api/interviews` |
| --- | --- | --- |
| Tên field id | `sessionPublicId` | `id` |
| Số câu hỏi | `totalQuestion` | `totalQuestions` |
| `jobDescription` trong item | có | không (chỉ ở API chi tiết) |
| Điểm tổng | không có | `overallScore` |
| Mốc thời gian | chỉ `createdAt` | thêm `startedAt`, `completedAt`, `durationSeconds` |
| Lọc thời gian / trạng thái | không | `fromDate`, `toDate`, `status` |
| Chặn trên `pageSize` | không | 100 |

## 9. Giới hạn đã biết

1. **Lọc theo `createdAt`, không theo thời điểm hoàn thành.** Người dùng lọc "tháng 10" sẽ thấy buổi phỏng vấn *tạo* trong tháng 10, kể cả khi nó hoàn thành sang tháng 11.
2. **Không lọc theo khoảng điểm.** Màn danh sách hiển thị `overallScore` nhưng không cho lọc theo nó. Thêm sau sẽ cần index trên `scores.overall_score`.
3. **Phân trang bằng offset.** `skip/take` nên càng lật tới trang sâu càng chậm, và nếu có buổi phỏng vấn mới được tạo giữa hai lần gọi thì bản ghi ở ranh giới trang có thể bị lặp hoặc bị nhảy. Với số buổi phỏng vấn của một người dùng thì không đáng lo; đổi sang cursor-based là việc của sau này nếu dữ liệu lớn lên.
4. **Không tìm theo từ khóa** trên `title` hoặc `jobDescription`.
5. **`PageResult` trả cả `currentPage` lẫn `pageNumber`** với cùng giá trị. Giữ nguyên vì các endpoint khác đã phụ thuộc vào shape này.
6. **Không có điểm, nhận xét hay tiêu chí cho từng câu hỏi.** LLM chấm cả buổi trong một lần và schema chỉ có bảng `scores` / `interview_summaries` cấp buổi. Muốn có cần bảng mới (ví dụ `question_evaluations`), đổi prompt và worker của Scoring module.
7. **Không có trạng thái xử lý transcript.** Transcript do frontend gửi kèm khi save answer (bắt buộc), backend không chạy speech-to-text, nên không có trạng thái `PROCESSING` / `FAILED` để trả.
8. **Không có `startedAt` của lần chấm hay phần trăm tiến độ.** Lúc chuyển sang `SCORING` không được lưu thời điểm; pg-boss không theo dõi phần trăm.
9. **`videoUrl` là URL public.** Ai có link đều xem được, và path chứa UUID của user/session. Muốn khóa lại cần chuyển upload sang `type: authenticated` và sinh signed delivery URL lúc đọc; việc đó ảnh hưởng luồng upload. Video bị xóa trên Cloudinary sẽ 404 ở phía frontend; backend không phát hiện vì cố ý không gọi Cloudinary mỗi request.
10. **`totalQuestions` là số frontend báo lúc submit**, có thể khác số phần tử `questions`.
11. **ADMIN cũng chỉ xem được buổi phỏng vấn của chính mình** (404 với buổi của người khác), khác với Scoring module nơi ADMIN xem được mọi session.
12. **Radar chỉ có 3 trục.** Mỗi buổi chỉ có 3 tiêu chí cấp buổi (`content`, `relevance`, `confidence`); muốn nhiều trục hơn phải có điểm theo domain hoặc theo câu, tức là đổi rubric của Scoring module.
13. **`trend` là từng buổi, không gom theo tuần/tháng.** Gom theo khoảng thời gian cần chốt múi giờ của ranh giới tuần/tháng; để sau nếu số buổi lớn.
14. **Các số của `stats` không chung một snapshot.** Bốn câu SQL chạy song song dưới Read Committed; một buổi vừa chấm xong giữa chừng có thể làm `completedSessions` và `trend` lệch nhau 1 buổi. Gọi lại là khớp.
15. **`answeredQuestions` đếm cả transcript chỉ có khoảng trắng.** Điều kiện là khác `NULL` và khác chuỗi rỗng.
16. **`POST /api/interviews/insight` gọi AI đồng bộ.** Request có thể mất từ vài giây tới vài chục giây khi provider chậm hoặc phải fallback. Nếu độ trễ thành vấn đề thì chuyển sang hàng đợi pg-boss.
17. **Nhận xét chỉ bị coi là cũ khi số buổi `COMPLETED` hoặc mốc hoàn thành mới nhất thay đổi.** Đổi prompt (`prompt_version`) không tự làm cũ nhận xét đã lưu.
18. **Chi tiết đưa vào nhận xét chỉ lấy từ 20 buổi gần nhất.** Các buổi cũ hơn chỉ góp mặt qua số trung bình.
19. **Giới hạn 5 lần / giờ là fixed window trên Redis.** Lần bị từ chối vẫn được đếm. Người dùng có thể dùng hết lượt ở cuối một cửa sổ rồi dùng tiếp ngay ở đầu cửa sổ sau.
