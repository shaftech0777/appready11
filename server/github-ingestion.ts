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

  if (!VALID_SEGMENT_RE.test(owner) || !VALID_SEGMENT_RE.test(repo) || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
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
    'User-Agent': 'AppReady-AI-MVP',
  };
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }
  return headers;
}

const ALLOWED_DOWNLOAD_HOSTS = new Set(['api.github.com', 'codeload.github.com', 'github.com']);

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPublicGitHubRepository(
  rawUrl: string,
  branchOverride?: string,
): Promise<GitHubFetchResult> {
  const parsed = parseAndValidateGitHubUrl(rawUrl, branchOverride);
  const headers = getGitHubHeaders();

  const repoMetaUrl = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;
  let metaRes: Response;
  try {
    metaRes = await fetchWithTimeout(repoMetaUrl, { headers, redirect: 'manual' }, 10000);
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
      `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/commits/${encodeURIComponent(targetBranch)}`,
      { headers, redirect: 'manual' },
      8000,
    );
    if (commitRes.ok) {
      const commitJson = (await commitRes.json()) as { sha?: string };
      if (commitJson.sha) commitSha = commitJson.sha.slice(0, 12);
    }
  } catch {
    // Non-fatal metadata enrichment
  }

  // Safely resolve zipball redirect, checking host allowlist before following
  const zipballUrl = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/zipball/${encodeURIComponent(targetBranch)}`;
  let zipRes: Response;
  try {
    const initial = await fetchWithTimeout(zipballUrl, { headers, redirect: 'manual' }, 15000);
    if (initial.status >= 300 && initial.status < 400) {
      const loc = initial.headers.get('location');
      if (!loc) throw new Error('GitHub redirect missing target URL.');
      const redirectUrl = new URL(loc);
      if (redirectUrl.protocol !== 'https:' || !ALLOWED_DOWNLOAD_HOSTS.has(redirectUrl.hostname.toLowerCase())) {
        throw new Error('Blocked unsafe redirect outside GitHub download hosts.');
      }
      zipRes = await fetchWithTimeout(redirectUrl.toString(), { headers: { 'User-Agent': 'AppReady-AI-MVP' } }, 20000);
    } else {
      zipRes = initial;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Blocked unsafe redirect')) throw err;
    throw new Error('Failed to download repository archive from GitHub. Try uploading a ZIP archive instead.');
  }

  if (!zipRes.ok) {
    throw new Error(`Could not download archive for branch "${targetBranch}" (HTTP ${zipRes.status}).`);
  }

  const contentLength = Number(zipRes.headers.get('content-length') || '0');
  if (contentLength > ZIP_LIMITS.MAX_ARCHIVE_BYTES) {
    throw new Error('Repository archive exceeds the 15 MB download limit.');
  }

  const arrayBuffer = await zipRes.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const extracted = await safelyExtractZip(buffer, { stripSingleRootDir: true });

  return {
    ...extracted,
    canonicalUrl: parsed.canonicalUrl,
    defaultBranch: targetBranch,
    commitSha,
    archiveSizeBytes: buffer.byteLength,
  };
}
