import { z } from 'zod';

// super administrators have all these rights
import { globalRightType } from './config/schema.mjs';

const globalTypesSchema = z.array(globalRightType);

// This list does not include the 'admin' right
export const globalRightTypes = globalTypesSchema.parse([
  'delete',
  'read',
  'write',
  'create',
  'readGroup',
  'writeGroup',
  'createGroup',
  'readImport',
  'owner',
  'addAttachment',
]);

// administrators only have these rights
export const globalAdminRightTypes = globalTypesSchema.parse([
  'admin',
  'create',
  'createGroup',
]);

export const allowedFirstLevelKeys = ['$deleted'];

export const IMPORT_UPDATE_FULL = 'IMPORT_UPDATE_FULL';
export const IMPORT_UPDATE_WITHOUT_ATTACHMENT =
  'IMPORT_UPDATE_WITHOUT_ATTACHMENT';
export const IMPORT_UPDATE_$CONTENT_ONLY = 'IMPORT_UPDATE_$CONTENT_ONLY';

export const CUSTOM_DESIGN_DOC_NAME = 'customApp';
export const DESIGN_DOC_NAME = 'app';
export const DESIGN_DOC_ID = '_design/app';
export const RIGHTS_DOC_ID = 'rights';
export const DEFAULT_GROUPS_DOC_ID = 'defaultGroups';

export const kEntryUnicity = Symbol('entryUnicity');
export const kImportType = Symbol('importType');
