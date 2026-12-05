function key() {
  return 'anagram.quiet.' + localStorage.getItem('npub');
}
export function isQuiet() {
  return typeof localStorage !== 'undefined' && localStorage.getItem(key()) === '1';
}
export function setQuiet(value: boolean) {
  if (isQuiet() === value) return false;
  if (value) localStorage.setItem(key(), '1');
  else localStorage.removeItem(key());
  return true;
}
