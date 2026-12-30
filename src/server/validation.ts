import { z } from 'zod';
import { AppError } from './errors';
export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown
): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('invalid_input', 400);
  return result.data;
}
