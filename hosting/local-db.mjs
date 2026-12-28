import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function database(file=':memory:'){
 const sqlite=new DatabaseSync(file);
 sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
 for(const name of ['./schema.sql','./update.sql','../cloud/room/schema.sql'])sqlite.exec(readFileSync(new URL(name,import.meta.url),'utf8'));
 return {prepare(sql){
   // D1 supports SQLite numbered parameters. Node's SQLite API binds these by name.
   const numbered=/\?[1-9]/.test(sql),stmt=sqlite.prepare(sql);
   function bound(args){
     const values=numbered?[Object.fromEntries(args.map((v,i)=>[String(i+1),v]))]:args;
     return {first:async()=>stmt.get(...values),all:async()=>({results:stmt.all(...values)}),run:async()=>({meta:stmt.run(...values)})};
   }
   return {...bound([]),bind:(...args)=>bound(args)};
 },close:()=>sqlite.close()};
}
