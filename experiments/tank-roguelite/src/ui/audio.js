'use strict';
// A separate, opt-in Web Audio context. Never needed by the simulation.
function createAudio(){
  let audio,enabled=false;
  function tone(from,to,duration,volume=.04,delay=0){
    if(!enabled)return;
    const oscillator=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime+delay;
    oscillator.type='triangle';oscillator.frequency.setValueAtTime(from,t);
    oscillator.frequency.exponentialRampToValueAtTime(to,t+duration);
    gain.gain.setValueAtTime(volume,t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(t);oscillator.stop(t+duration);
  }
  return {
    toggle(){
      if(!audio)audio=new AudioContext();
      if(audio.state==='suspended')audio.resume();
      enabled=!enabled;tone(540,800,.15);return enabled;
    },
    play(events){
      if(!enabled)return;
      for(const e of events){
        if(e.type==='shot')tone(e.weaponType==='tesla'?1000:240,38,.22,e.mountId==='player'?.1:.035);
        if(e.type==='enemy-killed'||e.type==='player-death')tone(140,24,.44,.17);
        if(e.type==='weapon-hit')tone(420,120,.1);
        if(e.type==='wave-cleared'||e.type==='upgrade-chosen')for(const [i,n] of [392,494,587,784].entries())tone(n,n,.23,.05,i*.08);
        if(e.type==='base-damaged')tone(220,130,.4,.09);
        if(e.type==='sapper-call'){tone(620,880,.14,.08);tone(620,1050,.2,.08,.19);}
        if(e.type==='boss-plate-broken'){tone(1250,350,.16,.08);tone(470,90,.32,.11,.08);}
      }
    },
    destroy(){audio?.close();}
  };
}
module.exports={createAudio};
