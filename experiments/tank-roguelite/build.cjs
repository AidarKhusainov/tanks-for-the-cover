'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const vm=require('node:vm');
const MODULES=[
 'content/arenas.js','content/vehicles.js','content/weapons.js','content/economy.js','content/upgrades.js','domain/run/experience.js','content/waves.js',
 'domain/run/state.js','domain/run/waves.js','domain/run/equipment.js','domain/run/settlement.js','domain/run/workshop.js','domain/run/upgrades.js',
 'domain/battle/vehicles.js','domain/battle/status.js','domain/battle/weapons.js','domain/battle/emplacements.js','domain/battle/defenses.js','domain/battle/barricades.js','domain/battle/barricade-movement.js','domain/battle/evasion.js','domain/battle/tactics.js','domain/battle/targets.js','domain/battle/boss.js','domain/battle/sapper.js','domain/battle/simulation.js',
 'domain/profile.js','adapters/profile-store.js','adapters/tank-core.js','adapters/barricade-routing.js','application/journal.js','application/session.js',
 'ui/input.js','ui/model.js','ui/art.js','ui/dom.js','ui/signals.js','ui/terrain.js','ui/superheavy.js','ui/sprites.js','ui/trial.js','ui/arsenal.js','ui/board.js','ui/gunline.js','ui/workshop.js','ui/choices.js','ui/upgrades.js','ui/onboarding.js','ui/hangar.js','ui/result.js','ui/audio.js','ui/level.js','ui/layout.js','ui/map.js','ui/field.js','ui/index.js','main.js'
];
function spatialSource(){
 const source=fs.readFileSync(path.join(__dirname,'../../classic.html'),'utf8');
 const scripts=[...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 if(scripts.length!==3||!scripts[0].includes('TankScenarios')||!scripts[1].includes('class Game')||!scripts[1].includes('class Geometry'))throw new Error('Несовместимая структура ядра: нужны сценарии, симуляция с Geometry и UI');
 const begin='/* TANK_SPATIAL_BEGIN */',end='/* TANK_SPATIAL_END */';
 if(scripts[1].split(begin).length!==2||scripts[1].split(end).length!==2)throw new Error('В ядре отсутствует однозначная граница общего spatial kernel');
 const kernel=scripts[1].slice(scripts[1].indexOf(begin)+begin.length,scripts[1].indexOf(end));
 return `(function(root){\n${kernel}\nroot.TankCore={Geometry:TankSpatial.Geometry};\n})(globalThis);`;
}
const COMMANDER_MODULES=['domain/battle/commander.js','domain/battle/commander-model.js','domain/battle/commander-weights.js'];
function outputName({playtest,commander}){
 if(playtest&&commander)throw new Error('Выберите одну сборку: --playtest или --commander');
 return playtest?'tanks-roguelite-playtest.html':commander?'tanks-roguelite-commander.html':'tanks-roguelite.html';
}
function moduleSource(id,commander){
 const code=fs.readFileSync(path.join(__dirname,'src',id),'utf8');
 // A tagged line is a self-contained extension. Leave the ordinary and
 // diagnostic bundles byte-for-byte unchanged, including their build IDs.
 if(!commander)return code.split('\n').filter(line=>!line.includes('/* @commander */')).join('\n');
 // Isolate both profile versions and the onboarding history on the same origin.
 return code.replaceAll('tanks-for-the-cover:roguelite:','tanks-for-the-cover:roguelite-commander:');
}
function build({write=true,playtest=false,commander=false}={}){
 const filename=outputName({playtest,commander});
 if(playtest){const sandbox=vm.createContext({});vm.runInContext(spatialSource(),sandbox);const {DIAGNOSTIC_SCENES,createDiagnosticScene}=require('./src/application/diagnostic-scene.js');for(const scene of DIAGNOSTIC_SCENES)createDiagnosticScene(scene.id,{core:sandbox.TankCore});}
 let template=fs.readFileSync(path.join(__dirname,'src/game.html'),'utf8');
 if(commander)template=template.replace(/<title>.*<\/title>/,'<title>Трофейная оборона · Нейрокомандир</title>');
 for(const marker of ['<!-- ROGUELITE_STYLE -->','<!-- ROGUELITE_SCRIPT -->'])if(template.split(marker).length!==2)throw new Error('Отсутствует или повторяется маркер '+marker);
 const modules=playtest?[...MODULES,'application/diagnostic-scene.js','playtest-main.js']:commander?[...MODULES,...COMMANDER_MODULES]:MODULES;
 const entry=playtest?"load('playtest-main.js').startPlaytest(document.getElementById('app'),globalThis.TankCore)":
   commander?`load('main.js').bootstrap(document.getElementById('app'),{...globalThis.TankCore,createCommander:load('domain/battle/commander.js').createCommander},{downloadName:'${filename}'})`:
   "load('main.js').bootstrap(document.getElementById('app'),globalThis.TankCore)";
 const source=modules.map(id=>`${JSON.stringify(id)}:function(module,exports,require){\n${moduleSource(id,commander)}\n}`).join(',\n');
 const bundle=`(function(){'use strict';\nconst factories={${source}};\nconst cache={};function load(id){if(cache[id])return cache[id].exports;if(!factories[id])throw new Error('Unknown bundled module: '+id);const module={exports:{}};cache[id]=module;factories[id](module,module.exports,function(request){if(!request.startsWith('.'))throw new Error('External dependency: '+request);const parts=id.split('/');parts.pop();for(const part of request.split('/')){if(part==='..')parts.pop();else if(part!=='.')parts.push(part);}let target=parts.join('/');if(!target.endsWith('.js'))target+='.js';return load(target);});return module.exports;}if(typeof document!=='undefined'){${entry};}})();`;
 // The closing marker in classic.html has leading spaces on its own line.
 const spatial=commander?spatialSource().replace(/^[ \t]+$/gm,''):spatialSource();
 const scripts=[spatial,bundle].map(s=>'<script>\n'+s.replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n');
 const css=['ui/game.css','upgrade.css','mines.css','ui/preparation.css','ui/workshop.css','ui/gunline.css','ui/menus.css','ui/chassis.css','ui/level.css'].map(file=>fs.readFileSync(path.join(__dirname,'src',file),'utf8')).join('\n')+(playtest?'\n'+fs.readFileSync(path.join(__dirname,'src/ui/playtest.css'),'utf8'):'');
 const hash=crypto.createHash('sha256').update(scripts+css+template).digest('hex').slice(0,12);
 const html=template.replace('<!-- ROGUELITE_STYLE -->',()=>'<style>\n'+css+'\n</style>').replace('<!-- ROGUELITE_SCRIPT -->',()=>scripts).replaceAll('__BUILD_ID__',hash);
 if(write)fs.writeFileSync(path.join(__dirname,filename),html);
 return html;
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args.some(arg=>!['--playtest','--commander'].includes(arg))||args.length>1)throw new Error('Usage: node build.cjs [--playtest | --commander]');
 const options={playtest:args.includes('--playtest'),commander:args.includes('--commander')};
 const html=build(options);
 console.log(`${outputName(options)} (${Buffer.byteLength(html)} bytes)`);
}
module.exports={build,spatialSource,MODULES};
