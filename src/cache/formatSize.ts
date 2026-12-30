const MEGABYTE = 1024 * 1024;

/** "12.3 MB". Undefined for nothing at all. */
export function formatSize(bytes: number): string | undefined {
  if (bytes <= 0) {
    return undefined;
  }
  const megabytes = bytes / MEGABYTE;
  return megabytes < 0.1 ? "less than 0.1 MB" : megabytes.toFixed(1) + " MB";
}
