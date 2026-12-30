import manifest from './manifest';
import { AppError } from './errors';
export function applicationConfig() {
  let origin: URL;
  try {
    origin = new URL(process.env.APPLICATION_ORIGIN ?? '');
  } catch {
    throw new AppError('configuration', 503);
  }
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new AppError('configuration', 503);
  return { applicationId: manifest.applicationId, origin: origin.origin };
}
export function requireSameOrigin(request: Request) {
  if (request.headers.get('origin') !== applicationConfig().origin)
    throw new AppError('foreign_origin', 403);
}
export function safeRedirect(url: string) {
  const { origin } = applicationConfig();
  try {
    const target = new URL(url, origin);
    return target.origin === origin ? target.href : origin;
  } catch {
    return origin;
  }
}
