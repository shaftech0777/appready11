import dns from 'node:dns/promises';
import net from 'node:net';
import { safelyExtractZip, type SafeZipResult, ZIP_LIMITS } from './zip-security.ts';

export interface ParsedGitHubUrl {
  owner: string;
  repo: string;
  canonicalUrl: string;
  branchHint?: string;
}

export interface GitHubFetchResult extends SafeZipResult {
  canonicalUrl: string;
  defaultBranch: string;
  commitSha: string;
  archiveSizeBytes: number;
}

const VALID_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const ALLOWED_DOWNLOAD_HOSTS = new Set(['api.github.com', 'codeload.github.com', 'github.com']);

export function isPrivateOrReservedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast/reserved
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('fe80')) return true; // Link-local
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertPublicHostResolution(hostname: string): Promise<void> {
  if (net.isIP(hostname) !== 0) {
    throw new Error('IP-literal URLs are not permitted.');
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (records.length === 0) {
    throw new Error(`Unable to resolve host "${hostname}".`);
  }
  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Blocked connection to private or reserved network address.');
    }
  }
}

/**
 * Strictly validates public GitHub repository URLs and guards against SSRF
 * by allowing only https://github.com/<owner>/<repo> with safe path segments.
 */
export function parseAndValidateGitHubUrl(rawUrl: string, branchOverride?: string): ParsedGitHubUrl {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Expected https://github.com/owner/repository.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS GitHub repository URLs are permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    throw new Error('Only github.com repository URLs are permitted.');
  }

  if (parsed.username || parsed.password || parsed.port) {
    throw new Error('GitHub URL must not contain credentials or custom ports.');
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    throw new Error('URL must include both owner and repository name (e.g., https://github.com/owner/repo).');
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');

  if (
    !VALID_SEGMENT_RE.test(owner) ||
    !VALID_SEGMENT_RE.test(repo) ||
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..'
  ) {
    throw new Error('Repository owner or name contains invalid characters.');
  }

  let branchHint = branchOverride?.trim() || undefined;
  if (!branchHint && segments[2] === 'tree' && segments[3]) {
    branchHint = segments.slice(3).join('/');
  }

  if (branchHint && !/^[a-zA-Z0-9._/-]+$/.test(branchHint)) {
    throw new Error('Requested branch name contains invalid characters.');
  }

  return {
    owner,
    repo,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
    branchHint,
  };
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'AppReady-AI-Backend',
  };
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }
  return headers;
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs = 15000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('GitHub request timeout')), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Streams response body bytes with a hard ceiling so oversized archives are
 * aborted immediately rather than buffering unbounded payloads into memory.
 */
export async function readResponseWithByteLimit(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const contentLength = Number(response.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new Error(`Repository archive exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB download limit.`);
  }

  if (!response.body) {
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error(`Repository archive exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB download limit.`);
    }
    return Buffer.from(ab);
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel('Archive exceeded maximum allowed size').catch(() => {});
        throw new Error(`Repository archive exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB download limit.`);
      }
      chunks.push(Buffer.from(value));
    }
  }

  return Buffer.concat(chunks, totalBytes);
}

export interface GitHubFetchOptions {
  fetchImpl?: typeof fetch;
  skipDnsCheckForTests?: boolean;
  maxArchiveBytes?: number;
  timeoutMs?: number;
}

