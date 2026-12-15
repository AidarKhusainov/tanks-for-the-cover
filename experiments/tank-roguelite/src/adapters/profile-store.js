const {createProfile}=require('../domain/profile.js');
const {ARENAS}=require('../content/arenas.js');
const PROFILE_KEY='tanks-for-the-cover:roguelite:profile:v1';
const clone=value=>JSON.parse(JSON.stringify(value));
const knownValues={vehicles:['tracks','wheels'],weapons:['cannon','flame','tesla'],mastery:['victory-wheels','gun-tank-and-point']};
const recordKeys=new Set(Object.keys(ARENAS).flatMap(arenaId=>knownValues.vehicles.map(vehicle=>`${arenaId}:${vehicle}`)));
function valid(profile) {
  return profile&&typeof profile==='object'&&!Array.isArray(profile)&&profile.version===1
    && Object.keys(profile).every(k=>['version','vehicles','weapons','records','mastery'].includes(k))
    && ['vehicles','weapons','mastery'].every(k=>Array.isArray(profile[k])&&profile[k].every(id=>knownValues[k].includes(id)))
    && profile.vehicles.includes('tracks')&&profile.weapons.includes('cannon')
    && profile.records&&typeof profile.records==='object'&&!Array.isArray(profile.records)
    && Object.entries(profile.records).every(([key,r])=>recordKeys.has(key)&&r&&typeof r==='object'&&!Array.isArray(r)
      && Object.keys(r).every(field=>['wave','won','kills','battleTime'].includes(field))
      && Number.isInteger(r.wave)&&r.wave>=1&&r.wave<=8&&typeof r.won==='boolean'
      && Number.isInteger(r.kills)&&r.kills>=0&&Number.isFinite(r.battleTime)&&r.battleTime>=0);
}
function createProfileStore(storage) {
  let memory=createProfile(),loaded=false,writeBlocked=false;
  const status={persistent:!!storage,reason:storage?null:'unavailable',message:storage?'':'Сохранение недоступно: прогресс останется в этом сеансе.'};
  function limited(reason) {
    writeBlocked=true;status.persistent=false;status.reason=reason;
    status.message=reason==='unknown-format'||reason==='invalid-data'?'Сохранённый профиль не распознан. Этот сеанс работает в памяти; исходные данные сохранены.':'Браузер запретил сохранение. Прогресс останется в этом сеансе.';
  }
  function load() {
    if(!loaded) {
      loaded=true;
      if(storage) {
        try {
          const text=storage.getItem(PROFILE_KEY);
          if(text!==null) {
            let parsed;
            try {parsed=JSON.parse(text);} catch {limited('invalid-data');return clone(memory);}
            if(valid(parsed)) memory=parsed;
            else limited(parsed?.version!==1?'unknown-format':'invalid-data');
          }
        } catch {limited('blocked');}
      }
    }
    return clone(memory);
  }
  function save(profile) {
    if(!loaded) load();
    if(!valid(profile)) return {ok:false,persistent:status.persistent,reason:'invalid-profile'};
    memory=clone(profile);
    if(storage&&!writeBlocked) {
      try {storage.setItem(PROFILE_KEY,JSON.stringify(memory));} catch {limited('blocked');}
    }
    return {ok:true,persistent:status.persistent,reason:status.reason};
  }
  return {load,save,status};
}
module.exports={createProfileStore,PROFILE_KEY};
