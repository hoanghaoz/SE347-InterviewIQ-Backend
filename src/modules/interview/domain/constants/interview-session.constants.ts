import { CommonSessionStatus } from '../enums/interview-enum';

// Buổi đang chạy (IN_PROGRESS, SUBMITTED, SCORING) không được xóa: upload video
// và worker chấm điểm còn đang ghi vào nó.
export const DELETABLE_SESSION_STATUSES: readonly CommonSessionStatus[] = [
  CommonSessionStatus.CREATED,
  CommonSessionStatus.COMPLETED,
  CommonSessionStatus.FAILED,
  CommonSessionStatus.CANCELLED,
];
