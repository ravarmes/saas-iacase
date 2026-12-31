import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRoomCode, newRoomCode, roomCodeOf } from './roomCode.ts';

test('a new code is a valid one, and two are not the same', () => {
  const codes = Array.from({ length: 200 }, newRoomCode);
  assert.ok(codes.every(isRoomCode));
  assert.ok(codes.every(code => !/[01IO]/.test(code.slice(6))));
  assert.equal(new Set(codes).size, codes.length);
});

test('the code is found however the person typed it', () => {
  for (const typed of ['GRUPO-7KQ2MXP4RT', ' grupo-7kq2mxp4rt ', 'grupo 7kq2mxp4rt', '7KQ2MXP4RT', 'GRUPO–7KQ2MXP4RT']) assert.equal(roomCodeOf(typed), 'GRUPO-7KQ2MXP4RT', typed);
  assert.equal(roomCodeOf('GRUPO7KQ2M'), 'GRUPO-GRUPO7KQ2M', 'ten signs are the code itself');
});

test('a code with another size is not a room', () => {
  for (const typed of ['', 'GRUPO-94A2', 'GRUPO-7KQ2MX', 'GRUPO-7KQ2MXP4RTX', 'GRUPO-7KQ2MXP4R0']) assert.equal(isRoomCode(roomCodeOf(typed)), false, typed);
});
