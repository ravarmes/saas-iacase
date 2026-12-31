/** The code of a live room. Without a login it is the only key to the group's work, so it has to be hard to guess. */
const PREFIX = 'GRUPO-';
const LENGTH = 10;
/** 32 signs, without the ones that are read as another: 0 and O, 1 and I. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const newRoomCode = (): string =>
  PREFIX + Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), byte => ALPHABET[byte % ALPHABET.length]).join('');

/** What the person typed, as the room is stored: ` 7kq2mxp4rt ` and `grupo 7kq2mxp4rt` are the same room. */
export const roomCodeOf = (typed: string): string => {
  const signs = typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return PREFIX + (signs.length > LENGTH && signs.startsWith('GRUPO') ? signs.slice(5) : signs);
};

export const isRoomCode = (code: string): boolean => /^GRUPO-[A-Z2-9]{10}$/.test(code);
