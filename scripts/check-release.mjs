import { existsSync, readFileSync } from 'node:fs';

try {
  const release = JSON.parse(readFileSync(0, 'utf8'));
  const expected = process.env.EXPECTED_SHA;
  if (!expected || !/^[a-f0-9]{40}$/.test(expected) || release.revision !== expected) {
    throw new Error('The expected app release is not available yet.');
  }
  if (existsSync('release/index.html')) await import('./check-published-assets.mjs');
  console.log('Expected app release verified.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Release verification failed.');
  process.exitCode = 1;
}
