// packages/api-client/src/errors.ts

export class TimeTableApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(params: {
    message: string;
    status: number;
    code?: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'TimeTableApiError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
  }
}
