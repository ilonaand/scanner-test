import manifest from './manifest';
import { applicationConfig } from './config';
export async function applicationReadiness() {
  const identity = {
    applicationId: manifest.applicationId,
    launchId: process.env.NAYTRON_LAUNCH_ID,
  };
  try {
    applicationConfig();
    return { status: 200, body: { ...identity, ready: true } };
  } catch {
    return {
      status: 503,
      body: { ...identity, ready: false, error: 'configuration' },
    };
  }
}
