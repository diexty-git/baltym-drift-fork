export const CLIP_LIMIT = 8;
const PREFS = 'baltym-camera-v1';

export function preferences() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(PREFS));
  } catch {}
  return {
    auto: saved?.auto === true,
    telemetry: saved?.telemetry === true,
    level: [0, 1, 2].includes(saved?.level) ? saved.level : 1,
  };
}
export function savePreferences(current) {
  try {
    localStorage.setItem(PREFS, JSON.stringify(current));
  } catch {}
}

// Store the light index separately so opening the list doesn't read eight movies into RAM.
function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('baltym-runs-v1', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('info', { keyPath: 'id' });
      db.createObjectStore('movies');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('Обновление хранилища занято'));
    request.onsuccess = () => resolve(request.result);
  });
}
async function transaction(write, action) {
  const db = await connect();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['info', 'movies'], write ? 'readwrite' : 'readonly');
      tx.onabort = tx.onerror = () => reject(tx.error);
      const result = action(tx.objectStore('info'), tx.objectStore('movies'), tx);
      tx.oncomplete = () => resolve(result?.result);
    });
  } finally {
    db.close();
  }
}
export class ClipStore {
  constructor() {
    this.temporary = new Map();
    this.items = [];
    this.ready = this.list();
  }
  async saveReplay(data) {
    return transaction(true, (_, movies) => (data ? movies.put(data, 'replay') : movies.delete('replay')));
  }
  async loadReplay() {
    return transaction(false, (_, movies) => movies.get('replay'));
  }
  async list() {
    let list = [];
    try {
      list = await transaction(false, (info) => info.getAll());
    } catch {}
    for (const { info } of this.temporary.values()) list.push(info);
    this.items = list.sort((a, b) => b.id - a.id);
    return this.items;
  }
  async save(info, blob) {
    try {
      await transaction(true, (index, movies, tx) => {
        const n = index.count();
        n.onsuccess = () => {
          if (n.result >= CLIP_LIMIT) {
            tx.abort();
            return;
          }
          index.add(info);
          movies.add(blob, info.id);
        };
      });
    } catch {
      // Private browsing, full device, etc. Let the driver save the file before leaving.
      info.temporary = true;
      this.temporary.set(info.id, { info, blob });
    }
    await this.list();
  }
  async get(id) {
    const temp = this.temporary.get(id);
    return temp ? temp.blob : transaction(false, (_, movies) => movies.get(id));
  }
  async remove(id) {
    if (!this.temporary.delete(id)) {
      await transaction(true, (index, movies) => {
        index.delete(id);
        movies.delete(id);
      });
    }
    await this.list();
  }
}
