"use strict";

const { DataProvider, ProviderError } = require("./src/provider");
const { FileCache, cacheKey, stableStringify } = require("./src/cache");
const { ProviderService, ALLOWED_AUTHORIZATION, DEFAULT_TTL_MS } = require("./src/service");
const { SyntheticProvider, DISCLAIMER } = require("./src/synthetic_provider");
const { LocalArchive } = require("./src/archive");
const { Aggregator, keyFor, detectConflicts } = require("./src/aggregator");
const { SourceRouter, loadSourcePolicy } = require("./src/source_router");
const {
  RECORD_SCHEMA_VERSION, RECORD_SCHEMA_FIELDS, CAPABILITY_CATALOG,
  CAPABILITY_IDS, DEFAULT_PARAMS, getCapability,
} = require("./src/catalog");
const { checkArchive, checkProviders, runCheck, logSummary } = require("./src/integrity");
const {
  API_VERSION,
  DataAccessError,
  queryArchive,
  catalogPayload,
  fetchProviderData,
  statusPayload,
  readArchiveMeta,
  sourceBreakdown,
} = require("./src/data_access");
const {
  DEFAULT_CALL_LOG_PATH, resolveCallLogPath, appendCallLog, createCallLogger, readCallLog,
} = require("./src/call_log");

module.exports = {
  DataProvider,
  ProviderError,
  FileCache,
  cacheKey,
  stableStringify,
  ProviderService,
  ALLOWED_AUTHORIZATION,
  DEFAULT_TTL_MS,
  SyntheticProvider,
  DISCLAIMER,
  LocalArchive,
  Aggregator,
  keyFor,
  detectConflicts,
  SourceRouter,
  loadSourcePolicy,
  RECORD_SCHEMA_VERSION,
  RECORD_SCHEMA_FIELDS,
  CAPABILITY_CATALOG,
  CAPABILITY_IDS,
  DEFAULT_PARAMS,
  getCapability,
  checkArchive,
  checkProviders,
  runCheck,
  logSummary,
  API_VERSION,
  DataAccessError,
  queryArchive,
  catalogPayload,
  fetchProviderData,
  statusPayload,
  readArchiveMeta,
  sourceBreakdown,
  DEFAULT_CALL_LOG_PATH,
  resolveCallLogPath,
  appendCallLog,
  createCallLogger,
  readCallLog,
};