export async function fetchPublicGitHubRepository(
  rawUrl: string,
  branchOverride?: string,
  options?: GitHubFetchOptions,
): Promise<GitHubFetchResult> {
  const parsed = parseAndValidateGitHubUrl(rawUrl, branchOverride);
  const fetchImpl = options?.fetchImpl ?? fetch;
  const maxBytes = options?.maxArchiveBytes ?? ZIP_LIMITS.MAX_ARCHIVE_BYTES;
  const timeoutMs = options?.timeoutMs ?? 15000;
  const headers = getGitHubHeaders();

  if (!options?.skipDnsCheckForTests) {
    await assertPublicHostResolution('api.github.com');
  }

  const repoMetaUrl = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;
  let metaRes: Response;
  try {
    metaRes = await fetchWithTimeout(fetchImpl, repoMetaUrl, { headers, redirect: 'manual' }, Math.min(timeoutMs, 10000));
  } catch {
    throw new Error('Unable to reach GitHub API from this environment. Try uploading a ZIP archive instead.');
  }

  if (metaRes.status === 404) {
    throw new Error('Repository not found or is private. Only public GitHub repositories are supported without OAuth.');
  }
  if (metaRes.status === 403 || metaRes.status === 429) {
    throw new Error('GitHub API rate limit reached. Try again later or upload the source code as a ZIP archive.');
  }
  if (!metaRes.ok) {
    throw new Error(`GitHub returned status ${metaRes.status} when reading repository metadata.`);
  }

  const meta = (await metaRes.json()) as {
    default_branch?: string;
    private?: boolean;
    size?: number;
  };

  if (meta.private) {
    throw new Error('Private repositories require authorized GitHub OAuth. Please upload a ZIP archive instead.');
  }
  if (typeof meta.size === 'number' && meta.size > 40000) {
    throw new Error('Repository exceeds the 40 MB MVP inspection limit. Upload a ZIP of the relevant mobile app folder.');
  }

  const targetBranch = parsed.branchHint || meta.default_branch || 'main';

  let commitSha = 'unknown';
  try {
    const commitRes = await fetchWithTimeout(
      fetchImpl,
      `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/commits/${encodeURIComponent(targetBranch)}`,
      { headers, redirect: 'manual' },
      Math.min(timeoutMs, 8000),
    );
    if (commitRes.ok) {
      const commitJson = (await commitRes.json()) as { sha?: string };
      if (commitJson.sha) commitSha = commitJson.sha.slice(0, 12);
    }
  } catch {
    // Non-fatal metadata enrichment
  }

  const zipballUrl = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/zipball/${encodeURIComponent(targetBranch)}`;
  let zipRes: Response;
  try {
    const initial = await fetchWithTimeout(fetchImpl, zipballUrl, { headers, redirect: 'manual' }, timeoutMs);
    if (initial.status >= 300 && initial.status < 400) {
      const loc = initial.headers.get('location');
      if (!loc) throw new Error('GitHub redirect missing target URL.');
      const redirectUrl = new URL(loc);
      if (redirectUrl.protocol !== 'https:' || !ALLOWED_DOWNLOAD_HOSTS.has(redirectUrl.hostname.toLowerCase())) {
        throw new Error('Blocked unsafe redirect outside GitHub download hosts.');
      }
      if (!options?.skipDnsCheckForTests) {
        await assertPublicHostResolution(redirectUrl.hostname);
      }
      zipRes = await fetchWithTimeout(
        fetchImpl,
        redirectUrl.toString(),
        { headers: { 'User-Agent': 'AppReady-AI-Backend' }, redirect: 'manual' },
        timeoutMs,
      );
      if (zipRes.status >= 300 && zipRes.status < 400) {
        throw new Error('Blocked unexpected nested redirect during archive download.');
      }
    } else {
      zipRes = initial;
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Blocked') || err.message.includes('private'))) {
      throw err;
    }
    throw new Error('Failed to download repository archive from GitHub. Try uploading a ZIP archive instead.');
  }

  if (!zipRes.ok) {
    throw new Error(`Could not download archive for branch "${targetBranch}" (HTTP ${zipRes.status}).`);
  }

  const buffer = await readResponseWithByteLimit(zipRes, maxBytes);
  const extracted = await safelyExtractZip(buffer, { stripSingleRootDir: true });

  return {
    ...extracted,
    canonicalUrl: parsed.canonicalUrl,
    defaultBranch: targetBranch,
    commitSha,
    archiveSizeBytes: buffer.byteLength,
  };
}
