import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function safeFilePath(name: string): string {
  const allowed = new Set(['journal.json', 'alerts.json', 'settings.json']);
  if (!allowed.has(name)) {
    throw new Error('Disallowed storage file name');
  }
  const resolved = path.resolve(DATA_DIR, name);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolved;
}

export function readStore<T>(name: 'journal.json' | 'alerts.json' | 'settings.json', fallback: T): T {
  try {
    ensureDir();
    const file = safeFilePath(name);
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStore<T>(name: 'journal.json' | 'alerts.json' | 'settings.json', data: T): void {
  ensureDir();
  const file = safeFilePath(name);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, file);
}
