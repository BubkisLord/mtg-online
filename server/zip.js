// A small zip writer and reader (deflate, no zip64), so backups open on any computer without a dependency.
//   makeZip([{ name, data: Buffer, mtime? }]) -> Buffer      readZip(Buffer) -> [{ name, data }]; throws on damage
import zlib from 'node:zlib';

const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const dosTime = (d) => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });

export function makeZip(files) {
  if (files.length > 65534) throw new Error('too many files for one zip');
  const parts = [], central = [];
  let at = 0;
  for (const { name, data, mtime = new Date() } of files) {
    const nm = Buffer.from(name), body = zlib.deflateRawSync(data), { time, date } = dosTime(mtime);
    const h = Buffer.alloc(26); // the fields both headers share, from "version needed" on
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(nm.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, nm, body);
    const tail = Buffer.alloc(14); // comment, disk, attributes, then where the file starts
    tail.writeUInt32LE(at, 10);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, nm);
    at += 30 + nm.length + body.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  if (at + dir.length > 0xfffffffe) throw new Error('too big for one zip');
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

export function readZip(buf) {
  const end = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('not a zip file, or cut short');
  const out = [];
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('the zip file is damaged');
    const crc = buf.readUInt32LE(p + 16), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), start = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    const from = start + 30 + buf.readUInt16LE(start + 26) + buf.readUInt16LE(start + 28);
    const raw = buf.subarray(from, from + size);
    const data = buf.readUInt16LE(p + 10) === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw);
    if (crc32(data) !== crc) throw new Error(`${name} is damaged in the zip file`);
    out.push({ name, data });
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}
