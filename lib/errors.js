export class HttpError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function errorPayload(err) {
  const status = Number(err?.status) || 500;
  return {
    status,
    body: {
      error: String(err?.message || '服务器内部错误'),
      code: err?.code || (status === 500 ? 'INTERNAL' : 'ERROR'),
    },
  };
}
