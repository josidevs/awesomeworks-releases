// The daily watch of the release log (.github/workflows/watch.yml). It compares what players are offered with the
// newest entry of this log:
//   - the website's release.json names that version and the hash this log holds for its installer;
//   - the installer the website actually serves, downloaded in full, has that hash (and the macOS one, when listed);
//   - the game service publishes that version to installed launchers.
// A release is being closed for a few minutes after its update window (the site deploys, then the entry is published),
// so a mismatch is looked at again for half an hour before it fails.
// Exit 0 when everything agrees, 1 otherwise. With HC_URL set (a Healthchecks ping URL), every run reports there too,
// so a watch that stopped running is noticed as well.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = process.env.WATCH_SITE ?? 'https://www.awesomeworks.dev', SERVICE = process.env.WATCH_SERVICE ?? 'https://api.awesomeworks.dev';
const REPO = process.env.GITHUB_REPOSITORY, TOKEN = process.env.GITHUB_TOKEN, HC_URL = process.env.HC_URL;
const TRIES = Number(process.env.WATCH_TRIES ?? 7), WAIT_MS = Number(process.env.WATCH_WAIT_MS ?? 5 * 60_000);

async function get(url, headers = {}) {
  const response = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(10 * 60_000) });
  if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
  return response;
}
async function hashOf(url) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of (await get(url)).body) { hash.update(chunk); size += chunk.length; }
  return { sha256: hash.digest('hex'), size };
}

/** Every disagreement between the log's newest entry and what the site and the service offer; empty when none. */
export async function compare({ site = SITE, service = SERVICE, repo = REPO, token = TOKEN } = {}) {
  const found = [];
  const api = { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const latest = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: api });
  if (latest.status === 404) return ['This log has no entry.'];
  if (!latest.ok) throw new Error(`The log's newest entry could not be read (${latest.status}).`);
  const entry = await latest.json(), version = String(entry.tag_name).replace(/^v/, '');
  const asset = entry.assets?.find(file => file.name === 'SHA256SUMS.txt');
  if (!asset) return [`The entry ${entry.tag_name} has no SHA256SUMS.txt.`];
  const sums = new Map((await (await get(asset.browser_download_url)).text()).split('\n').map(line => /^([0-9a-f]{64}) {2}(\S+)$/.exec(line)).filter(Boolean).map(match => [match[2], match[1]]));

  const release = (await (await get(`${site}/release.json`)).json()).release ?? {};
  if (release.version !== version) found.push(`The website offers ${release.version ?? 'no release'}; the log's newest entry is ${version}.`);
  for (const file of [release.artifact, release.macos].filter(Boolean)) {
    const logged = sums.get(file.name);
    if (!logged) { found.push(`The website offers ${file.name}, which the entry ${entry.tag_name} does not list.`); continue; }
    if (file.sha256 !== logged) found.push(`The website names the hash ${file.sha256} for ${file.name}; the log holds ${logged}.`);
    const served = await hashOf(new URL(file.url, site));
    if (served.sha256 !== logged) found.push(`The website serves a ${file.name} with the hash ${served.sha256} (${served.size} bytes); the log holds ${logged}.`);
  }
  const published = (await (await get(`${service}/status`)).json()).release?.latest ?? null;
  if (published !== version) found.push(`The service publishes ${published ?? 'no release'} to launchers; the log's newest entry is ${version}.`);
  return found;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let found = [];
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try { found = await compare(); } catch (error) { found = [`The watch could not finish: ${error.message}`]; }
    if (!found.length || attempt === TRIES) break;
    console.log(`Try ${attempt} of ${TRIES}: ${found.length} thing${found.length === 1 ? '' : 's'} differ; looking again in ${Math.round(WAIT_MS / 60_000)} min.`);
    await new Promise(resolve => setTimeout(resolve, WAIT_MS));
  }
  for (const line of found) console.error(`MISMATCH: ${line}`);
  console.log(found.length ? 'The website or the service does not match the release log.' : 'The website and the service match the newest entry of the release log.');
  if (HC_URL) await fetch(found.length ? `${HC_URL.replace(/\/$/, '')}/fail` : HC_URL, { method: 'POST', body: found.join('\n').slice(0, 9000) }).catch(() => {});
  process.exitCode = found.length ? 1 : 0;
}
