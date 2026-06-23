/**
 * vaultStorage.js — IndexedDB-backed persistence for mastering profiles.
 *
 * Stores a complete mastering snapshot (EQ + mastering + DNA) per song in
 * IndexedDB. This is the durable sibling of sonicMemory.js, which uses
 * localStorage for fast access but has a 5MB cap. IndexedDB has no practical
 * size limit, so we keep the full DNA history and time-series if needed.
 *
 * Privacy: All data lives in the user's browser. Nothing is transmitted.
 *
 * Schema:
 *   - Database: GqualizeDB
 *   - Object store: "masteringProfiles" (key: song fingerprint, value: MasteringProfile)
 *   - Object store: "userSettings" (key: settings key, value: any)
 */

const DB_NAME = 'GqualizeDB';
const DB_VERSION = 1;
const PROFILES_STORE = 'masteringProfiles';
const SETTINGS_STORE = 'userSettings';

let _dbPromise = null;

/**
 * Opens (or creates) the IndexedDB database. Caches the connection so we
 * don't reopen on every call.
 */
const openDB = () => {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB not supported in this browser'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(PROFILES_STORE)) {
        db.createObjectStore(PROFILES_STORE, { keyPath: 'fingerprint' });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE);
      }
    };
    request.onsuccess = (e) => resolve(e.target.result);
    request.onerror = (e) => reject(e.target.error);
  });
  return _dbPromise;
};

/**
 * @typedef {Object} MasteringProfile
 * @property {string} fingerprint  - Unique key (e.g. "filename_duration")
 * @property {number[]} eqGains   - 10-band dB offsets
 * @property {Object}   mastering  - { width, warmth, air, subDrive, space, punch }
 * @property {Object}   dna        - { sub, mud, presence, air }
 * @property {string}   genre      - detected genre
 * @property {number}   quality    - 0-100 score
 * @property {string}   deviceType - the device the profile was built for
 * @property {number}   updatedAt  - epoch ms
 */

/**
 * Persists a mastering profile. Overwrites any prior entry for the same
 * fingerprint.
 *
 * @param {MasteringProfile} profile
 * @returns {Promise<void>}
 */
export const saveMasteringProfile = async (profile) => {
  if (!profile?.fingerprint) throw new Error('saveMasteringProfile: profile.fingerprint is required');
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROFILES_STORE, 'readwrite');
    tx.objectStore(PROFILES_STORE).put({ ...profile, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

/**
 * Retrieves a previously saved profile, or null if not found.
 * @param {string} fingerprint
 * @returns {Promise<MasteringProfile | null>}
 */
export const getMasteringProfile = async (fingerprint) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROFILES_STORE, 'readonly');
    const request = tx.objectStore(PROFILES_STORE).get(fingerprint);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Lists every stored profile, newest first. Used by an Archive-like view.
 * @returns {Promise<MasteringProfile[]>}
 */
export const listMasteringProfiles = async () => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROFILES_STORE, 'readonly');
    const request = tx.objectStore(PROFILES_STORE).getAll();
    request.onsuccess = () => {
      const all = request.result || [];
      all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(all);
    };
    request.onerror = () => reject(request.error);
  });
};

/**
 * Deletes a single profile.
 * @param {string} fingerprint
 */
export const deleteMasteringProfile = async (fingerprint) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROFILES_STORE, 'readwrite');
    tx.objectStore(PROFILES_STORE).delete(fingerprint);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

/**
 * Generic key-value bag for user settings (toggle states, UI preferences).
 * @param {string} key
 * @param {*} value
 */
export const saveSetting = async (key, value) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    tx.objectStore(SETTINGS_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

export const getSetting = async (key) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readonly');
    const request = tx.objectStore(SETTINGS_STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
};
