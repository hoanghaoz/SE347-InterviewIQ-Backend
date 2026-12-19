/**
 * Starter set for the shared question bank: 10 backend, 10 frontend, 10 AI engineer.
 * The table has no "track" column, so the track is named in the question itself.
 * Each content must stay within MAX_QUESTION_CONTENT_LENGTH (500).
 */
export type StarterQuestion = {
  readonly content: string;
  readonly domain: 'TECHNICAL' | 'BEHAVIORAL' | 'SITUATIONAL';
  readonly difficulty: 'EASY' | 'MEDIUM' | 'HARD';
};

export const STARTER_SYSTEM_QUESTIONS: readonly StarterQuestion[] = [
  // Backend
  {
    content:
      'Backend: Phân biệt PUT và PATCH trong REST API. Khi nào một endpoint nên trả 201, 204 và 409?',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'Backend: Index trong cơ sở dữ liệu quan hệ hoạt động thế nào? Khi nào thêm index lại làm hệ thống chậm đi?',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'Backend: Giải thích các mức cô lập giao dịch (transaction isolation) trong PostgreSQL. Lỗi "lost update" xảy ra thế nào và bạn chặn nó ra sao?',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'Backend: JWT access token và refresh token khác nhau thế nào? Bạn thu hồi quyền của một người dùng ngay lập tức bằng cách nào khi access token còn hạn?',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Backend: Vấn đề N+1 query là gì? Hãy mô tả cách phát hiện và cách khắc phục nó khi dùng một ORM.',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Backend: Khi nào bạn đưa một tác vụ vào hàng đợi (message queue) thay vì xử lý ngay trong request? Làm sao để một job chạy lại nhiều lần vẫn không gây sai dữ liệu (idempotent)?',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Backend: Thiết kế cơ chế rate limiting cho một API công khai chạy trên nhiều instance. Bạn chọn thuật toán nào và lưu bộ đếm ở đâu?',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'Backend: Liệt kê các cách tấn công phổ biến vào một REST API (SQL injection, SSRF, IDOR...) và cách bạn phòng tránh từng loại.',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Backend: Lúc 2 giờ sáng, API production bắt đầu trả lỗi 500 cho 30% request. Bạn điều tra và xử lý theo những bước nào?',
    domain: 'SITUATIONAL',
    difficulty: 'HARD',
  },
  {
    content:
      'Backend: Kể về một lần bạn phải thay đổi schema cơ sở dữ liệu khi hệ thống đang có người dùng. Bạn làm thế nào để không mất dữ liệu và không gây gián đoạn?',
    domain: 'BEHAVIORAL',
    difficulty: 'MEDIUM',
  },

  // Frontend
  {
    content:
      'Frontend: Giải thích event loop của JavaScript trong trình duyệt. Microtask và macrotask khác nhau thế nào?',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'Frontend: Trong React, state và props khác nhau thế nào? Khi nào bạn nên nâng state lên component cha?',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'Frontend: useEffect chạy khi nào và mảng dependency ảnh hưởng ra sao? Nêu một lỗi thường gặp với useEffect và cách sửa.',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Frontend: Những nguyên nhân nào khiến một component React render lại không cần thiết? Bạn đo và tối ưu bằng cách nào?',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Frontend: So sánh CSR, SSR và SSG. Mỗi cách ảnh hưởng thế nào đến SEO và thời gian tải trang đầu tiên?',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'Frontend: Lưu access token ở localStorage hay cookie HttpOnly? Phân tích rủi ro XSS và CSRF của từng cách.',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'Frontend: Core Web Vitals (LCP, INP, CLS) đo điều gì? Nêu cách cải thiện từng chỉ số.',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'Frontend: Làm sao để một form đăng ký dễ tiếp cận (accessibility) cho người dùng trình đọc màn hình và người chỉ dùng bàn phím?',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'Frontend: Người dùng báo một trang danh sách rất chậm khi có 10.000 dòng dữ liệu. Bạn tìm nguyên nhân và cải thiện theo những bước nào?',
    domain: 'SITUATIONAL',
    difficulty: 'HARD',
  },
  {
    content:
      'Frontend: Kể về một lần bạn không đồng ý với thiết kế giao diện của designer. Bạn trao đổi thế nào và kết quả ra sao?',
    domain: 'BEHAVIORAL',
    difficulty: 'MEDIUM',
  },

  // AI engineer
  {
    content:
      'AI Engineer: Overfitting là gì? Nêu ba cách phát hiện và ba cách giảm overfitting.',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'AI Engineer: Phân biệt precision, recall và F1-score. Với bài toán phát hiện gian lận, bạn ưu tiên chỉ số nào và vì sao?',
    domain: 'TECHNICAL',
    difficulty: 'EASY',
  },
  {
    content:
      'AI Engineer: Giải thích cơ chế self-attention trong Transformer. Vì sao độ phức tạp của nó tăng theo bình phương độ dài chuỗi?',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'AI Engineer: RAG (Retrieval-Augmented Generation) hoạt động thế nào? Khi nào nên dùng RAG thay vì fine-tune mô hình?',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'AI Engineer: Embedding là gì? Bạn chọn cách chia nhỏ tài liệu (chunking) và độ đo tương đồng thế nào cho một hệ thống tìm kiếm ngữ nghĩa?',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'AI Engineer: Prompt injection là gì? Nêu các biện pháp bạn áp dụng khi đưa dữ liệu người dùng (ví dụ nội dung CV) vào prompt của LLM.',
    domain: 'TECHNICAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'AI Engineer: Làm sao đánh giá chất lượng câu trả lời của một ứng dụng LLM khi không có đáp án đúng duy nhất? Mô tả quy trình đánh giá bạn sẽ xây dựng.',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'AI Engineer: Mô tả quy trình đưa một mô hình machine learning lên production và theo dõi nó (data drift, giám sát, cập nhật mô hình).',
    domain: 'TECHNICAL',
    difficulty: 'HARD',
  },
  {
    content:
      'AI Engineer: Chi phí gọi API LLM của sản phẩm tăng gấp ba trong một tháng. Bạn phân tích nguyên nhân và giảm chi phí bằng những cách nào?',
    domain: 'SITUATIONAL',
    difficulty: 'MEDIUM',
  },
  {
    content:
      'AI Engineer: Kể về một lần mô hình hoặc tính năng AI của bạn cho kết quả sai trước người dùng. Bạn xử lý và rút ra bài học gì?',
    domain: 'BEHAVIORAL',
    difficulty: 'MEDIUM',
  },
];
