import { readdir, readFile } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
async function scan(dir){
  const rows=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const path=resolve(dir,entry.name);
    if(entry.isDirectory())rows.push(...await scan(path));
    else if(entry.isFile()&&/\.(?:[cm]?js|jsx|[cm]?ts|tsx|css)$/.test(entry.name)){
      const source=await readFile(path,'utf8'),lines=source.split(/\r?\n/);
      if(lines.at(-1)==='')lines.pop();
      const name=relative(root,path).replaceAll('\\','/');
      rows.push({file:name,bytes:Buffer.byteLength(source),lines:lines.length,longestLine:Math.max(0,...lines.map(line=>line.length)),generated:name==='src/generated-scene-meshes.js'});
    }
  }
  return rows;
}
const rows=(await Promise.all(['src','server','shared'].map(dir=>scan(resolve(root,dir))))).flat();
const authored=rows.filter(row=>!row.generated);
const rank=key=>authored.slice().sort((a,b)=>b[key]-a[key]||a.file.localeCompare(b.file)).slice(0,15);
console.log('Source size audit (report only; not a complexity score or pass/fail threshold)');
console.log('Files:',authored.length,'authored;',rows.length-authored.length,'generated');
for(const key of ['bytes','lines','longestLine']){
  console.log('\nLargest by '+key);console.table(rank(key).map(({generated,...row})=>row));
}
console.log('\nExplicit generated artifact (read-only):');console.table(rows.filter(row=>row.generated));
