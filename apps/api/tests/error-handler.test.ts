import express from 'express';
import supertest from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../src/config/logger';
import { errorHandler } from '../src/middleware/errorHandler';

describe('error handler', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns a fixed 500 envelope for unexpected errors', async () => {
    const log = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const app = express();

    app.get('/boom', () => {
      throw Object.assign(new Error('internal database detail P2023'), {
        status: 429,
        code: 'P2023',
      });
    });
    app.use(errorHandler);

    const response = await supertest(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body.error).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. The incident has been logged.',
    });
    expect(response.text).not.toContain('P2023');
    expect(response.text).not.toContain('internal database detail');
    expect(log).toHaveBeenCalledWith(
      'Unhandled request error',
      expect.objectContaining({ originalStatus: 429, originalCode: 'P2023' }),
    );
  });
});
