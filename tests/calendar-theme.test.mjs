import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('../calendar-theme.js',import.meta.url),'utf8');
function setup(initial){
 let time=initial,interval,visibility;
 class FixedDate extends Date {constructor(...args){super(...(args.length?args:[time]));}}
 const doc={documentElement:{dataset:{}},hidden:false,addEventListener(name,handler){assert.equal(name,'visibilitychange');visibility=handler;}};
 runInNewContext(script,{Date:FixedDate,Intl,Number,document:doc,setInterval(fn,ms){assert.equal(ms,60000);interval=fn;}});
 return {theme:()=>doc.documentElement.dataset.forestTheme,set(t){time=t;},tick:()=>interval(),visibility:()=>visibility()};
}
test('Taipei day starts at 06:00 and night at 18:00, independent of client timezone',()=>{
 for(const [time,theme] of [['2027-03-15T21:59:59Z','night'],['2027-03-15T22:00:00Z','day'],['2027-03-16T09:59:59Z','day'],['2027-03-16T10:00:00Z','night']])assert.equal(setup(time).theme(),theme);
});
test('open page updates on timer and visibility change',()=>{
 const s=setup('2027-03-16T09:59:00Z');assert.equal(s.theme(),'day');s.set('2027-03-16T10:00:00Z');s.tick();assert.equal(s.theme(),'night');s.set('2027-03-16T22:00:00Z');s.visibility();assert.equal(s.theme(),'day');
});
test('illustration is decorative and metadata remains canonical',()=>{
 const h=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(h,/<svg class="hero-forest"[^>]*aria-hidden="true"[^>]*focusable="false"/);
 assert.match(h,/<link rel="canonical" href="https:\/\/calendar\.weiweipaigu\.com\/"\s*\/>/);
 assert.match(h,/id="calendar-days"/);
 assert.match(h,/id="eventPanel"/);
});
