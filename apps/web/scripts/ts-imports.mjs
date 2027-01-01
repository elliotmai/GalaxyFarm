/**
 * For `next dev --turbopack` only. The packages write `./thing.js` for the file
 * `thing.ts`, which Node and webpack's `extensionAlias` understand and Turbopack
 * does not. This leaves the ending off, so Turbopack finds the file itself.
 */
export default (source) =>
  source.replace(/((?:from|import)\s*\(?\s*["']\.{1,2}\/[^"'\n]*)\.js(?=["'])/g, "$1");
