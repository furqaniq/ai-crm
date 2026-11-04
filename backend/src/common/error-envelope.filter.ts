import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { Response } from 'express';

const CODES: Record<number, string> = {
  400: 'validation_error',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'invalid_state',
};

@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      if (
        typeof payload === 'object' &&
        payload !== null &&
        'code' in payload &&
        'message' in payload
      ) {
        response.status(status).json({ error: payload });
        return;
      }

      const rawMessage =
        typeof payload === 'string'
          ? payload
          : (payload as { message?: string | string[] }).message;
      const message = Array.isArray(rawMessage)
        ? rawMessage.join(', ')
        : (rawMessage ?? 'Request failed');

      response.status(status).json({
        error: { code: CODES[status] ?? 'error', message },
      });
      return;
    }

    console.error(exception);
    response.status(500).json({
      error: { code: 'internal_error', message: 'Internal server error' },
    });
  }
}
