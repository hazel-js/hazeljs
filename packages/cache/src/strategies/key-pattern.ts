/**
 * Build a RegExp from a cache key pattern. `*` matches any characters and
 * everything else is matched literally.
 */
export function keyPatternToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/\*/g, '.*') + '$');
}
