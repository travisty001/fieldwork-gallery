import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compatibleRecord,savedValue,schema} from '../src/data.js';

test('keep notes only across verified texture-only changes',()=>{
 const entry={sha256:'new',previousSha256:'old'};
 const r={schema,fingerprint:'old',markers:[],measurements:[],metadata:{notes:'saved'},mmPerUnit:null};
 const migrated=compatibleRecord(r,'new',entry);
 assert.equal(migrated.fingerprint,'new');
 assert.equal(migrated.metadata.notes,'saved');
 assert.equal(r.fingerprint,'old');
 assert.throws(()=>compatibleRecord(r,'other',entry));
 assert.throws(()=>compatibleRecord({...r,fingerprint:'other'},'new',entry));
 assert.throws(()=>compatibleRecord({...r,markers:[{}]},'new',entry));
 const db=new Map([['view:old','previous']]);
 const storage={getItem:k=>db.get(k)??null};
 assert.equal(savedValue(storage,'view:','new',entry),'previous');
 assert.equal(savedValue(storage,'view:','other',entry),null);
 db.set('view:new','current');
 assert.equal(savedValue(storage,'view:','new',entry),'current');
});

test('default TD-001 and current checksum manifest',()=>{
 const data=JSON.parse(readFileSync('public/specimens.json'));
 const checks=new Set(readFileSync('CHECKSUMS.txt','utf8').trim().split('\n'));
 assert.equal(data.defaultSpecimen,'TD-001');
 assert.ok(data.specimens.some(r=>r.id===data.defaultSpecimen));
 for(const r of data.specimens) assert.ok(checks.has(r.sha256+'  '+r.file),r.id);
 const mac=data.specimens.find(r=>r.id==='TD-007');
 const record=JSON.parse(readFileSync('public/diagnostics/TD-007-combined-diagnostic-record.json'));
 assert.equal(record.fingerprint,mac.sha256);
 assert.equal(compatibleRecord(record,mac.sha256,mac).markers.length,record.markers.length);
});
