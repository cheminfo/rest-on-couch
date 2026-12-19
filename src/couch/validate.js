'use strict';

const assert = require('assert');

const constants = require('../constants.mjs');
const debug = require('../util/debug').createDebug('main:validate');
const { ensureStringArray } = require('../util/ensureStringArray');

const getGroup = require('./nano').getGroup;

function validateRightsWithToken(token, rights, type) {
  rights = prepareRights(rights, type);
  for (var i = 0; i < rights.length; i++) {
    if (!token.rights.includes(rights[i])) {
      debug.trace('entry token does not have sufficient rights');
      return false;
    }
  }
  return true;
}

async function validateRights(ctx, ownerArrays, user, rights, type = 'entry') {
  debug.trace('validateRights');
  if (!Array.isArray(ownerArrays[0])) {
    ownerArrays = [ownerArrays];
  }

  if (ctx.isSuperAdmin(user)) {
    return ownerArrays.map(() => true);
  }

  const db = ctx._db;

  let areOwners = ownerArrays.map((owner) => isOwner(owner, user));

  if (areOwners.every((value) => value === true)) {
    return areOwners;
  }

  rights = prepareRights(rights, type);

  const checks = [];
  for (let i = 0; i < rights.length; i++) {
    checks.push(doGlobalRightCheck(rights[i]));
  }

  async function doGlobalRightCheck(right) {
    const hasGlobal = await checkGlobalRight(ctx, user, right);
    if (hasGlobal) return ownerArrays.map(() => true);

    const [defaultGroups, groups] = await Promise.all([
      getDefaultGroups(db, user),
      db.queryView(
        'groupByUserAndRight',
        { key: [user, right] },
        { onlyValue: true },
      ),
    ]);
    return ownerArrays.map((owners, idx) => {
      if (areOwners[idx]) return true;
      for (let j = 0; j < owners.length; j++) {
        if (groups.includes(owners[j])) return true;
        for (let k = 0; k < defaultGroups.length; k++) {
          if (
            owners.includes(defaultGroups[k].name) &&
            defaultGroups[k].rights.includes(right)
          ) {
            return true;
          }
        }
      }
      return false;
    });
  }

  // Promise resolves with for each right an array of true/false that indicates if the user
  // has this right for the given owner array
  // For example
  //           read                        write
  //    own1[] own2[]  own3[]     own1[]   own2[]  own3[]
  // [ [true,  true,   false],   [false,   true,   false] ]

  const result = await Promise.all(checks);
  if (result.length === 0) {
    return areOwners;
  }
  return result[0].map((value, idx) => {
    for (let i = 0; i < result.length; i++) {
      if (result[i][idx] === true) {
        return true;
      }
    }
    return false;
  });
}

async function validateTokenOrRights(
  ctx,
  uuid,
  owners,
  rights,
  user,
  token,
  type = 'entry',
) {
  rights = ensureStringArray(rights);
  if (token && token.$kind === 'user') {
    debug.trace('user token right validation');
    if (!areRightsInToken(rights, token, type)) {
      debug.trace('user token that does not have sufficient rights');
      return false;
    }
    user = token.$owner;
  }

  if (token && token.$kind === type && token.uuid === uuid) {
    debug.trace('entry token right validation');
    return validateRightsWithToken(token, rights, type);
  }
  const ok = await validateRights(ctx, owners, user, rights, type);
  return ok[0];
}

function isOwner(owners, user) {
  for (var i = 0; i < owners.length; i++) {
    if (owners[i] === user) {
      return true;
    }
  }
  return false;
}

