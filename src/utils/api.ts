export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  // The session lives in an HttpOnly cookie that the browser sends automatically
  headers.set('X-Requested-With', 'kerayehchi');

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const msg =
      (data && typeof data.error === 'string' && data.error) ||
      'خطا در برقراری ارتباط با سرور. لطفاً دوباره تلاش کنید.';
    throw new ApiError(msg, res.status);
  }

  return data as T;
}

export async function fetchProtectedImageObjectUrl(path: string): Promise<string> {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error('بارگذاری تصویر QR مجاز یا موفق نبود.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
