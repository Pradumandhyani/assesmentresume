const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

// Next.js prefixes its own links, but fetch and public asset URLs need the prefix too.
export function appPath(path: string): string {
  return path.startsWith('/') && !path.startsWith('//') ? `${basePath}${path}` : path;
}
