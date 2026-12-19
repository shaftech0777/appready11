import JSZip from 'jszip';
import type { FileInventoryItem, SourceFileRecord } from '../shared/types.ts';

export const ZIP_LIMITS = {
  MAX_ARCHIVE_BYTES: 15 * 1024 * 1024, // 15 MB compressed
  MAX_UNCOMPRESSED_BYTES: 50 * 1024 * 1024, // 50 MB total uncompressed
  MAX_SINGLE_FILE_BYTES: 2 * 1024 * 1024, // 2 MB per inspected text file
  MAX_ENTRIES: 2000,
  MAX_NESTING_DEPTH: 20,
  MAX_COMPRESSION_RATIO: 100,
  MAX_PROCESS_TIME_MS: 10_000,
};

const ALLOWED_TEXT_EXTENSIONS = new Set([
  '.xml',
  '.gradle',
  '.kts',
  '.properties',
  '.kt',
  '.java',
  '.plist',
  '.entitlements',
  '.xcprivacy',
  '.swift',
  '.m',
  '.mm',
  '.h',
  '.yaml',
  '.yml',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.rb',
  '.pbxproj',
]);

const RELEVANT_BASENAMES = new Set([
  'androidmanifest.xml',
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'settings.gradle.kts',
  'gradle.properties',
  'info.plist',
  'privacyinfo.xcprivacy',
  'podfile',
  'package.swift',
  'pubspec.yaml',
  'package.json',
  'network_security_config.xml',
  'app.json',
  'eas.json',
]);

export interface SafeZipResult {
  files: SourceFileRecord[];
  inventory: FileInventoryItem[];
  fileCount: number;
  inspectedFileCount: number;
  skippedFileCount: number;
  warnings: string[];
}

export function isUnsafeArchivePath(rawPath: string): boolean {
  if (!rawPath || rawPath.includes('\0')) return true;
  const normalized = rawPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return true;
  const segments = normalized.split('/');
  return segments.some((seg) => seg === '..');
}

function classifyFileKind(lowerPath: string, baseName: string): FileInventoryItem['kind'] {
  if (baseName === 'androidmanifest.xml' || baseName === 'info.plist' || baseName === 'privacyinfo.xcprivacy') {
    return 'manifest';
  }
  if (
    baseName === 'build.gradle' ||
    baseName === 'build.gradle.kts' ||
    baseName === 'podfile' ||
    baseName === 'package.swift' ||
    baseName === 'pubspec.yaml' ||
    baseName === 'package.json'
  ) {
    return 'dependency';
  }
  if (lowerPath.endsWith('.xml') || lowerPath.endsWith('.plist') || lowerPath.endsWith('.entitlements') || lowerPath.endsWith('.properties') || lowerPath.endsWith('.gradle') || lowerPath.endsWith('.kts')) {
    return 'config';
  }
  if (lowerPath.endsWith('.kt') || lowerPath.endsWith('.java') || lowerPath.endsWith('.swift') || lowerPath.endsWith('.m') || lowerPath.endsWith('.ts') || lowerPath.endsWith('.tsx') || lowerPath.endsWith('.js') || lowerPath.endsWith('.jsx')) {
    return 'source';
  }
  return 'other';
}

function classifyFilePlatform(lowerPath: string, baseName: string): FileInventoryItem['platform'] {
  if (
    lowerPath.includes('android/') ||
    baseName === 'androidmanifest.xml' ||
    baseName.endsWith('.gradle') ||
    baseName.endsWith('.gradle.kts') ||
    baseName === 'gradle.properties' ||
    lowerPath.endsWith('.kt') ||
    lowerPath.endsWith('.java')
  ) {
    return 'android';
  }
  if (
    lowerPath.includes('ios/') ||
    baseName === 'info.plist' ||
    baseName === 'privacyinfo.xcprivacy' ||
    baseName === 'podfile' ||
    baseName === 'package.swift' ||
    lowerPath.endsWith('.entitlements') ||
    lowerPath.includes('.xcodeproj/') ||
    lowerPath.includes('.xcworkspace/') ||
    lowerPath.endsWith('.swift') ||
    lowerPath.endsWith('.m')
  ) {
    return 'ios';
  }
  return 'shared';
}

