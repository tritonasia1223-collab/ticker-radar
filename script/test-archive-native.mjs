import ts from 'typescript';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {spawnSync} from 'node:child_process';
const directory=await mkdtemp(join(tmpdir(),'fiscus-native-'));
assert.ok(resolve(directory).startsWith(resolve(tmpdir())+sep+'fiscus-native-'));
try {
  await writeFile(join(directory,'package.json'),JSON.stringify({type:'module'}));
  for(const name of ['weekly-editorial','october-week-two-editorial']){
    const source=await readFile(`shared/${name}.ts`,'utf8');
    const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
    await writeFile(join(directory,name+'.js'),output);
    if(name==='weekly-editorial'){
      await mkdir(join(directory,'editorials'));
      for(const match of source.matchAll(/['"]\.\/(editorials\/[^'"]+\.json)['"]/g))await copyFile('shared/'+match[1],join(directory,match[1]));
    }
  }
  const result=spawnSync(process.execPath,['--input-type=module','-e','const m=await import("./weekly-editorial.js"); if(m.archivedWeeklyEditions().length<8)throw new Error("Missing weekly data"); console.log("PASS: native Node ESM JSON loading without tsx/Vite");'],{cwd:directory,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);process.stdout.write(result.stdout);
}finally{await rm(directory,{recursive:true,force:true});}
