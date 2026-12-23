export const presentationPrefix = '/api/ui/presentations/';

export const presentationId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export const presentationName = /^(?!\.)[\p{L}\p{N}_. -]{1,180}$/u;

const formats = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['avif', 'image/avif'],
  ['mp3', 'audio/mpeg'],
  ['wav', 'audio/wav'],
  ['ogg', 'audio/ogg'],
  ['m4a', 'audio/mp4'],
  ['mp4', 'video/mp4'],
  ['webm', 'video/webm'],
  ['html', 'text/html'],
  ['htm', 'text/html'],
]);

export function presentationType(name: string) {
  const dot = name.lastIndexOf('.');
  if (dot < 1) return '';

  return formats.get(name.slice(dot + 1).toLowerCase()) ?? '';
}
