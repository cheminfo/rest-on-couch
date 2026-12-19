import Couch from '../index.js';

import { createDebug } from './debug.js';
import { getConfiguredDbs } from './getConfiguredDbs.js';

const debug = createDebug('util:load');

export async function loadCouch() {
  debug.trace('preload databases that have a configuration file');
  const configuredDbs = await getConfiguredDbs();
  configuredDbs.forEach((db) => Couch.get(db));
}
