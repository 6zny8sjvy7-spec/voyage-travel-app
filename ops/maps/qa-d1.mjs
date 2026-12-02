import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function qaD1(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('./thai-worker/schema.sql',import.meta.url),'utf8'));return {sqlite,db:{prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args)||null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>({meta:sqlite.prepare(sql).run(...args)})};}}}}};}
