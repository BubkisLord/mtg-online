// One small JSON file kept in memory: read once, written whole (a temporary file, then renamed over the old one).
import fs from 'node:fs';
import path from 'node:path';

// blank(): what it holds before the first save. -> { data, fresh, save() }; fresh: there was no file.
export function jsonFile(file, blank) {
  let data = blank(), fresh = false;
  try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`${file} could not be read: ${e.message}`);
    fresh = true;
  }
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  return { data, fresh, save };
}