function isRelevantForInspection(lowerPath: string, baseName: string): boolean {
  if (
    lowerPath.includes('node_modules/') ||
    lowerPath.includes('.git/') ||
    lowerPath.includes('/build/') ||
    lowerPath.includes('pods/') ||
    lowerPath.includes('.dart_tool/')
  ) {
    return false;
  }
  if (RELEVANT_BASENAMES.has(baseName)) return true;
  if (baseName.endsWith('.entitlements') || baseName.endsWith('.plist') || baseName.endsWith('.xcprivacy')) return true;
  if (lowerPath.includes('network_security_config') && baseName.endsWith('.xml')) return true;
  // Inspect selected source files for security/privacy indicators without loading gigantic repos
  const dotIdx = baseName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? baseName.slice(dotIdx) : '';
  if (!ALLOWED_TEXT_EXTENSIONS.has(ext)) return false;
  if (['.kt', '.java', '.swift', '.m', '.mm', '.ts', '.tsx', '.js', '.jsx'].includes(ext)) {
    return true;
  }
  return false;
}

export function stripCommonTopFolder(paths: string[]): string {
  if (paths.length === 0) return '';
  const firstSegments = paths
    .map((p) => p.replace(/\\/g, '/').split('/').filter(Boolean))
    .filter((parts) => parts.length > 1);
  if (firstSegments.length !== paths.length) return '';
  const candidate = firstSegments[0][0];
  if (firstSegments.every((parts) => parts[0] === candidate)) {
    return `${candidate}/`;
  }
  return '';
}

