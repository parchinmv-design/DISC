export class ApiError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;
  constructor(status: number, message: string, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}
export async function readResponse<T>(response: Response): Promise<T> {
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'Не удалось выполнить запрос. Попробуйте ещё раз.';
    const details = data && typeof data === 'object' ? (data as Record<string, unknown>) : undefined;
    throw new ApiError(
      response.status,
      message,
      typeof details?.code === 'string' ? details.code : undefined,
      details,
    );
  }
  if (data === null) throw new ApiError(502, 'Сервер вернул пустой ответ.');
  return data as T;
}
