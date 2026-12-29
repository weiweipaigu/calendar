import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const digest=s=>createHash('sha256').update(s).digest('hex');
test('opt-in shared brand; operational content and inline scripts unchanged',()=>{
 for(const [file,bodyHash,scriptHash] of [["index.html", "79459eacc1872206bbf5ee0f366b721a7f40260f3acaac60bd4ff22a7eea3114", "5e8cda193c826371e1ac928ab1a96609d7d747582dd4a95060771ac4f197427a"]]){
  const h=readFileSync(new URL('../'+file,import.meta.url),'utf8').replaceAll('\r\n','\n');
  assert.match(h,/data-ww-theme-page/);assert.match(h,/shared\/brand-v1\.css/);assert.match(h,/shared\/brand-v1\.js/);
  assert.match(h,/favicon\.png/);assert.doesNotMatch(h,/shared\/navbar\./);
  assert.equal(digest(h.match(/<header class="hero">[\s\S]*?(?=<footer)/)[0]),bodyHash);
  assert.equal(digest([...h.matchAll(/<script>[\s\S]*?<\/script>/g)].at(-1)[0]),scriptHash);
 }
});
test('illustration is decorative and metadata remains canonical',()=>{
 const h=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(h,/<svg class="hero-forest"[^>]*aria-hidden="true"[^>]*focusable="false"/);
 assert.match(h,/<link rel="canonical" href="https:\/\/calendar\.weiweipaigu\.com\/"\s*\/>/);
 assert.match(h,/id="calendar-days"/);
 assert.match(h,/id="eventPanel"/);
});
