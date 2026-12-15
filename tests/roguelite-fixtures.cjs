'use strict';
const core=require('./load-core.cjs');
const {createSession}=require('../experiments/tank-roguelite/src/application/session.js');
const {createProfile}=require('../experiments/tank-roguelite/src/domain/profile.js');
function createHeadlessSession(options={}) {return createSession({core,...options});}
function diagnosticSession({arenaId='fork',weaponType='cannon'}={}) {
  const session=createHeadlessSession({arenaId});
  session.action('hangar');
  session.action('start-run',{arenaId,weaponType,mode:'diagnostic',seed:1});
  session.drainEvents();
  return session;
}
function enemyFixture(data={}) {return {id:'diagnostic:enemy',kind:'enemy',side:'enemy',type:'heavy',weaponType:'flame',carrier:true,x:6,y:6,r:.45,hp:24,maxHp:125,speed:0,angle:0,bodyAngle:0,cooldown:10,alive:true,...data};}
function fullyOpenProfile() {
  return {...createProfile(),vehicles:['tracks','wheels'],weapons:['cannon','flame','tesla']};
}
module.exports={core,createHeadlessSession,diagnosticSession,enemyFixture,fullyOpenProfile};
