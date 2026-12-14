/**
 * The encrypted PDF fixture (F6).
 *
 * pdf-lib reads the encryption flag but cannot write encrypted files, so the
 * fixture is assembled byte by byte: the owner and user entries follow the
 * standard security handler, the content stream is encrypted with the object
 * key and the cross reference table is written with correct offsets. A reader
 * asks for the password, exactly like for a file from the wild.
 */
import { createHash } from 'node:crypto';

/** The 32 byte padding string of the standard security handler. */
const PASSWORD_PAD = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function md5(bytes: Uint8Array): Uint8Array {
  return createHash('md5').update(bytes).digest();
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function littleEndian32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  out[0] = value & 0xff;
  out[1] = (value >> 8) & 0xff;
  out[2] = (value >> 16) & 0xff;
  out[3] = (value >> 24) & 0xff;
  return out;
}

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const state = new Uint8Array(256);
  for (let index = 0; index < 256; index += 1) {
    state[index] = index;
  }
  let j = 0;
  for (let index = 0; index < 256; index += 1) {
    j = (j + state[index]! + key[index % key.length]!) & 0xff;
    const swap = state[index]!;
    state[index] = state[j]!;
    state[j] = swap;
  }
  const out = new Uint8Array(data.length);
  let x = 0;
  let y = 0;
  for (let index = 0; index < data.length; index += 1) {
    x = (x + 1) & 0xff;
    y = (y + state[x]!) & 0xff;
    const swap = state[x]!;
    state[x] = state[y]!;
    state[y] = swap;
    out[index] = data[index]! ^ state[((state[x]! + state[y]!) & 0xff)]!;
  }
  return out;
}

function padPassword(password: string): Uint8Array {
  const raw = new TextEncoder().encode(password);
  const out = new Uint8Array(32);
  out.set(raw.subarray(0, Math.min(raw.length, 32)));
  out.set(PASSWORD_PAD.subarray(0, 32 - Math.min(raw.length, 32)), Math.min(raw.length, 32));
  return out;
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * A genuinely encrypted one page PDF (standard security handler, 40 bit RC4).
 */
export function encryptedPdf(userPassword: string, ownerPassword: string): Uint8Array {
  const fileId = new Uint8Array(16);
  for (let index = 0; index < fileId.length; index += 1) {
    fileId[index] = (index * 7 + 11) & 0xff;
  }
  const permissions = -3904;

  const paddedUser = padPassword(userPassword);
  const paddedOwner = padPassword(ownerPassword);

  // Algorithm 2: the owner entry.
  const ownerDigest = md5(concatBytes(paddedOwner, paddedUser));
  const ownerEntry = rc4(ownerDigest.subarray(0, 5), paddedUser);

  // Algorithm 3: the file encryption key.
  const fileKey = md5(
    concatBytes(paddedUser, ownerEntry, littleEndian32(permissions), fileId),
  ).subarray(0, 5);

  // Algorithm 4: the user entry.
  const userEntry = concatBytes(rc4(fileKey, PASSWORD_PAD), new Uint8Array(16));

  // The content stream of object 4 is encrypted with the object key.
  const objectKey = md5(concatBytes(fileKey, new Uint8Array([4, 0, 0, 0, 0]))).subarray(0, 10);
  const content = rc4(
    objectKey,
    new TextEncoder().encode('BT\n/F1 24 Tf\n72 700 Td\n(PAGE ONE) Tj\nET\n'),
  );

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;

  const pushText = (text: string): void => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    length += bytes.length;
  };
  const pushBytes = (bytes: Uint8Array): void => {
    chunks.push(bytes);
    length += bytes.length;
  };
  const pushObject = (number: number, body: string): void => {
    offsets[number] = length;
    pushText(`${number} 0 obj\n${body}\nendobj\n`);
  };

  pushText('%PDF-1.4\n');
  pushObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pushObject(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  pushObject(
    3,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] ' +
      '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
  );
  offsets[4] = length;
  pushText(`4 0 obj\n<< /Length ${content.length} >>\nstream\n`);
  pushBytes(content);
  pushText('\nendstream\nendobj\n');
  pushObject(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pushObject(
    6,
    '<< /Filter /Standard /V 1 /R 2 /Length 40 ' +
      `/O <${toHex(ownerEntry)}> /U <${toHex(userEntry)}> /P ${permissions} >>`,
  );

  const xrefOffset = length;
  pushText('xref\n0 7\n');
  pushText('0000000000 65535 f \n');
  for (let index = 1; index <= 6; index += 1) {
    pushText(`${(offsets[index] ?? 0).toString().padStart(10, '0')} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size 7 /Root 1 0 R /Encrypt 6 0 R ` +
      `/ID [<${toHex(fileId)}> <${toHex(fileId)}>] >>\n`,
  );
  pushText(`startxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
