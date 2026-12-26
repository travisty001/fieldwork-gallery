import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { compatibleRecord, distance } from '../src/data.js';

const base = new URL('../public/study/', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path, base), 'utf8'));
const study = read('catalog.json');
const entries = read('../specimens.json').specimens;

test('The public tour has one study per reviewed mesh and no repeated clip links', () => {
  const meshes = new Set(study.models.map(m => m.fingerprint));
  assert.equal(meshes.size, study.models.length);
  const clips = study.models.flatMap(m => m.clips);
  assert.equal(new Set(clips.map(c => c.src)).size, clips.length);
  assert.match(study.tour.src, /^https:.*\.mp4$/);
});

for (const item of study.models) {
  const id = item.id;
  test(id + ' has a valid, portable Fieldwork study', () => {
    const file = read(id + '/' + id + '-record.json');
    const entry = entries.find(e => e.id === id);
    const record = compatibleRecord(file, item.fingerprint, entry);
    assert.equal(file.specimenId, id);
    assert.equal(record.markers.length, id === 'TD-007' ? 15 : 4);
    assert.equal(record.measurements.length, id === 'TD-007' ? 15 : 2);
    if (entry?.sha256 === item.fingerprint) {
      if (entry.maxSpanUnits) assert.ok(Math.abs(record.mmPerUnit - entry.longestAxisIn * 25.4 / entry.maxSpanUnits) < 1e-7);
      else assert.equal(record.mmPerUnit, null);
    }
    for (const [i, point] of item.marks.entries()) {
      assert.equal(point.key, 'ABCD'[i]);
      assert.deepEqual(record.markers[i].position, point.position);
      assert.equal(item.findings[i], record.markers[i].note);
      assert.ok(Math.abs(Math.hypot(...point.view) - 1) < 1e-6);
    }
    for (const [i, chord] of item.chords.entries()) {
      const { a, b } = record.measurements[i];
      const raw = distance(a, b);
      const text = record.mmPerUnit ? (raw * record.mmPerUnit).toFixed(1) + ' mm' : raw.toPrecision(4) + ' model units';
      assert.ok(chord.endsWith(text));
      assert.deepEqual(a, item.marks.find(m => m.key === chord[0]).position);
      assert.deepEqual(b, item.marks.find(m => m.key === chord[2]).position);
    }
    if (id === 'TD-007') {
      const earlier = read('../diagnostics/TD-007-combined-diagnostic-record.json');
      assert.deepEqual(record.markers.slice(4).map(m => m.position), earlier.markers.map(m => m.position));
      assert.deepEqual(record.measurements.slice(2).map(m => [m.a,m.b]), earlier.measurements.map(m => [m.a,m.b]));
    }
  });

  test(id + ' has playable media references, paired views and matching exports', () => {
    assert.equal(item.clips.length, 7);
    assert.equal(item.clips.reduce((sum,c) => sum+c.seconds,0), 46);
    for (const c of item.clips) {
      assert.ok(c.src.includes('/'+id+'/') && c.src.endsWith(c.sha256.slice(0,16)+'.mp4'));
      assert.match(c.alternate, /^https:.*\.webm$/);
    }
    assert.match(item.archive.src, /^https:.*\.zip$/);
    const exists = p => assert.ok(statSync(new URL(p,base)).size > 0, p);
    const views = ['left','right','studio','rim','overhead','matte','colors','normals','clay','silhouette','wire','pair','plate','clean','mesh','thumb'];
    for(const key of 'ABCD') views.push(key+'-matte', key+'-original');
    for(const axis of 'XYZ') views.push('cut'+axis,'cut'+axis+'f');
    for(let i=0;i<9;i++) views.push('original'+i,'clay'+i);
    for(let i=0;i<7;i++) if(i!==5) views.push('poster'+i);
    for(const view of views) exists(id+'/'+view+'.jpg');
    exists(id+'/outline.png');
    for(let i=0;i<3;i++) exists([id,item.compare].sort().join('-')+'-'+i+'.jpg');
  });
}