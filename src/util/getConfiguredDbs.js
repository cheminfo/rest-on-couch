import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { getGlobalConfig } from '../config/config.js';

import { createDebug } from './debug.js';

const debug = createDebug('util:getConfiguredDbs');

let configuredDbsPromise;

export function getConfiguredDbs() {
  if (configuredDbsPromise) return configuredDbsPromise;
  debug.trace('get list of databases that have a configuration file');
  const homeDir = getGlobalConfig().homeDir;

  configuredDbsPromise = readConfiguredDbs(homeDir);
  return configuredDbsPromise;
}

async function readConfiguredDbs(homeDir) {
  const result = [];
  const files = await fs.readdir(homeDir);
  for (const file of files) {
    const stat = await fs.stat(path.join(homeDir, file));
    if (stat.isDirectory()) {
      if (existsSync(path.join(homeDir, file, 'config.js'))) {
        debug.trace('found database config file: %s', file);
        result.push(file);
      }
    }
  }
  return result;
}