export async function safelyExtractZip(
  buffer: Buffer,
  options?: { stripSingleRootDir?: boolean },
): Promise<SafeZipResult> {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded archive is empty.');
  }
  if (buffer.length > ZIP_LIMITS.MAX_ARCHIVE_BYTES) {
    throw new Error(
      `Archive exceeds the maximum allowed size of ${Math.round(ZIP_LIMITS.MAX_ARCHIVE_BYTES / (1024 * 1024))} MB.`,
    );
  }
  // Verify ZIP magic bytes (PK\x03\x04, PK\x05\x06, PK\x07\x08)
  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
  if (!isZipMagic) {
    throw new Error('File does not appear to be a valid ZIP archive.');
  }

  // Pre-scan raw ZIP local file headers (PK\x03\x04) so traversal entries cannot be silently normalized away by JSZip
  let offset = 0;
  while (offset + 30 <= buffer.length) {
    const idx = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset);
    if (idx < 0 || idx + 30 > buffer.length) break;
    const nameLen = buffer.readUInt16LE(idx + 26);
    const extraLen = buffer.readUInt16LE(idx + 28);
    if (idx + 30 + nameLen <= buffer.length && nameLen > 0) {
      const rawName = buffer.subarray(idx + 30, idx + 30 + nameLen).toString('utf8');
      if (isUnsafeArchivePath(rawName)) {
        throw new Error(`Unsafe archive entry path detected and rejected: "${rawName}".`);
      }
    }
    offset = idx + 30 + nameLen + extraLen;
  }

  // Pre-scan raw ZIP central directory headers (PK\x01\x02) to catch spoofed/mismatched traversal paths
  let cdOffset = 0;
  while (cdOffset + 46 <= buffer.length) {
    const idx = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), cdOffset);
    if (idx < 0 || idx + 46 > buffer.length) break;
    const nameLen = buffer.readUInt16LE(idx + 28);
    const extraLen = buffer.readUInt16LE(idx + 30);
    const commentLen = buffer.readUInt16LE(idx + 32);
    if (idx + 46 + nameLen <= buffer.length && nameLen > 0) {
      const rawName = buffer.subarray(idx + 46, idx + 46 + nameLen).toString('utf8');
      if (isUnsafeArchivePath(rawName)) {
        throw new Error(`Unsafe central-directory entry path detected and rejected: "${rawName}".`);
      }
    }
    cdOffset = idx + 46 + nameLen + extraLen + commentLen;
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: false });
  } catch {
    throw new Error('Archive could not be parsed. It may be corrupted or encrypted.');
  }

  const entryNames = Object.keys(zip.files);
  if (entryNames.length > ZIP_LIMITS.MAX_ENTRIES) {
    throw new Error(`Archive contains too many entries (${entryNames.length} > ${ZIP_LIMITS.MAX_ENTRIES}).`);
  }

  const fileEntries = entryNames
    .map((name) => zip.files[name])
    .filter((entry) => entry && !entry.dir);

  const prefixToStrip = options?.stripSingleRootDir
    ? stripCommonTopFolder(fileEntries.map((e) => e.name))
    : '';

  const files: SourceFileRecord[] = [];
  const inventory: FileInventoryItem[] = [];
  const warnings: string[] = [];
  let totalUncompressed = 0;
  let skippedFileCount = 0;
  const MAX_SOURCE_INSPECTIONS = 120;
  let inspectedSourceCount = 0;
  const startedAt = Date.now();

  for (const entry of fileEntries) {
    if (Date.now() - startedAt > ZIP_LIMITS.MAX_PROCESS_TIME_MS) {
      throw new Error('Archive extraction exceeded the safety processing time limit.');
    }

    if (isUnsafeArchivePath(entry.name)) {
      throw new Error(`Unsafe archive entry path detected and rejected: "${entry.name}".`);
    }

    // Reject POSIX symlink entries (external attributes mode 0120000)
    const unixMode = (entry as unknown as { unixPermissions?: number | null }).unixPermissions;
    if (typeof unixMode === 'number' && (unixMode & 0o170000) === 0o120000) {
      warnings.push(`Skipped symbolic link entry: ${entry.name}`);
      skippedFileCount += 1;
      continue;
    }

    const cleanedRaw = prefixToStrip && entry.name.startsWith(prefixToStrip)
      ? entry.name.slice(prefixToStrip.length)
      : entry.name;
    const cleanPath = cleanedRaw.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanPath || isUnsafeArchivePath(cleanPath)) {
      throw new Error(`Unsafe normalized path detected: "${entry.name}".`);
    }

    const lowerPath = cleanPath.toLowerCase();
    const parts = lowerPath.split('/');
    if (parts.length > ZIP_LIMITS.MAX_NESTING_DEPTH) {
      throw new Error(
        `Archive rejected: directory nesting depth exceeds maximum (${ZIP_LIMITS.MAX_NESTING_DEPTH}).`,
      );
    }
    const baseName = parts[parts.length - 1];

    // Inspect declared internal uncompressed size metadata when present before inflating
    const internalData = (entry as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
    const declaredUncompressed = internalData?.uncompressedSize ?? 0;
    const declaredCompressed = internalData?.compressedSize ?? 0;
    if (declaredCompressed > 0 && declaredUncompressed / declaredCompressed > ZIP_LIMITS.MAX_COMPRESSION_RATIO) {
      throw new Error('Archive rejected due to suspicious compression ratio (potential ZIP bomb).');
    }

    inventory.push({
      path: cleanPath,
      sizeBytes: declaredUncompressed,
      kind: classifyFileKind(lowerPath, baseName),
      platform: classifyFilePlatform(lowerPath, baseName),
    });

    if (!isRelevantForInspection(lowerPath, baseName)) {
      skippedFileCount += 1;
      continue;
    }

    const isConfigOrManifest = RELEVANT_BASENAMES.has(baseName) || baseName.endsWith('.entitlements') || baseName.endsWith('.plist') || baseName.endsWith('.xcprivacy');
    if (!isConfigOrManifest && inspectedSourceCount >= MAX_SOURCE_INSPECTIONS) {
      skippedFileCount += 1;
      continue;
    }

    if (declaredUncompressed > ZIP_LIMITS.MAX_SINGLE_FILE_BYTES) {
      warnings.push(`Skipped oversized file (${Math.round(declaredUncompressed / 1024)} KB): ${cleanPath}`);
      skippedFileCount += 1;
      continue;
    }

    const bytes = await entry.async('uint8array');
    totalUncompressed += bytes.byteLength;
    if (totalUncompressed > ZIP_LIMITS.MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Archive rejected because extracted content exceeds the 50 MB safety limit.');
    }
    if (bytes.byteLength > ZIP_LIMITS.MAX_SINGLE_FILE_BYTES) {
      warnings.push(`Skipped oversized file after inspection: ${cleanPath}`);
      skippedFileCount += 1;
      continue;
    }

    const content = Buffer.from(bytes).toString('utf8');
    // Skip binary files masquerading with text extensions
    if (content.includes('\0')) {
      skippedFileCount += 1;
      continue;
    }

    files.push({ path: cleanPath, content });
    if (!isConfigOrManifest) {
      inspectedSourceCount += 1;
    }
  }

  return {
    files,
    inventory: inventory.slice(0, 400),
    fileCount: fileEntries.length,
    inspectedFileCount: files.length,
    skippedFileCount,
    warnings,
  };
}
