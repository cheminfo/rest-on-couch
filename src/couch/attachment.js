/* eslint-disable camelcase */

'use strict';

const { deepmergeInto } = require('deepmerge-ts');

const { CouchError } = require('../util/CouchError');
const debug = require('../util/debug').createDebug('main:attachment');

const nanoMethods = require('./nano');

const methods = {
  async addAttachments(uuid, user, attachments, options) {
    let entry;
    if (typeof uuid === 'object') {
      entry = uuid;
      uuid = entry._id;
    }
    debug('addAttachments (%s, %s)', uuid, user);
    if (!Array.isArray(attachments)) {
      attachments = [attachments];
    }
    // This acts as a rights check.
    const dbEntry = await this.getEntryWithRights(
      uuid,
      user,
      ['write', 'addAttachment'],
      options,
    );
    if (!entry) {
      entry = dbEntry;
    }
    const response = await this._db.attachFiles(entry, attachments);
    return response.body;
  },

  async deleteAttachment(uuid, user, attachmentName, options) {
    debug('deleteAttachment (%s, %s)', uuid, user);
    const entry = await this.getEntryWithRights(
      uuid,
      user,
      ['delete', 'addAttachment'],
      options,
    );
    if (!entry._attachments[attachmentName]) {
      return false;
    }
    delete entry._attachments[attachmentName];
    return nanoMethods.saveEntry(this._db, entry, user);
  },

  async getAttachmentByName(uuid, name, user, asStream, options) {
    debug('getAttachmentByName (%s, %s, %s)', uuid, name, user);
    const entry = await this.getEntry(uuid, user, options);
    return getAttachmentFromEntry(entry, this, name, asStream);
  },

  /**
   * This function should be called with a validated `analyses` parameter, using `EntryImportResult.getAnalyses()`
   * - id: used to find the appropriate document. Method will throw if document is not found.
   * - user: user modifying the entry
   * - analyses[]:
   *   - jpath: The jpath to which the analysis should be added or updated. The jpath should point to an array or a non-existing property (will create the array).
   *   - reference: the identifier of the analysis within the array pointed by the jpath. Used to determine if a pre-existing analysis can be updated, or if a new analysis should be pushed to the array.
   *   - metadata: custom metadata properties to set on the analysis. If the analysis exists it will do a deep shallow merge with the existing metadata.
   *   - shouldSkipWhenReferenceExists: if true and an analysis with the same reference already exists in the jpath, the analysis is left untouched (neither its metadata nor its attachments are updated).
   *   - attachments[] - each analysis can reference multiple attachments.
   *     - field: field in the metadata which contains the reference to the couchdb attachment.
   *       If the field already references a different attachment, that attachment is removed from the entry.
   *       If the field does not reference an attachment yet, the filename must not already exist in the entry.
   *     - filename: name of the attachment
   *     - content_type: Content-Type of the attachment
   *     - contents: contents of the attachment (Buffer or TypedArray)
   * - newContent: object to deep-merge with existing entry.
   */
  async _addFileToJpath(id, user, analyses, newContent) {
    debug('_addFileToJpath (%s, %s)', id, user);
    const dateNow = Date.now();

    const entry = await this.getEntryById(id, user);
    const current = entry.$content || {};

    if (newContent) {
      debug.trace('extend current content with new content');
      deepmergeInto(current, newContent);
    }

    debug.trace('prepare entry and attachments data');
    const documentAttachments = [];
    for (let analysis of analyses) {
      let currentAnalysis = current;
      const {
        jpath,
        reference,
        metadata = {},
        attachments,
        shouldSkipWhenReferenceExists = false,
      } = analysis;

      let analysisMetadata = metadata ? structuredClone(metadata) : {};
      analysisMetadata.$modificationDate = dateNow;

      for (var i = 0; i < jpath.length; i++) {
        let newCurrent = currentAnalysis[jpath[i]];
        if (!newCurrent) {
          if (i < jpath.length - 1) {
            currentAnalysis[jpath[i]] = {};
          } else {
            currentAnalysis[jpath[i]] = [];
          }
          newCurrent = currentAnalysis[jpath[i]];
        }
        currentAnalysis = newCurrent;
      }

      if (!Array.isArray(currentAnalysis)) {
        throw new CouchError('jpath must point to an array');
      }

      const found = currentAnalysis.find((el) => el.reference === reference);
      if (found && shouldSkipWhenReferenceExists) {
        continue;
      }

      // Filenames currently referenced by the fields we are about to set.
      const previousFilenames = new Map();
      if (found) {
        for (const { field } of attachments) {
          const previousFilename = found[field]?.filename;
          if (typeof previousFilename === 'string') {
            previousFilenames.set(field, previousFilename);
          }
        }
        Object.assign(found, analysisMetadata);
        analysisMetadata = found;
      } else {
        analysisMetadata.reference = reference;
        currentAnalysis.push(
          Object.assign(analysisMetadata, { $creationDate: Date.now() }),
        );
      }

      for (let attachment of attachments) {
        const { field, filename, contents, content_type } = attachment;
        const previousFilename = previousFilenames.get(field);
        if (previousFilename === undefined) {
          // New filename, so the attachment should not pre-exist
          if (entry._attachments?.[filename]) {
            throw new CouchError(
              `Cannot add attachment "${filename}" to field "${field}": an attachment with the same filename already exists on the entry`,
              'conflict',
            );
          }
        }

        analysisMetadata[field] = {
          filename,
        };

        if (
          previousFilename !== undefined &&
          previousFilename !== filename &&
          !isFilenameReferenced(currentAnalysis, previousFilename)
        ) {
          // The field now references a different attachment. Remove the old one to avoid an unreferenced attachment.
          delete entry._attachments?.[previousFilename];
        }

        const documentAttachment = {
          reference,
          field,
          name: filename,
          data:
            typeof contents === 'string'
              ? Buffer.from(contents, 'base64')
              : contents,
          content_type,
        };
        documentAttachments.push(documentAttachment);
      }
    }

    if (documentAttachments.length === 0) {
      return this.insertEntry(entry, user);
    } else {
      return this.addAttachments(entry, user, documentAttachments);
    }
  },
};

methods.addAttachment = methods.addAttachments;

/**
 * Check whether a filename is referenced anywhere in the array of analyses
 * @param {object[]} analyses
 * @param {string} filename
 * @returns {boolean}
 */
function isFilenameReferenced(analyses, filename) {
  for (const analysis of analyses) {
    // Should always be an object, but be defensive about it
    if (typeof analysis !== 'object') continue;
    for (const value of Object.values(analysis)) {
      if (value && typeof value === 'object' && value.filename === filename) {
        return true;
      }
    }
  }
  return false;
}

async function getAttachmentFromEntry(entry, ctx, name, asStream) {
  if (entry._attachments && entry._attachments[name]) {
    return ctx._db.getAttachment(entry._id, name, asStream, {
      rev: entry._rev,
    });
  } else {
    throw new CouchError(`attachment ${name} not found`, 'not found');
  }
}

module.exports = {
  methods,
};
