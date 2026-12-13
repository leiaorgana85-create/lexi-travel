const fs=require('node:fs'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
const assets=JSON.parse(sw.match(/const SHELL=(.*);/)[1]);
const shell=new Set(assets.map(x=>x.replace(/^\.\//,'').split('?')[0]));
const loaded=new Set([...html.matchAll(/(?:src|href)="([^"?#]+\.(?:js|css|html))(?:[?#][^"]*)?"/g)].map(m=>m[1]).filter(x=>!x.includes('://')));
const exception=new Set(['index.html','sw.js','notes-app/index.html','notes-app/sw.js']);
function validate(paths,tests){for(const f of paths)if(/\.(?:js|css|html)$/.test(f)&&!f.startsWith('tests/')&&!f.startsWith('scripts/')&&!exception.has(f)){assert(loaded.has(f),`Orphan runtime: ${f}`);assert(shell.has(f),`Not precached: ${f}`)}for(const f of loaded)assert(paths.includes(f),`Missing runtime: ${f}`);for(const [name,source] of tests){for(const m of source.matchAll(/['"`]((?:notebook\/|notes-app\/)?[\w-]+\.(?:js|css|html))['"`]/g)){const f=m[1];if(f.startsWith('notes-app/'))continue;assert(loaded.has(f)||exception.has(f),`${name} targets unloaded ${f}`)}}}
const tests=files.filter(x=>x.startsWith('tests/')&&/\.(?:mjs|cjs|js)$/.test(x)).map(x=>[x,fs.readFileSync(x,'utf8')]);
validate(files,tests);assert.throws(()=>validate([...files,'orphan-fixture.js'],tests),/Orphan runtime/);assert.throws(()=>validate(files,[['bad fixture',"source('retired-fixture.js')"]]),/targets unloaded/);console.log('PASS runtime inventory, shell completeness, literal test targets and negative guards');
