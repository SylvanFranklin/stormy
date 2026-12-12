import { readdir, readFile, writeFile } from 'node:fs/promises';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = new URL('../dist/assets/', import.meta.url);
const compressBrotli = promisify(brotliCompress), compressGzip = promisify(gzip);
for (const name of await readdir(directory)) {
  if (!/\.(?:js|css)$/.test(name)) continue;
  const path = join(fileURLToPath(directory), name), source = await readFile(path);
  const [br, gz] = await Promise.all([
    compressBrotli(source, {params:{[constants.BROTLI_PARAM_QUALITY]: 11}}),
    compressGzip(source, {level:9}),
  ]);
  await Promise.all([writeFile(path + '.br', br), writeFile(path + '.gz', gz)]);
}
