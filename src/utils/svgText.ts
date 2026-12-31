/** Text that goes into the SVG (and HTML) built as a string. */

export const escapeXML = (str: string | undefined | null): string => {
  if (!str) return '';
  return String(str)
    // Control characters (pasted text) are invalid in XML and would make the SVG fail to load.
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};
