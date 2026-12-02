import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    // Never leak internals (SQL errors, stack traces) for unexpected failures.
    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error occurred. Please try again later.' };

    // Log the path without its query string (it can carry one-time tokens) and never request bodies.
    this.logger.error(
      `[${request.requestId || '-'}] ${request.method} ${request.path} - ${status} - ${
        exception instanceof Error ? exception.message.slice(0, 300) : 'non-error exception'
      }`
    );

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.path,
      requestId: request.requestId,
      error: typeof message === 'object' ? message : { message }
    });
  }
}
