'use strict';
function createJournal(sessionId,clock=()=>0,buildId='source'){
 const events=[],startedAt=clock();
 return{record(event,time=0){const value={...event,sequence:events.length+1,sessionId,time,sessionTime:Math.max(0,clock()-startedAt)};events.push(JSON.parse(JSON.stringify(value)));return value;},
  markObservation(kind,detail={}){return this.record({type:'observation',observationKind:kind,...detail});},
  export(current=null){return JSON.parse(JSON.stringify({formatVersion:1,buildId,sessionId,current,events}));}};
}
module.exports={createJournal};
