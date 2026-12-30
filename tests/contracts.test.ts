import { test } from 'node:test';
import assert from 'node:assert/strict';
import manifest from '../src/server/manifest';
test('application has a stable identity', () =>
  assert.match(manifest.applicationId, /^[a-f0-9]{32}$/u));
