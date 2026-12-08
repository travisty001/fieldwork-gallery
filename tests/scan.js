import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const catalog = JSON.parse(readFileSync(new URL('../public/specimens.json', import.meta.url)));
const {file} = catalog.specimens.find(s => s.id === 'TD-001');
const response = await fetch(file, {signal: AbortSignal.timeout(90000)});
assert.ok(response.ok, 'TD-001 download failed (' + response.status + ')');
export const scan = Buffer.from(await response.arrayBuffer());
assert.equal(createHash('sha256').update(scan).digest('hex'), 'afa3a2beda69dd142f3c284abd9f04baf99cba20160b4d1d4e49ddb99980aba5');
