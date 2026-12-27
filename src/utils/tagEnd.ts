/**
 * How many bytes from the start of an audio file its tags (and the picture in
 * them) take, as far as `head` tells: more than `head.length` when they go on
 * past it. 0 for formats that do not say it up front.
 */
export function tagEnd(head: Uint8Array): number {
  let at = 0;
  // ID3v2 (MP3, and some FLAC files carry one in front)
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33 && head.length >= 10) {
    at = 10 + ((head[6] & 127) << 21 | (head[7] & 127) << 14 | (head[8] & 127) << 7 | (head[9] & 127));
    if (at + 4 > head.length) return at + 4;
  }
  // FLAC: a chain of blocks, each one with its size
  if (head[at] !== 0x66 || head[at + 1] !== 0x4c || head[at + 2] !== 0x61 || head[at + 3] !== 0x43) return at;
  at += 4;
  while (at + 4 <= head.length) {
    const isLast = (head[at] & 128) !== 0;
    at += 4 + (head[at + 1] << 16 | head[at + 2] << 8 | head[at + 3]);
    if (isLast) return at;
  }
  return at + 4;
}