async function checkGlobalRight(ctx, user, right) {
  debug.trace('checkGlobalRight (%s, %s)', user, right);
  if (ctx.isSuperAdmin(user)) {
    return true;
  } else if (
    ctx.isAdmin(user) &&
    constants.globalAdminRightTypes.includes(right)
  ) {
    return true;
  }

  const result = await ctx._db.queryView(
    'globalRight',
    { key: right },
    { onlyValue: true },
  );
  for (let i = 0; i < result.length; i++) {
    if (
      result[i] === 'anonymous' ||
      result[i] === user ||
      (result[i] === 'anyuser' && user !== 'anonymous')
    ) {
      debug.trace('user %s has global right', user);
      return true;
    }
  }
  debug.trace('user %s does not have global right', user);
  return false;
}

async function checkRightAnyGroup(ctx, user, right) {
  debug.trace('checkRightAnyGroup (%s, %s)', user, right);
  const db = ctx._db;
  const hasGlobal = await checkGlobalRight(ctx, user, right);
  if (hasGlobal) return true;

  const defaultGroups = await getDefaultGroups(db, user);
  for (let i = 0; i < defaultGroups.length; i++) {
    if (defaultGroups[i].rights.includes(right)) {
      return true;
    }
  }

  const result = await db.queryView('groupByUserAndRight', {
    key: [user, right],
  });
  return result.length > 0;
}

async function getDefaultGroupsByRight(db, user, right, onlyValue) {
  const defaultGroups = await getDefaultGroups(db, user, false);
  const matchingGroups = defaultGroups.filter((group) =>
    group.rights.includes(right),
  );
  if (onlyValue) {
    return matchingGroups.map((group) => group.name);
  }
  return matchingGroups;
}

async function getDefaultGroups(db, user, listOnly) {
  debug.trace('getDefaultGroups');
  const defaultGroups = await db.getDocument(constants.DEFAULT_GROUPS_DOC_ID);
  const toGet = new Set();
  for (let i = 0; i < defaultGroups.anonymous.length; i++) {
    toGet.add(defaultGroups.anonymous[i]);
  }
  if (user !== 'anonymous') {
    for (let i = 0; i < defaultGroups.anyuser.length; i++) {
      toGet.add(defaultGroups.anyuser[i]);
    }
  }

  if (listOnly) {
    return Array.from(toGet);
  } else {
    const groups = await Promise.all(
      Array.from(toGet).map((group) => getGroup(db, group)),
    );
    return groups.filter((group) => group !== null);
  }
}

function userFromTokenAndRights(user, token, rights, type) {
  assert(Array.isArray(rights));
  if (
    token &&
    token.$kind === 'user' &&
    areRightsInToken(rights, token, type)
  ) {
    return token.$owner;
  } else {
    return user;
  }
}

function areRightsInToken(rights, token, type) {
  rights = prepareRights(rights, type);

  if (rights.length > token.rights.length) {
    return false;
  }

  const tokenRights = new Set(token.rights);
  for (const right of rights) {
    if (!tokenRights.has(right)) {
      return false;
    }
  }
  return true;
}

/**
 * Transform rights into their final form based on the base right and the underlying type of managed document.
 * The managed document type can only be one of 'entry' or 'group'.
 * The final form of the right to check is specific to a type of managed document, so that it applies to only one or the other.
 * The exception is the "owner" right, which is not declined into 2 forms.
 *
 * Example:
 *   The "create" right exists in 2 forms: "create" for entries and "createGroup" for groups.
 * @param {Array<'owner' | 'read' | 'write' | 'create' | 'delete' | 'addAttachment'>} rights - An array of raw rights.
 * @param {'entry' | 'group'} type - The type of managed document it applies to.
 * @returns {[*]} An array of transformed rights in their final form.
 */
function prepareRights(rights, type) {
  rights = ensureStringArray(rights);
  if (type !== 'entry') {
    const suffix = type.charAt(0).toUpperCase() + type.substring(1);
    rights = rights.map((right) =>
      right === 'owner' ? right : right + suffix,
    );
  }
  return rights;
}

module.exports = {
  validateRights,
  validateTokenOrRights,
  isOwner,
  checkGlobalRight,
  checkRightAnyGroup,
  getDefaultGroups,
  getDefaultGroupsByRight,
  userFromTokenAndRights,
};
