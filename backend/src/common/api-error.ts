import { HttpException } from '@nestjs/common';

export type ErrorFields = Record<string, string>;

export class ApiError extends HttpException {
  constructor(
    status: number,
    code: string,
    message: string,
    fields?: ErrorFields,
  ) {
    super({ code, message, ...(fields ? { fields } : {}) }, status);
  }
}
