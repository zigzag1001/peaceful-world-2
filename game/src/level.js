// Which level is loaded. The summer wheat field is the default; adding
// ?level=winter opens the winter forest. Every module that needs to change
// behaviour between the two reads IS_WINTER from here.
const params = new URLSearchParams(window.location.search);

export const LEVEL = params.get('level') === 'winter' ? 'winter' : 'summer';
export const IS_WINTER = LEVEL === 'winter';

// Build an absolute URL for the other season, keeping any other params.
export function levelHref(level) {
  const url = new URL(window.location.href);
  if (level === 'winter') url.searchParams.set('level', 'winter');
  else url.searchParams.delete('level');
  return url.href;
}
