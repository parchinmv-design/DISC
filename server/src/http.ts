import type { Request, RequestHandler } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}
export const route =
  (handler: (req: Request, res: Parameters<RequestHandler>[1]) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    void handler(req, res).catch(next);
  };
export const positiveId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const id = (value: unknown): number =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(positiveId)
    .parse(value);
export const content = (maximum: number) => z.string().trim().min(1).max(maximum);
export function serialize<T>(work: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(work, work);
  mutationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
let mutationQueue: Promise<unknown> = Promise.resolve();
