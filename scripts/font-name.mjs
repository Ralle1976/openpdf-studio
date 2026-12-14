/**
 * Gives a cut of a face the name of the workbench.
 *
 * The licence of a face may keep a name to its maker — the Reserved Font Name
 * of the SIL Open Font Licence. A cut is a modified version and may not carry
 * that name: the primary names of the cut have to be new ones. The cut keeps
 * every table as the cutter left it and only speaks the new name in its name
 * table; the notices that have to stay — the copyright, the trademark, the
 * licence itself — stay as they are.
 *
 * The names live in the name table, record by record. A record names the
 * platform it speaks to and the name it carries (1 the family, 4 the full
 * name, 6 the PostScript name, 16 and 21 the family again for the readers
 * that group faces by it). This script rewrites the text of the records that
 * name the face and leaves the order of the records alone, and then it lays
 * the file out again: a changed table moves the tables behind it, so every
 * offset, every table checksum and the checksum adjustment of the file are
 * worked out anew.
 */

/**
 * Renames a face.
 *
 * @param {Buffer} ttf The cut, as bytes.
 * @param {{ family: string, full: string, postscript: string, unique: string }} names
 *   The names the cut speaks from now on.
 * @param {string} reserved The name the licence keeps to the maker.
 * @returns {Buffer} The renamed cut.
 * @throws {Error} When a primary name still carries the reserved name, or
 *   when the name table is of a format this script does not read.
 */
export function renameFace(ttf, names, reserved) {
  const count = ttf.readUInt16BE(4);
  const tables = [];
  for (let index = 0; index < count; index += 1) {
    const at = 12 + index * 16;
    const offset = ttf.readUInt32BE(at + 8);
    tables.push({
      tag: ttf.toString('latin1', at, at + 4),
      data: Buffer.from(ttf.subarray(offset, offset + ttf.readUInt32BE(at + 12))),
    });
  }

  const name = tables.find((table) => table.tag === 'name');
  if (!name) throw new Error('The face carries no name table.');
  name.data = renameRecords(name.data, names, reserved);

  // Every table on a boundary of four bytes. The head table is summed up with
  // an adjustment of zero: its adjustment is worked out from the sums.
  const blocks = tables.map((table) => pad(table.data));
  const head = tables.findIndex((table) => table.tag === 'head');
  if (head < 0) throw new Error('The face carries no head table.');
  blocks[head].writeUInt32BE(0, 8);

  // The header and the directory come along as they are — the tables start
  // right behind them.
  const directory = 12 + count * 16;
  const file = Buffer.concat([Buffer.from(ttf.subarray(0, directory)), ...blocks]);
  let offset = directory;
  tables.forEach((table, index) => {
    const at = 12 + index * 16;
    file.writeUInt32BE(sumOf(blocks[index]), at + 4);
    file.writeUInt32BE(offset, at + 8);
    file.writeUInt32BE(table.data.length, at + 12);
    offset += blocks[index].length;
  });

  // The checksum of the whole file is one fixed number once the adjustment
  // is written into it: the adjustment is what the file is missing.
  const adjustment = (0xb1b0afba - sumOf(file)) >>> 0;
  file.writeUInt32BE(adjustment, file.readUInt32BE(12 + head * 16 + 8) + 8);
  if (sumOf(file) !== 0xb1b0afba) {
    throw new Error('The checksum of the renamed face is not the number the format asks for.');
  }
  return file;
}

/** The records a reader is shown as the name of a face. */
const PRIMARY = new Set([1, 2, 3, 4, 6, 16, 17, 18, 21, 22]);

/** The text a record that names the face speaks from now on, or null when it keeps its own. */
function textOf(names, id) {
  switch (id) {
    case 1:
    case 16:
    case 21:
      return names.family;
    case 3:
      return names.unique;
    case 4:
    case 18:
      return names.full;
    case 6:
      return names.postscript;
    default:
      return null;
  }
}

/**
 * The name table with the records that name the face rewritten.
 *
 * The records that carry the notices of the maker — the copyright, the
 * trademark, the licence, the designers — keep their bytes untouched.
 */
function renameRecords(table, names, reserved) {
  if (table.readUInt16BE(0) !== 0) {
    throw new Error('The name table of the face is of a format this script does not read.');
  }
  const count = table.readUInt16BE(2);
  const strings = table.readUInt16BE(4);

  const records = [];
  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 12;
    const platform = table.readUInt16BE(at);
    const id = table.readUInt16BE(at + 6);
    const start = strings + table.readUInt16BE(at + 10);
    const kept = Buffer.from(table.subarray(start, start + table.readUInt16BE(at + 8)));

    const text = textOf(names, id);
    const raw = text === null ? kept : encode(text, platform);
    if (PRIMARY.has(id) && decode(raw, platform).toLowerCase().includes(reserved.toLowerCase())) {
      throw new Error(`The name record #${id} of the face still carries the reserved name "${reserved}".`);
    }
    records.push({ key: table.subarray(at, at + 8), raw });
  }

  const head = Buffer.alloc(6 + records.length * 12);
  head.writeUInt16BE(0, 0);
  head.writeUInt16BE(records.length, 2);
  head.writeUInt16BE(head.length, 4);
  const storage = [];
  let cursor = 0;
  records.forEach((record, index) => {
    const at = 6 + index * 12;
    record.key.copy(head, at);
    head.writeUInt16BE(record.raw.length, at + 8);
    head.writeUInt16BE(cursor, at + 10);
    storage.push(record.raw);
    cursor += record.raw.length;
  });
  return Buffer.concat([head, ...storage]);
}

/** A record read the way its platform writes it. */
function decode(raw, platform) {
  return platform === 0 || platform === 3
    ? Buffer.from(raw).swap16().toString('utf16le')
    : raw.toString('latin1');
}

/** A record written the way its platform reads it. */
function encode(text, platform) {
  if (platform !== 0 && platform !== 3) return Buffer.from(text, 'latin1');
  const raw = Buffer.alloc(text.length * 2);
  for (let index = 0; index < text.length; index += 1) {
    raw.writeUInt16BE(text.charCodeAt(index), index * 2);
  }
  return raw;
}

/** A table on a boundary of four bytes, the way the format lays its tables out. */
function pad(data) {
  const block = Buffer.alloc(data.length + ((4 - (data.length % 4)) % 4));
  data.copy(block);
  return block;
}

/** The bytes of a table read as numbers of four bytes and added up. */
function sumOf(data) {
  let sum = 0;
  for (let at = 0; at < data.length; at += 4) {
    sum = (sum + data.readUInt32BE(at)) >>> 0;
  }
  return sum;
}
