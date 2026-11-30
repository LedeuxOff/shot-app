import { randomInt } from 'node:crypto';

// без похожих символов: 0/O, 1/l/I
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Временный пароль вида kR7-mq2-Lx9: легко продиктовать, при первом входе его меняют */
export const tempPassword = () =>
  Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')).join('-');
