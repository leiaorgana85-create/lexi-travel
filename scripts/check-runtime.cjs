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

const notesApp=fs.readFileSync('notebook/app.js','utf8'),notesTransport=fs.readFileSync('notebook/write-transport.js','utf8');assert(!/id="(?:lockedGate|pinDialog|unlockBtn|pinInput)"/.test(html));assert(!/\b(?:askPin|toggleLock|unlockActive|sessionPin|pinConfigured)\b/.test(notesApp));assert(!/params\.get\(['"]pin['"]\)|action === ['"](?:lock|setpin)['"]/.test(notesTransport));assert(loaded.has('notebook/row-swipe.js')&&shell.has('notebook/row-swipe.js'));console.log('PASS retired Notes PIN UI/transport absent; shared swipe loaded and precached');

// A second renderer assignment can race the enhanced Country Days installation.
const countryAssignments=[...loaded].filter(f=>f.endsWith('.js')).flatMap(f=>[...fs.readFileSync(f,'utf8').matchAll(/\brenderCountries\s*=(?!=)/g)].map(()=>f));
assert.deepEqual(countryAssignments,['country-fast.js'],'Exactly one loaded runtime renderer assignment must exist');
assert(!/\bsetTimeout\s*\(/.test(fs.readFileSync('country-fast.js','utf8')),'Country Days renderer installation must not depend on a timer');
console.log('PASS sole synchronous Country Days renderer');
