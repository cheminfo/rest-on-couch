import randomatic from 'randomatic';

import { CouchError } from './CouchError.js';
import { ensureStringArray } from './ensureStringArray.js';

const getRandomToken = () => randomatic('Aa0', 32);

export async function createEntryToken(db, user, uuid, rights) {
  rights = ensureStringArray(rights, 'rights');
  const token = {
    $type: 'token',
    $kind: 'entry',
    $id: getRandomToken(),
    $owner: user,
    $creationDate: Date.now(),
    uuid,
    rights,
  };
  await db.insertDocument(token);
  return token;
}

export async function createUserToken(db, user, rights) {
  rights = ensureStringArray(rights, 'rights');
  const token = {
    $type: 'token',
    $kind: 'user',
    $id: getRandomToken(),
    $owner: user,
    $creationDate: Date.now(),
    rights,
  };
  await db.insertDocument(token);
  return token;
}

export async function getToken(db, tokenId) {
  const result = await db.queryView(
    'tokenById',
    { key: tokenId, include_docs: true },
    { onlyDoc: true },
  );
  if (result.length === 0) {
    return null;
  } else if (result.length === 1) {
    return result[0];
  } else {
    throw new CouchError('multiple tokens with the same ID', 'fatal');
  }
}

export function getTokens(db, user) {
  return db.queryView(
    'tokenByOwner',
    { key: user, include_docs: true },
    { onlyDoc: true },
  );
}

export function destroyToken(db, tokenId, rev) {
  return db.destroyDocument(tokenId, rev);
}
