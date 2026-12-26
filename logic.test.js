import test from 'node:test';import assert from 'node:assert';
import {points,bucketOf} from './logic.js';
test('bucket edges',()=>{assert.equal(bucketOf(5),'0-5');assert.equal(bucketOf(6),'6-10');assert.equal(bucketOf(11),'11+');});
test('scoring',()=>{assert.equal(points('0-5',2),10);assert.equal(points('6-10',2),3);assert.equal(points('11+',2),0);});
