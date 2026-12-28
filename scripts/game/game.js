(function(){
'use strict';

var overlay=document.getElementById('game-overlay');
var gameCanvas=document.getElementById('game-canvas');
var podiumOvl=document.getElementById('podium-overlay');
var podiumTable=document.getElementById('podium-table');
var dnfOvl=document.getElementById('dnf-overlay');
var dnfReasonEl=document.getElementById('dnf-reason');
var dnfClassify=document.getElementById('dnf-classify');
var pauseOvl=document.getElementById('pause-overlay');
var lightsBarEl=document.getElementById('lights-bar');
var goFlashEl=document.getElementById('go-flash');
var gridMsgEl=document.getElementById('grid-msg');
var hudPos=document.querySelector('.hud-pos');
var hudLap=document.querySelector('.hud-lap');
var hudTimer=document.querySelector('.hud-timer');
var dialCv=document.getElementById('h-dial'),dialCtx=dialCv?dialCv.getContext('2d'):null;
var hudEl=document.getElementById('hud'),hudKeys=document.getElementById('h-keys');
var gapA=document.getElementById('gap-a'),gapB=document.getElementById('gap-b');
var lapLast=document.getElementById('lap-last'),lapBest=document.getElementById('lap-best');
var tireCmp=document.getElementById('tire-cmp');
var tirePct=document.getElementById('tire-pct');
var dmgCar=document.getElementById('dmg-car'),wheelsG=document.getElementById('h-wheels');
var hudBox=document.getElementById('hud-box');
var hudS1=document.getElementById('hud-s1');
var hudS2=document.getElementById('hud-s2');
var hudS3=document.getElementById('hud-s3');
var minimapCanvas=document.getElementById('hud-minimap');
var minimapCtx=minimapCanvas?minimapCanvas.getContext('2d'):null;
var hudStandings=document.getElementById('hud-standings');
var cwSteer=0,cwRev=0,cwPrevGear=0;
var cockpitWheel=null,cwSpin=null,cwLeds=null,cwDisp=null;
var hudClose=document.querySelector('.hud-close');
var podiumClose=document.getElementById('podium-close');

var TW=16.8,CURB=2.2,BH=3.2;
// Car model, SI units (1 u = 1 m). Downforce and drag grow with v squared: mechanical grip rules
// the hairpins, aero rules the fast corners, and top speed is where drag eats the engine power.
var MAX_SPD=86,CAR={m:800,izz:1050,a:1.72,b:1.52,hcg:0.30,pow:600000,drive:11500,brake:43000,brkGrip:1.12,drag:1.13,down:3.35,aeroF:0.455,
  mu:1.66,B:15,C:1.55,rearGrip:1.05,steerMax:0.20,stab:4.5,playerGrip:1.20,bite:[0.40,0.35],snap:6,wind:[1.6,1.4],unwind:18,drift:0.40};
var RIDE_H=0.62,LAPS=5;
var AI_NUMS=[22,16,44,63,12,4,81,14,18,10,7,23,55,30,6,27,5,31,87];
var TEAM_PAINT={RBR:[0x19213F,0xD40F2B],FER:[0xC4061A,0xF5E9E0],MER:[0xAEB6BC,0x00D2BE],MCL:[0xFF6A00,0x2BB8F0],AMR:[0x00594F,0xCEDC00],
  ALP:[0x0A4FC8,0xFF87BC],WIL:[0x0B2FA0,0x37BEDD],RB:[0xEDF0F4,0xE2182D],SAU:[0x3FD63A,0xF2F2F2],HAS:[0xE4E6E8,0xD8141E]};
var AI_NAMES=['VERSTAPPEN','TSUNODA','LECLERC','HAMILTON','RUSSELL','ANTONELLI',
  'NORRIS','PIASTRI','ALONSO','STROLL','GASLY','DOOHAN',
  'ALBON','SAINZ','LAWSON','HADJAR','HULKENBERG','BORTOLETO','OCON','BEARMAN'];
var AI_TEAMS=[
  'RBR','FER','FER','MER','MER',
  'MCL','MCL','AMR','AMR','ALP',
  'ALP','WIL','WIL','RB','RB',
  'SAU','SAU','HAS','HAS'
];
var AI_COLORS=AI_TEAMS.map(function(t){return TEAM_PAINT[t][0];}),AI_ACCENTS=AI_TEAMS.map(function(t){return TEAM_PAINT[t][1];});
var TEAM_TIER={RBR:1.09,MCL:1.09,FER:1.08,MER:1.07,AMR:1.01,
               WIL:0.99,RB:0.99,ALP:0.98,SAU:0.96,HAS:0.96};

var TEAM_DRIVERS={RBR:['VERSTAPPEN']};
for(var _di=0;_di<AI_TEAMS.length;_di++){var _tid=AI_TEAMS[_di];(TEAM_DRIVERS[_tid]=TEAM_DRIVERS[_tid]||[]).push(AI_NAMES[_di+1]);}

var COMPOUNDS=[
  {id:'S',name:'SOFT',  col:0xe1342f, grip:1.07, wear:1.8, warm:0.65, desc:'Most grip, fastest lap — fades fast. Short stints.'},
  {id:'M',name:'MEDIUM',col:0xf2c037, grip:1.00, wear:1.0, warm:0.48, desc:'Balanced pace and life. The all-rounder.'},
  {id:'H',name:'HARD',  col:0xe8e8e8, grip:0.94, wear:0.6, warm:0.32, desc:'Least grip, longest life — go long, stop less.'}
];
var WEATHERS=[
  {id:'DRY',  label:'DRY',   gripMul:1.00, wearMul:1.00, tempBias:0.00, best:1, note:'Balanced track — the Medium is the safe call.'},
  {id:'HOT',  label:'HOT',   gripMul:0.97, wearMul:1.45, tempBias:0.22, best:2, note:'Track is roasting — tires overheat and wear fast. Go Hard.'},
  {id:'WINDY',label:'WINDY', gripMul:0.97, wearMul:1.10, tempBias:-0.04,best:1, note:'Gusts unsettle the car — keep it tidy on a Medium.'},
  {id:'WET',  label:'RAIN',  gripMul:0.74, wearMul:0.65, tempBias:-0.20,best:0, note:'Low grip, slow wear — Soft warms quickest in the cold.'}
];
var weather=WEATHERS[0];
function tempGrip(c){
  var warm=COMPOUNDS[c.compound].warm;
  return 0.82+0.18*Math.min(1,((c.tireTempF+c.tireTempR)*0.5)/Math.max(0.2,warm));
}

// Clockwise lap. Waypoint 0 is the start/finish line, part-way down the main straight.
var trackPts=[
  [  40,0,  31],[ 160,0,  31],[ 262,0,  32],[ 322,0,  42],[ 356,0,  82],[ 366,1, 140],[ 374,1, 205],   // T1
  [ 400,2, 252],[ 452,3, 274],[ 512,4, 292],[ 536,5, 338],[ 508,6, 382],[ 446,6, 396],                 // T2, T3 hairpin
  [ 384,6, 410],[ 352,6, 452],[ 346,5, 520],[ 322,4, 580],[ 262,4, 600],[ 206,4, 580],                 // T4, T5
  [ 176,5, 534],[ 136,6, 502],[  84,7, 516],[  58,7, 566],[  16,7, 606],[ -50,6, 612],                 // T6, T7
  [-150,4, 590],[-250,3, 566],[-330,3, 548],[-368,3, 508],[-352,4, 462],[-300,5, 436],[-232,6, 420],   // back straight, T8
  [-180,7, 384],[-176,7, 330],[-216,6, 290],[-280,5, 286],[-350,4, 306],[-420,3, 330],[-478,2, 312],   // T9
  [-494,2, 258],[-474,1, 196],[-440,1, 130],[-404,0,  74],[-346,0,  40],[-270,0,  31],[-170,0,  31],[ -60,0,  31]  // T10, T11
].map(function(p){return new THREE.Vector3(p[0],p[1],p[2]);});
var trackCurve=new THREE.CatmullRomCurve3(trackPts,true,'centripetal');
trackCurve.arcLengthDivisions=4000;
var WC={x:20,z:320};
var LAP_LEN=trackCurve.getLength();
var SEGS=Math.round(LAP_LEN/2.31);
var wpAll=trackCurve.getSpacedPoints(SEGS);
var waypoints=wpAll.slice(0,SEGS);
var N=waypoints.length,WPD=LAP_LEN/SEGS;
function wpNear(x,z){var b=0,bd=1e12;for(var i=0;i<N;i++){var dx=waypoints[i].x-x,dz=waypoints[i].z-z,d=dx*dx+dz*dz;if(d<bd){bd=d;b=i;}}return b;}

function wpDir(i){
  var a=waypoints[(i+3)%N],b=waypoints[((i-3)+N)%N];
  var dx=a.x-b.x,dz=a.z-b.z,len=Math.sqrt(dx*dx+dz*dz)||1;
  return {x:dx/len,z:dz/len};
}
// Continuous track frame: s in waypoint units, lat positive to the driver's left.
function trackAt(s){
  s=((s%N)+N)%N;var i=Math.floor(s),j=(i+1)%N,f=s-i,a=waypoints[i],b=waypoints[j],da=wpDir(i),db=wpDir(j);
  var dx=da.x+(db.x-da.x)*f,dz=da.z+(db.z-da.z)*f,l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f,dx:dx,dz:dz,px:dz,pz:-dx,h:Math.atan2(dx,dz)};
}
function trackProj(x,z,i){
  var w=waypoints[i],d=wpDir(i),s=i+((x-w.x)*d.x+(z-w.z)*d.z)/WPD,t=trackAt(s);
  s+=((x-t.x)*t.dx+(z-t.z)*t.dz)/WPD;t=trackAt(s);
  return {s:s,lat:(x-t.x)*t.px+(z-t.z)*t.pz,t:t};
}
// Racing line: relax lateral offsets toward the straightest path that fits the road, then run a
// forward (traction, power, drag) and backward (braking) pass for the speed each point allows.
var LINE=new Float32Array(N),LINE_K=new Float32Array(N),LINE_V=new Float32Array(N);
(function(){
  var lim=TW*0.5-1.7,i,it,D=[];for(i=0;i<N;i++)D.push(wpPerp(i));
  function pt(i,o){var k=((i%N)+N)%N,w=waypoints[k],p=D[k];o[0]=w.x+p.x*LINE[k];o[1]=w.z+p.z*LINE[k];}
  // Least bending rather than least distance: that is what gives outside - apex - outside.
  var A=[0,0],B=[0,0],C=[0,0],E=[0,0],G=[0,0];
  [[32,300],[16,260],[8,220],[4,160]].forEach(function(q){var st=q[0];for(it=0;it<q[1];it++)for(i=0;i<N;i++){
    pt(i-st,A);pt(i+st,B);pt(i-2*st,E);pt(i+2*st,G);pt(i,C);var p=D[i];
    var d=((4*(A[0]+B[0])-E[0]-G[0])/6-C[0])*p.x+((4*(A[1]+B[1])-E[1]-G[1])/6-C[1])*p.z;
    LINE[i]=Math.max(-lim,Math.min(lim,LINE[i]+d*0.9));}});
  for(it=0;it<12;it++){var S=LINE.slice();for(i=0;i<N;i++)LINE[i]=(S[(i+N-2)%N]+2*S[(i+N-1)%N]+3*S[i]+2*S[(i+1)%N]+S[(i+2)%N])/9;}
  for(i=0;i<N;i++){pt(i-4,A);pt(i,C);pt(i+4,B);
    var ax=C[0]-A[0],az=C[1]-A[1],bx=B[0]-C[0],bz=B[1]-C[1],la=Math.hypot(ax,az),lb=Math.hypot(bx,bz);
    LINE_K[i]=Math.asin(Math.max(-1,Math.min(1,(ax*bz-az*bx)/(la*lb))))/((la+lb)/2);}
})();
// Pace along the racing line: corner caps, then a backward pass for the braking zones. LINE_V is the
// car's limit; AI_V is what rivals drive, slower at the apex but still braking like racing drivers.
var AI_V=new Float32Array(N),AI_PACE=0.81,AI_POW=0.75;
function speedProfile(gm){paceLine(LINE_V,gm,1,0.80);paceLine(AI_V,gm,AI_PACE,0.70);}
function paceLine(V,gm,apex,effort){
  var g=CAR.mu*0.93*gm,top=MAX_SPD*1.12,i,it;
  for(i=0;i<N;i++){var den=Math.abs(LINE_K[i])/g-CAR.down/CAR.m;V[i]=den<=0.0004?top:Math.min(top,apex*Math.sqrt(9.81/den));}
  for(it=0;it<2;it++)for(i=N-1;i>=0;i--){
    var v=V[(i+1)%N],cap=g*(9.81+CAR.down*v*v/CAR.m),lat=v*v*Math.abs(LINE_K[i]);
    var br=effort*Math.min(CAR.brake/CAR.m,Math.sqrt(Math.max(0,cap*cap-lat*lat)))+CAR.drag*v*v/CAR.m;
    V[i]=Math.min(V[i],Math.sqrt(v*v+2*br*WPD));}
}
speedProfile(1);
// The next corner from every point of the lap: where its apex is and which side is the inside.
var NEXT_APEX=new Int16Array(N);
(function(){
  var A=[],i=0,j;while(Math.abs(LINE_K[i])>0.0085) i++;
  for(var st=i;i<st+N;i++){var k=LINE_K[i%N];if(Math.abs(k)<=0.0085) continue;
    var b=i;for(j=i;j<st+N&&LINE_K[j%N]*k>0&&Math.abs(LINE_K[j%N])>0.0085;j++)if(Math.abs(LINE_K[j%N])>Math.abs(LINE_K[b%N])) b=j;
    A.push(b%N);i=j-1;}
  for(i=0;i<N;i++){var bd=N+1;A.forEach(function(a){var d=(a-i+N)%N;if(d<bd){bd=d;NEXT_APEX[i]=a;}});}
})();
// Distance from the centreline to the barrier on each side ([0] left, [1] right): tight to the
// kerb like any street circuit, opening into asphalt run-off outside the three big braking zones.
var WALL=[new Float32Array(N),new Float32Array(N)],RUNOFF=[wpNear(340,60),wpNear(536,338),wpNear(384,410),wpNear(-368,508),wpNear(-485,225)];
(function(){
  var K=[],i,j,sd,raw=[new Float32Array(N),new Float32Array(N)];
  for(i=0;i<N;i++){var a=wpDir((i-4+N)%N),b=wpDir((i+4)%N);K.push((a.x*b.z-a.z*b.x)/(8*WPD));}
  for(i=0;i<N;i++){var m=Math.max(0,Math.min(1,(Math.abs(K[i])-0.007)/0.010))*7.5;raw[K[i]>0?0:1][i]=m*(RUNOFF.some(function(r){return Math.min((i-r+N)%N,(r-i+N)%N)<45;})?1:0.45);}
  for(sd=0;sd<2;sd++)for(i=0;i<N;i++){var mx=0;for(j=-26;j<=16;j++)mx=Math.max(mx,raw[sd][(i+j+N)%N]*Math.min(1,(j<0?(27+j)/18:(17-j)/14)));WALL[sd][i]=mx;}
  for(sd=0;sd<2;sd++){var sm=new Float32Array(N);for(i=0;i<N;i++){var q=0;for(j=-8;j<=8;j++)q+=WALL[sd][(i+j+N)%N];sm[i]=TW*0.5+CURB+q/17;}WALL[sd]=sm;}
})();
// Landmarks around the lap, placed by position so they survive any layout change.
var STANDS=[[wpNear(-60,31),1,120,0x1d3a7a],[wpNear(150,31),1,90,0x8a1620],[wpNear(372,190),1,60,0x2a2d33],[wpNear(536,338),1,56,0x1d3a7a],
  [wpNear(334,556),1,60,0x8a1620],[wpNear(136,502),-1,46,0x2a2d33],[wpNear(-110,599),1,90,0x1d3a7a],[wpNear(-368,508),1,56,0x8a1620],
  [wpNear(-176,350),-1,50,0x2a2d33],[wpNear(-486,300),1,60,0x1d3a7a],[wpNear(-424,102),1,60,0x8a1620]];
var TOWERS=[wpNear(230,32),wpNear(366,130),wpNear(500,386),wpNear(350,470),wpNear(210,582),wpNear(60,562),wpNear(-210,576),wpNear(-320,445),wpNear(-250,287),wpNear(-488,235),wpNear(-250,31)];
var GANTRY_WPS=[wpNear(350,480),wpNear(-60,611)],TORII_WP=wpNear(-275,430),MEDIA_WP=wpNear(-210,576);
function wallAt(i,side){return WALL[side>0?0:1][((i%N)+N)%N];}
function lineLat(s){s=((s%N)+N)%N;var i=Math.floor(s),f=s-i;return LINE[i]+(LINE[(i+1)%N]-LINE[i])*f;}

function wpPerp(i){var d=wpDir(i);return {x:d.z,z:-d.x};}

function closestWP(x,z,hint){
  var best=hint||0,bd=1e9,start=((best-50)+N*2)%N;
  for(var ii=0;ii<100;ii++){
    var idx=(start+ii)%N,wp=waypoints[idx];
    var dd=(wp.x-x)*(wp.x-x)+(wp.z-z)*(wp.z-z);
    if(dd<bd){bd=dd;best=idx;}
  }
  return best;
}

var PIT_Z=58,PIT_W=9,PIT_X0=-250,PIT_X1=70,GARAGE_Z=74,PIT_LIMIT=22.2,PIT_STOP_DUR=2.7;
var REPAIR_TIME=5;
var PIT_BOX_Z=64,CREW_STOW_Z=72;
var PIT_TEAMS=[
  {id:'RBR',col:TEAM_PAINT.RBR[0],acc:TEAM_PAINT.RBR[1],num:1},
  {id:'FER',col:TEAM_PAINT.FER[0],acc:TEAM_PAINT.FER[1],num:16},
  {id:'MER',col:TEAM_PAINT.MER[0],acc:TEAM_PAINT.MER[1],num:63},
  {id:'MCL',col:TEAM_PAINT.MCL[0],acc:TEAM_PAINT.MCL[1],num:4},
  {id:'AMR',col:TEAM_PAINT.AMR[0],acc:TEAM_PAINT.AMR[1],num:14},
  {id:'ALP',col:TEAM_PAINT.ALP[0],acc:TEAM_PAINT.ALP[1],num:10},
  {id:'WIL',col:TEAM_PAINT.WIL[0],acc:TEAM_PAINT.WIL[1],num:23},
  {id:'RB',col:TEAM_PAINT.RB[0],acc:TEAM_PAINT.RB[1],num:30},
  {id:'SAU',col:TEAM_PAINT.SAU[0],acc:TEAM_PAINT.SAU[1],num:27},
  {id:'HAS',col:TEAM_PAINT.HAS[0],acc:TEAM_PAINT.HAS[1],num:31}
];
var BOX_SP=(PIT_X1-PIT_X0)/PIT_TEAMS.length;
var BOX_X=PIT_TEAMS.map(function(c,i){return PIT_X0+BOX_SP*0.5+i*BOX_SP;});
var TEAM_IDX={};PIT_TEAMS.forEach(function(c,i){TEAM_IDX[c.id]=i;});

// Pit road. The entry peels off the inside of the approach to the final right-hander, runs its own
// walled road around the inside of the corner and meets the limiter line at PIT_X0. The exit does
// the same around the inside of Turn 1 and joins the straight after it, well before the next corner. The car is the
// driver's until the limiter line; from there to the exit line the pit limiter takes over.
function besideTrack(x,z,lat){var t=trackAt(wpNear(x,z));return [t.x+t.px*lat,t.z+t.pz*lat];}
var pitCtrl=[
  besideTrack(-491,242,-5.4),besideTrack(-481,214,-5.8),besideTrack(-468,186,-9.6),besideTrack(-454,158,-15.0),besideTrack(-441,132,-19.5),
  [-386,96],[-343,73],[-296,61],
  [PIT_X0,PIT_Z],[-160,PIT_Z],[PIT_X1,PIT_Z],[150,PIT_Z],[215,PIT_Z],[262,61],[299,73.5],[327,95],
  besideTrack(364,120,-19.5),besideTrack(366,138,-14.6),besideTrack(367,156,-9.8),besideTrack(369,174,-6.9),besideTrack(370,190,-6.0)
].map(function(p){return new THREE.Vector3(p[0],0,p[1]);});
var pitCurve=new THREE.CatmullRomCurve3(pitCtrl,false,'centripetal');
var PIT_SEGS=520;
pitCurve.arcLengthDivisions=2000;
var pitPts=pitCurve.getSpacedPoints(PIT_SEGS);
pitPts.forEach(function(p){p.y=waypoints[wpNear(p.x,p.z)].y;});
var PIT_LEN=pitCurve.getLength();
var PIT_H=pitPts.map(function(p,i){var a=pitPts[Math.max(0,i-2)],b=pitPts[Math.min(PIT_SEGS,i+2)];return Math.atan2(b.x-a.x,b.z-a.z);});
function pitPointAt(s){
  s=Math.max(0,Math.min(1,s));
  var f=s*PIT_SEGS,i0=Math.floor(f),i1=Math.min(PIT_SEGS,i0+1),fr=f-i0;
  var a=pitPts[i0],b=pitPts[i1];
  var dh=PIT_H[i1]-PIT_H[i0];dh=Math.atan2(Math.sin(dh),Math.cos(dh));
  return {x:a.x+(b.x-a.x)*fr,y:a.y+(b.y-a.y)*fr,z:a.z+(b.z-a.z)*fr,heading:PIT_H[i0]+dh*fr};
}
// Nearest point on the pit road: s in 0..1, and lat = signed distance from its centre (left +).
function pitProj(x,z){
  var bi=0,bd=1e12;
  for(var i=0;i<=PIT_SEGS;i++){var dx=pitPts[i].x-x,dz=pitPts[i].z-z,d=dx*dx+dz*dz;if(d<bd){bd=d;bi=i;}}
  var a=pitPts[Math.max(0,bi-1)],b=pitPts[Math.min(PIT_SEGS,bi+1)],ux=b.x-a.x,uz=b.z-a.z,l=Math.hypot(ux,uz)||1;ux/=l;uz/=l;
  var ex=x-pitPts[bi].x,ez=z-pitPts[bi].z;
  return {s:Math.max(0,Math.min(1,(bi+(ex*ux+ez*uz)/(PIT_LEN/PIT_SEGS))/PIT_SEGS)),lat:ex*uz-ez*ux,ux:ux,uz:uz,i:bi};
}
function pitSFromX(x){
  var bi=0,bd=1e9;
  for(var i=0;i<=PIT_SEGS;i++){var d=Math.abs(pitPts[i].x-x);if(d<bd){bd=d;bi=i;}}
  return bi/PIT_SEGS;
}
var PIT_S_IN=pitSFromX(PIT_X0),PIT_S_OUT=pitSFromX(PIT_X1+28);
// The pit nose: first point where the entry road has fully cleared the racing surface.
var PIT_NOSE=0,PIT_NOSE_OUT=PIT_SEGS;
(function(){function off(i){var p=pitPts[i],k=wpNear(p.x,p.z);return Math.hypot(waypoints[k].x-p.x,waypoints[k].z-p.z);}
  while(off(PIT_NOSE)<TW*0.5+CURB+5.4)PIT_NOSE++;while(off(PIT_NOSE_OUT)<TW*0.5+CURB+5.4)PIT_NOSE_OUT--;})();
// Exit road speed: what the bend allows, easing down to PIT_OUT_V so the car reaches the track ready
// for the next corner.
var PIT_OUT_V=31,PIT_V=new Float32Array(PIT_SEGS+1);
(function(){var d=PIT_LEN/PIT_SEGS;PIT_V[PIT_SEGS]=PIT_OUT_V;
  for(var i=PIT_SEGS-1;i>=0;i--){var a=PIT_H[Math.max(0,i-4)],b=PIT_H[Math.min(PIT_SEGS,i+4)],k=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)))/(8*d);
    PIT_V[i]=Math.min(52,Math.sqrt(20/Math.max(k,1e-4)),Math.sqrt(PIT_V[i+1]*PIT_V[i+1]+2*9*d));}
  for(i=Math.round(PIT_S_OUT*PIT_SEGS)+1;i<=PIT_SEGS;i++) PIT_V[i]=Math.min(PIT_V[i],PIT_V[i-1]);})();   // one smooth ease-off, no surging
var PIT_ENTRY_TI=wpNear(pitPts[0].x,pitPts[0].z);
var BOX_S=BOX_X.map(function(bx){
  var bi=0,bd=1e9;
  for(var i=0;i<=PIT_SEGS;i++){var d=Math.abs(pitPts[i].x-bx)+Math.abs(pitPts[i].z-PIT_Z);if(d<bd){bd=d;bi=i;}}
  return bi/PIT_SEGS;
});
var teamCrew={},pitClock=0,idleFolk=[];
function inPit(c){return c.pitState&&c.pitState!=='NONE';}
// In the pits and out of the way; a car joining from the exit road counts as traffic already.
function offRoad(c){return inPit(c)&&!c._merge;}
function boxXOf(c){var i=TEAM_IDX[c.team];return i==null?BOX_X[0]:BOX_X[i];}

// Box approach/exit: a cubic S-curve between the fast lane and the team's box, both ends
// tangent to +X, so cars turn in, brake onto their marks and pull back out like the real thing.
var PIT_IN_D=17,PIT_BRAKE=24,PIT_QUEUE_BRAKE=8;
function boxBusy(c){var bx=boxXOf(c);return [P].concat(AI).some(function(o){
  return o!==c&&boxXOf(o)===bx&&(o.pitState==='ENTER'||o.pitState==='BOX'||o.pitState==='LEAVE');});}
// Safe release: a moving car in the fast lane about to pass the box exit.
function laneBusy(c){var bx=boxXOf(c);return [P].concat(AI).some(function(o){
  return o!==c&&(o.pitState==='LANE'||o.pitState==='EXIT')&&o.speed>0.5&&o.x>bx-46&&o.x<bx+PIT_IN_D+2;});}
function boxCurve(c,leaving){var bx=boxXOf(c),d=PIT_IN_D;
  if(leaving){var lz=pitZAtX(bx+d);return [bx,PIT_BOX_Z,bx+d*0.45,PIT_BOX_Z,bx+d*0.55,lz,bx+d,lz];}
  var sx=c.x,sz=c.z,L=bx-sx;return [sx,sz,sx+L*0.45,sz,sx+L*0.55,PIT_BOX_Z,bx,PIT_BOX_Z];}
function curveLen(q){var L=0,pp=bezAt(q,0);for(var i=1;i<=40;i++){var np=bezAt(q,i/40);L+=Math.hypot(np.x-pp.x,np.z-pp.z);pp=np;}return L;}
function bezAt(q,t){var u=1-t,a=u*u*u,b=3*u*u*t,cc=3*u*t*t,d=t*t*t;
  var dx=3*u*u*(q[2]-q[0])+6*u*t*(q[4]-q[2])+3*t*t*(q[6]-q[4]),dz=3*u*u*(q[3]-q[1])+6*u*t*(q[5]-q[3])+3*t*t*(q[7]-q[5]);
  return {x:a*q[0]+b*q[2]+cc*q[4]+d*q[6],z:a*q[1]+b*q[3]+cc*q[5]+d*q[7],heading:Math.atan2(dx,dz)};}
// Pit-lane z of the path at a given x (the path is monotonic in x).
function pitZAtX(x){return pitPointAt(pitSFromX(x)).z;}
function carGrp(c){return c===P?playerGrp:aiGrps[c._idx];}
// Wheel change: all four corners come off outward, the new set goes on, the tyre colour flips
// while the wheels are off the car.
function pitWheels(c,tt){
  var g=carGrp(c),ud=g&&g.userData;if(!ud||!ud.wheels)return;
  function sm(a,b){var t=Math.max(0,Math.min(1,(tt-a)/(b-a)));return t*t*(3-2*t);}
  var out=sm(0.55,0.80)*(1-sm(1.30,1.58));
  for(var i=0;i<ud.wheels.length;i++)ud.wheels[i].position.y=(i%2===0?-1:1)*0.62*out;
  if(out>0.98&&!c._tyreOn){c._tyreOn=true;
    var nc=c===P?(P._pitCompound==null?P.compound:P._pitCompound):(c._nextCompound==null?c.compound:c._nextCompound);
    if(ud.setTyre)ud.setTyre(COMPOUNDS[nc].col);}
}

// Hand a car to the pit system from wherever it is: the offset from the pit road's centre is
// remembered and eased out, so the hand-over is seamless.
function enterPitRoad(c){
  var q=pitProj(c.x,c.z),pp=pitPointAt(q.s),dh=c.heading-pp.heading;
  c.pitState='LANE';c.pitS=q.s;c._pitErrX=c.x-pp.x;c._pitErrZ=c.z-pp.z;c._pitErrH=Math.atan2(Math.sin(dh),Math.cos(dh));
}
function pitMove(c,dt,isPlayer){
  c._s=c.tIdx;
  c.pitLift=c.pitLift||0;
  if(c.pitState==='LANE'||c.pitState==='EXIT'){
    var lim=PIT_LIMIT,bx=boxXOf(c);
    if(c.pitState==='LANE'&&c.pitS<PIT_S_IN){
      // Entry road: brake progressively so the car crosses the limit line at exactly the limit.
      var vline=Math.sqrt(lim*lim+2*PIT_BRAKE*(PIT_S_IN-c.pitS)*PIT_LEN);
      c._braking=c.speed>vline;c.speed=Math.min(MAX_SPD*0.62,c.speed>vline?Math.max(vline,c.speed-48*dt):Math.min(vline,c.speed+14*dt));
    } else if(c.pitState==='EXIT'&&c.pitS>=PIT_S_OUT){
      c.speed=Math.min(PIT_V[Math.min(PIT_SEGS,Math.round(c.pitS*PIT_SEGS))],c.speed+dt*14);
    } else {
      c.speed+=(lim-c.speed)*Math.min(dt*3,1);
    }
    // Double stack: while the team-mate is in the box, queue just short of it.
    var held=c.pitState==='LANE'&&boxBusy(c);
    if(held){
      c.speed=Math.min(c.speed,Math.sqrt(2*PIT_QUEUE_BRAKE*Math.max(0,bx-PIT_IN_D-1-c.x)));
      if(isPlayer&&!c._stackMsg){c._stackMsg=true;radio('Double stack — hold in the lane, crew is on the other car.',false);}
    }
    if(c.speed<0)c.speed=0;
    c.pitS+=(c.speed*dt)/PIT_LEN;
    var pp=pitPointAt(c.pitS);
    var perr=Math.max(0,1-dt*1.8);
    c._pitErrZ=(c._pitErrZ||0)*perr;c._pitErrH=(c._pitErrH||0)*perr;
    c._pitErrX=(c._pitErrX||0)*perr;
    c.x=pp.x+c._pitErrX;c.z=pp.z+c._pitErrZ;c.y=pp.y;c.heading=pp.heading+c._pitErrH;
    c.tIdx=closestWP(c.x,c.z,c.tIdx);
    if(c.pitState==='LANE'&&!held&&c.x>=bx-PIT_IN_D){
      c.pitState='ENTER';c._stackMsg=false;c._bd=0;c._v0=Math.max(c.speed,5);c._tyreOn=false;c._bq=boxCurve(c,false);c._bL=curveLen(c._bq);
      if(isPlayer) radio('Box, box — on your marks, crew is out.',false);
    }
    if(c.pitState==='EXIT'&&c.pitS>=PIT_S_OUT){
      var ej=trackProj(c.x,c.z,c.tIdx);c._merge=ej.lat>-13;
      if(c._merge){c._s=ej.s;c._lat=c._latTarget=ej.lat;c._latV=0;}
    }
    if(c.pitState==='EXIT'&&c.pitS>=0.999){
      c.pitState='NONE';c.pitLift=0;c._merge=false;
      c.tIdx=closestWP(c.x,c.z,c.tIdx);
      // Start clean: nothing left over from the drive in.
      if(isPlayer){P.vx=P._sp=P.speed;P.vy=P.yawRate=P._ax=P._ay=P.slip=0;P.steerSm=P.brkSm=0;P._pitRoad=false;}
      if(isPlayer){radio('Out clean, P'+(getPos()+1)+'. Hammer it.',false);}
      else {c._latTarget=trackProj(c.x,c.z,c.tIdx).lat;c._latV=0;c._ovTimer=0;}
    }
  } else if(c.pitState==='ENTER'||c.pitState==='LEAVE'){
    // ENTER: constant deceleration from lane speed to a stop on the marks; LEAVE: constant
    // acceleration from rest back up to the limiter. Distance is mapped onto the curve.
    var f=Math.min(1,c._bd/c._bL),v;
    if(c.pitState==='ENTER') v=Math.max(0.9,c._v0*Math.sqrt(Math.max(0,1-f)));
    else v=Math.max(1.2,PIT_LIMIT*Math.sqrt(f));
    c._bd+=v*dt;c.speed=v;
    var q=bezAt(c._bq,Math.min(1,c._bd/c._bL));
    c.x=q.x;c.z=q.z;c.y=0;c.heading=q.heading;c.tIdx=closestWP(c.x,c.z,c.tIdx);
    if(c._bd>=c._bL){
      if(c.pitState==='ENTER'){c.pitState='BOX';c.pitTimer=0;c.speed=0;c._dmgAtBox=c.damage;}
      else {c.pitState='EXIT';c.pitS=pitSFromX(boxXOf(c)+PIT_IN_D);}
    }
  } else if(c.pitState==='BOX'){
    c.speed=0;c.pitTimer=(c.pitTimer||0)+dt;
    pitWheels(c,c.pitTimer);
    var due=PIT_STOP_DUR+((c._dmgAtBox||0)>0.06?0.6+c._dmgAtBox*REPAIR_TIME:0);
    c._relGo=c.pitTimer>=due-0.4&&!laneBusy(c);
    if(c.pitTimer>=due&&c._relGo){
      pitWheels(c,99);
      if(isPlayer){P.compound=(P._pitCompound==null?P.compound:P._pitCompound);P._pitCompound=null;P.tireWear=1;P.tireTempF=0.45;P.tireTempR=0.45;P._boxWarned=false;
        if(playerGrp&&playerGrp.userData.setTyre)playerGrp.userData.setTyre(COMPOUNDS[P.compound].col);
        radio('Stationary '+c.pitTimer.toFixed(1)+'s'+((c._dmgAtBox||0)>0.06?', damage repaired':'')+' — go, go, go!',true);}
      else {c.compound=(c._nextCompound==null?c.compound:c._nextCompound);c._nextCompound=null;c._deg=0;
        var _ag=aiGrps[c._idx];if(_ag&&_ag.userData.setTyre)_ag.userData.setTyre(COMPOUNDS[c.compound].col);}
      resetDamage(c);c._dmgAtBox=0;
      c.pitsDone=(c.pitsDone||0)+1;c.pitState='LEAVE';c._bd=0;c._bq=boxCurve(c,true);c._bL=curveLen(c._bq);
    }
  }
}

// Pit crew: 2 jack men, 4 wheel-gun men (+4 tyre carriers), a release-light controller and a
// box-light rig ahead of the car. Fire suits in team colour with an accent band, full-face
// helmets with dark visors, gloved hands; gunners carry hosed wheel guns.
function buildPitCrew(col,bx,acc){
  var rec={grp:new THREE.Group(),guns:[],crouchers:[],jacks:[],lolly:null,rel:null,_busy:false,_emerge:0};
  rec.grp.position.set(bx,0,CREW_STOW_Z);
  var mSuit=new THREE.MeshStandardMaterial({color:col,roughness:0.75,metalness:0.0});
  var mAcc=new THREE.MeshStandardMaterial({color:acc==null?0xffffff:acc,roughness:0.7});
  var mDark=new THREE.MeshStandardMaterial({color:0x121418,roughness:0.85});
  var mHelm=new THREE.MeshPhysicalMaterial({color:col,roughness:0.25,clearcoat:1.0,clearcoatRoughness:0.08});
  var mVisor=new THREE.MeshPhysicalMaterial({color:0x08090c,roughness:0.05,metalness:0.6,clearcoat:1.0});
  var mGun=new THREE.MeshStandardMaterial({color:0x2a2c31,roughness:0.35,metalness:0.8});
  var mSock=new THREE.MeshStandardMaterial({color:0xc9ccd2,roughness:0.25,metalness:1.0});
  var mHose=new THREE.MeshStandardMaterial({color:0x0c0d10,roughness:0.6});
  function fig(lx,lz,withGun){
    var G=new THREE.Group(),body=new THREE.Group();G.add(body);
    function part(geo,mat,x,y,z,rx,rz){var m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx||0,0,rz||0);m.castShadow=true;body.add(m);return m;}
    [-1,1].forEach(function(s){
      part(new THREE.CylinderGeometry(0.085,0.075,0.80,10),mSuit,s*0.11,0.42,0);
      part(new THREE.BoxGeometry(0.13,0.09,0.28),mDark,s*0.11,0.045,0.05);
      // arms reach forward-down toward the car, gloves at the ends
      part(new THREE.CylinderGeometry(0.062,0.056,0.34,8),mSuit,s*0.24,1.24,0.12,1.0,s*0.15);
      part(new THREE.CylinderGeometry(0.056,0.05,0.32,8),mSuit,s*0.22,1.06,0.36,1.45,0);
      part(new THREE.SphereGeometry(0.058,8,6),mDark,s*0.21,0.99,0.52);
    });
    part(new THREE.BoxGeometry(0.36,0.22,0.24),mSuit,0,0.88,0);
    part(new THREE.CylinderGeometry(0.215,0.18,0.62,14),mSuit,0,1.16,0);
    part(new THREE.CylinderGeometry(0.218,0.205,0.09,14),mAcc,0,1.26,0);
    part(new THREE.CylinderGeometry(0.06,0.07,0.1,8),mDark,0,1.50,0);
    var hel=part(new THREE.SphereGeometry(0.155,16,12),mHelm,0,1.66,0.0);hel.scale.set(0.95,1.0,1.08);
    var vis=new THREE.Mesh(new THREE.SphereGeometry(0.158,16,8,-0.9,1.8,1.05,0.62),mVisor);vis.position.set(0,1.66,0.008);vis.scale.set(0.97,1.0,1.1);body.add(vis);
    if(withGun){
      var gun=new THREE.Group();
      var gb=new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.075,0.34,12),mGun);gb.rotation.x=Math.PI/2;gun.add(gb);
      var sk=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.12,6),mSock);sk.rotation.x=Math.PI/2;sk.position.z=0.22;gun.add(sk);
      var hd=new THREE.Mesh(new THREE.BoxGeometry(0.05,0.16,0.06),mGun);hd.position.set(0,-0.1,-0.06);gun.add(hd);
      fuse(gun,sk);gun.position.set(0,0.98,0.62);body.add(gun);rec.guns.push(sk);
      var hose=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0.95,0.45),new THREE.Vector3(0.1,0.5,0.1),new THREE.Vector3(0.15,0.04,-0.4),new THREE.Vector3(0.2,0.03,-1.4)]);
      body.add(new THREE.Mesh(new THREE.TubeGeometry(hose,16,0.025,6,false),mHose));
    }
    fuse(body);G.position.set(lx,0,lz);G.rotation.y=Math.atan2(-lx,-lz);
    G.userData.baseY=0;G.userData.bz=lz;rec.grp.add(G);return G;
  }
  // gunners kneel at each corner; tyre carriers stand just behind them
  rec.crouchers.push(fig(1.72,-1.75,true),fig(1.72,1.75,true),fig(-1.52,-1.75,true),fig(-1.52,1.75,true));
  fig(2.5,2.75,false);fig(-2.3,2.75,false);fig(2.5,-2.75,false);fig(-2.3,-2.75,false);
  rec.jacks.push(fig(3.6,0,false),fig(-3.8,0,false));
  // release-light rig just ahead of the box on the garage side: red while working, green to go
  var rig=new THREE.Group();
  rig.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,2.4,8),mDark));rig.children[0].position.y=1.2;
  var head=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.5,0.5),mDark);head.position.set(0,2.45,0);rig.add(head);
  rec.rel=new THREE.MeshStandardMaterial({color:0x220000,emissive:0xff1a1a,emissiveIntensity:2.2});
  var lamp=new THREE.Mesh(new THREE.CircleGeometry(0.16,20),rec.rel);lamp.position.set(-0.085,2.45,0);lamp.rotation.y=-Math.PI/2;rig.add(lamp);
  rig.position.set(5.0,0,2.4);rec.grp.add(rig);
  return rec;
}

var _gwt={};
function garageWallTex(cfg){
  if(_gwt[cfg.id]) return _gwt[cfg.id];
  var c=document.createElement('canvas');c.width=2048;c.height=440;var g=c.getContext('2d'),team='#'+('000000'+cfg.col.toString(16)).slice(-6),acc='#'+('000000'+cfg.acc.toString(16)).slice(-6);
  g.fillStyle='#c9ccd1';g.fillRect(0,0,2048,440);
  for(var i=0;i<8;i++){g.fillStyle=i%2?'#d5d8dc':'#bfc3c9';g.fillRect(i*256+3,96,250,344);g.fillStyle='rgba(0,0,0,0.25)';g.fillRect(i*256,96,3,344);}
  g.fillStyle=team;g.fillRect(0,0,2048,96);g.fillStyle=acc;g.fillRect(0,96,2048,9);
  for(i=0;i<3;i++){var x=[90,860,1560][i];g.fillStyle='#3a3e46';g.fillRect(x,250,330,190);for(var d=0;d<4;d++){g.fillStyle=d%2?'#4c515b':'#444953';g.fillRect(x+8,258+d*45,314,38);g.fillStyle=acc;g.fillRect(x+130,274+d*45,70,5);}
    g.fillStyle='#0b1220';g.fillRect(x+20,140,290,96);g.strokeStyle='#49c7ff';g.lineWidth=3;g.beginPath();for(d=0;d<=28;d++)g.lineTo(x+28+d*9.8,190+Math.sin(d*0.9+i)*20+Math.sin(d*2.3)*10);g.stroke();g.strokeStyle='#ffcf4d';g.beginPath();for(d=0;d<=28;d++)g.lineTo(x+28+d*9.8,205+Math.cos(d*0.6+i)*16);g.stroke();}
  _gwt[cfg.id]=new THREE.CanvasTexture(c);_gwt[cfg.id].anisotropy=8;return _gwt[cfg.id];
}
function buildGarage(cfg,bx,m){
  function pm(geo,mat,x,y,z){var me=new THREE.Mesh(geo,mat);me.position.set(x,y,z);me.castShadow=true;me.receiveShadow=true;scene.add(me);return me;}
  var W=28,D=13,H=7,gz=GARAGE_Z;
  var floor=new THREE.Mesh(new THREE.PlaneGeometry(W-0.6,D),new THREE.MeshStandardMaterial({color:0x8d9299,emissive:0x5a5d63,emissiveIntensity:0.55,roughness:0.28,metalness:0.0}));
  floor.rotation.x=-Math.PI/2;floor.position.set(bx,0.05,gz);floor.receiveShadow=true;scene.add(floor);
  var wallP=new THREE.Mesh(new THREE.PlaneGeometry(W-1,H-1.2),new THREE.MeshStandardMaterial({map:garageWallTex(cfg),emissiveMap:garageWallTex(cfg),emissive:0xffffff,emissiveIntensity:0.42,roughness:0.6}));
  wallP.position.set(bx,(H-1.2)/2+0.3,gz+D/2-0.3);wallP.rotation.y=Math.PI;scene.add(wallP);
  var lp=new THREE.MeshStandardMaterial({color:0xffffff,emissive:0xf4f7ff,emissiveIntensity:1.6});
  for(var li=0;li<3;li++){var pnl=new THREE.Mesh(new THREE.PlaneGeometry(W-6,0.9),lp);pnl.rotation.x=Math.PI/2;pnl.position.set(bx,H-0.02,gz-D/2+2.5+li*4);scene.add(pnl);}
  var boxPaint=new THREE.Mesh(new THREE.PlaneGeometry(6.8,4.8),new THREE.MeshStandardMaterial({color:cfg.col,roughness:0.7,transparent:true,opacity:0.55,depthWrite:false}));
  boxPaint.rotation.x=-Math.PI/2;boxPaint.position.set(bx,0.062,PIT_BOX_Z);scene.add(boxPaint);
  pm(new THREE.BoxGeometry(W,H,0.5),m.conc,bx,H/2,gz+D/2);
  pm(new THREE.BoxGeometry(0.5,H,D),m.conc,bx-W/2,H/2,gz);
  pm(new THREE.BoxGeometry(0.5,H,D),m.conc,bx+W/2,H/2,gz);
  pm(new THREE.BoxGeometry(W+1.5,0.5,D+3),m.roof,bx,H+0.25,gz-1.5);
  var fas=new THREE.MeshStandardMaterial({color:cfg.col,emissive:cfg.col,emissiveIntensity:0.16,roughness:0.5});
  pm(new THREE.BoxGeometry(W-2,1.7,0.4),fas,bx,H-0.5,gz-D/2+0.2);
  for(var s=0;s<2;s++)for(var u=0;u<3;u++) pm(new THREE.CylinderGeometry(0.5,0.5,0.34,16),m.tyre,bx-W/2+2.2+s*1.2,0.2+u*0.36,gz+2.4);
  pm(new THREE.BoxGeometry(1.5,1.0,0.9),m.metal,bx+W/2-2.6,0.6,gz+1.5);
  var bxw=3.4,bzd=2.4,bw=0.16;
  pm(new THREE.BoxGeometry(bxw*2,0.05,bw),m.line,bx,0.07,PIT_BOX_Z-bzd);
  pm(new THREE.BoxGeometry(bxw*2,0.05,bw),m.line,bx,0.07,PIT_BOX_Z+bzd);
  pm(new THREE.BoxGeometry(bw,0.05,bzd*2),m.line,bx-bxw,0.07,PIT_BOX_Z);
  pm(new THREE.BoxGeometry(bw,0.05,bzd*2),m.line,bx+bxw,0.07,PIT_BOX_Z);
  var nMat=new THREE.MeshBasicMaterial({map:numTex(cfg.num,'#111','#fff'),transparent:true});
  var npl=new THREE.Mesh(new THREE.PlaneGeometry(2.0,2.0),nMat);npl.rotation.x=-Math.PI/2;npl.position.set(bx,0.075,PIT_BOX_Z+bzd-1.4);scene.add(npl);
  var red=new THREE.MeshStandardMaterial({color:0xb71c1c,roughness:0.5,metalness:0.3});
  var blk=new THREE.MeshStandardMaterial({color:0x16181c,roughness:0.6,metalness:0.4});
  pm(new THREE.BoxGeometry(2.4,1.6,0.9),red,bx-W/2+3.4,0.85,gz+1.0);
  for(var dr=0;dr<3;dr++) pm(new THREE.BoxGeometry(2.2,0.07,0.92),blk,bx-W/2+3.4,0.55+dr*0.42,gz+1.0);
  pm(new THREE.BoxGeometry(1.3,2.6,1.0),blk,bx+W/2-2.4,1.3,gz+1.6);
  pm(new THREE.BoxGeometry(0.9,0.5,0.06),m.screen,bx+W/2-2.4,1.95,gz+1.6-0.52);
  for(var s2=0;s2<2;s2++)for(var u2=0;u2<3;u2++) pm(new THREE.CylinderGeometry(0.5,0.5,0.34,16),m.tyre,bx+W/2-2.4-s2*1.2,0.2+u2*0.36,gz+3.0);
  var ban=new THREE.Mesh(new THREE.PlaneGeometry(W-3,1.2),new THREE.MeshStandardMaterial({color:cfg.col,emissive:cfg.col,emissiveIntensity:0.12,roughness:0.6,side:THREE.DoubleSide}));
  ban.position.set(bx,H-2.0,gz-D/2+0.05);ban.rotation.y=Math.PI;scene.add(ban);
  pm(new THREE.BoxGeometry(W-4,0.12,0.6),new THREE.MeshStandardMaterial({color:0xcfe0ff,emissive:0xbcd2ff,emissiveIntensity:1.2,roughness:0.4}),bx,H-0.4,gz);
  var drv=TEAM_DRIVERS[cfg.id]||['',''];
  for(var nbI=0;nbI<2;nbI++){
    var nb=new THREE.Mesh(new THREE.PlaneGeometry(W*0.42,1.0),new THREE.MeshBasicMaterial({map:nameTex(drv[nbI]||'',cfg.col),transparent:true}));
    nb.position.set(bx+(nbI===0?-1:1)*W*0.24,H-0.55,gz-D/2-0.1);nb.rotation.y=Math.PI;scene.add(nb);
  }
  // Garage interior life: a parked show car, idle mechanics, extra glowing screens and a
  // team-colour ceiling strip so the bays read busy instead of empty. The show car sits on
  // the +x side, clear of the crew stow corridor around bx (crew slide spans bx±3.7).
  var show=cfg.id==='RBR'?rbCar(cfg.num,false,null):buildCar(cfg.col,cfg.acc,cfg.num,gameEnvMap(),false,null,null,cfg.id);show.userData.showCar=1;if(cfg.id==='RBR') rbShow=show;
  show.position.set(bx+5.5,RIDE_H,gz+1);show.rotation.y=Math.PI/2;
  show.traverse(function(o){o.castShadow=false;});scene.add(show);
  [[bx+5.5,gz-3.6,0.3],[bx-7.6,gz+1.8,2.6],[bx-4.8,gz-2.2,-2.2]].forEach(function(mp){
    var mech=pitPerson(cfg.col,false);
    mech.grp.position.set(mp[0],0,mp[1]);mech.grp.rotation.y=mp[2];scene.add(mech.grp);
    idleFolk.push({head:mech.head,grp:mech.grp,mode:'stand',ph:Math.random()*6.28,baseRot:mp[2]});
  });
  pm(new THREE.BoxGeometry(1.8,1.0,0.1),m.screen,bx-8,2.8,gz+D/2-0.4);
  pm(new THREE.BoxGeometry(1.8,1.0,0.1),m.screen,bx+8.6,2.8,gz+D/2-0.4);
  pm(new THREE.BoxGeometry(1.2,1.5,0.7),m.metal,bx-2.6,0.75,gz-1.8);
  pm(new THREE.BoxGeometry(1.05,0.6,0.07),m.screen,bx-2.6,1.65,gz-1.8-0.32);
  var glow=new THREE.MeshStandardMaterial({color:cfg.col,emissive:cfg.col,emissiveIntensity:0.5,roughness:0.5});
  pm(new THREE.BoxGeometry(W-6,0.15,1.2),glow,bx,H-0.25,gz+2.5);
}

// Bake a figure's parts into one vertex-coloured mesh: a whole crew then costs a handful of draws.
var _fuseMat=null;
function fuse(g,skip){
  if(!_fuseMat){_fuseMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.68});_fuseMat.userData.cm=1;}
  var pos=[],nor=[],col=[],v=new THREE.Vector3(),nm=new THREE.Matrix3();
  g.children.slice().forEach(function(o){
    if(!o.isMesh||o===skip) return;o.updateMatrix();nm.getNormalMatrix(o.matrix);
    var ge=o.geometry.index?o.geometry.toNonIndexed():o.geometry,a=ge.attributes.position,b=ge.attributes.normal,c=o.material.color.clone().convertSRGBToLinear();
    for(var i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(o.matrix);pos.push(v.x,v.y,v.z);v.fromBufferAttribute(b,i).applyMatrix3(nm).normalize();nor.push(v.x,v.y,v.z);col.push(c.r,c.g,c.b);}
    g.remove(o);});
  var G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));G.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));G.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  var m=new THREE.Mesh(G,_fuseMat);m.castShadow=m.receiveShadow=true;g.add(m);return m;
}
function pitPerson(col,seated){
  var G=new THREE.Group();
  var suit=new THREE.MeshStandardMaterial({color:col,roughness:0.6,metalness:0.05});
  var dark=new THREE.MeshStandardMaterial({color:0x14171c,roughness:0.85});
  var skin=new THREE.MeshStandardMaterial({color:0xd9b18c,roughness:0.85});
  var hs=new THREE.MeshStandardMaterial({color:0x101216,roughness:0.5,metalness:0.3});
  function p(geo,mat,x,y,z,rx){var me=new THREE.Mesh(geo,mat);me.position.set(x,y,z);if(rx)me.rotation.x=rx;me.castShadow=true;G.add(me);return me;}
  var hipY=seated?0.5:0.0;
  p(new THREE.CylinderGeometry(0.2,0.16,0.58,8),suit,0,hipY+1.12,0);
  p(new THREE.BoxGeometry(0.3,0.3,0.2),dark,0,hipY+0.78,0);
  if(seated){
    p(new THREE.BoxGeometry(0.13,0.12,0.5),dark,-0.1,hipY+0.6,0.26,-1.2);
    p(new THREE.BoxGeometry(0.13,0.12,0.5),dark,0.1,hipY+0.6,0.26,-1.2);
  } else {
    p(new THREE.CylinderGeometry(0.07,0.07,0.62,6),dark,-0.1,0.45,0);
    p(new THREE.CylinderGeometry(0.07,0.07,0.62,6),dark,0.1,0.45,0);
  }
  p(new THREE.SphereGeometry(0.085,8,6),suit,-0.19,hipY+1.36,0);p(new THREE.SphereGeometry(0.085,8,6),suit,0.19,hipY+1.36,0);p(new THREE.CylinderGeometry(0.05,0.06,0.12,8),skin,0,hipY+1.43,0);
  if(!seated){p(new THREE.BoxGeometry(0.11,0.08,0.26),hs,-0.1,0.12,0.05);p(new THREE.BoxGeometry(0.11,0.08,0.26),hs,0.1,0.12,0.05);}
  var ar=seated?-1.1:0.2;
  [-0.23,0.23].forEach(function(x){p(new THREE.CylinderGeometry(0.052,0.045,0.52,7),suit,x,hipY+1.10,seated?0.18:0.03,ar);p(new THREE.SphereGeometry(0.048,7,5),skin,x,hipY+(seated?0.98:0.83),seated?0.42:-0.02);});
  var head=new THREE.Group();head.position.y=hipY+1.58;
  function h(geo,mat,x,y,z){var me=new THREE.Mesh(geo,mat);me.position.set(x,y,z);head.add(me);return me;}
  h(new THREE.SphereGeometry(0.115,12,9),skin,0,0,0.01).scale.set(0.88,1.12,0.98);h(new THREE.SphereGeometry(0.122,12,6,0,6.3,0,1.45),suit,0,0.025,0);h(new THREE.CylinderGeometry(0.075,0.075,0.012,10),suit,0,0.045,0.11);
  h(new THREE.TorusGeometry(0.125,0.012,6,16,3.14),hs,0,0.01,0);[-0.115,0.115].forEach(function(x){h(new THREE.CylinderGeometry(0.045,0.045,0.03,10),hs,x,0,0).rotation.z=1.57;});
  fuse(head);fuse(G);G.add(head);
  return {grp:G,head:head};
}

var _psm=null;
function pitScreenMat(){
  if(_psm) return _psm;var c=document.createElement('canvas');c.width=512;c.height=64;var g=c.getContext('2d');g.fillStyle='#070c16';g.fillRect(0,0,512,64);
  for(var k=0;k<4;k++){g.fillStyle='#0e1a2e';g.fillRect(k*128+4,4,120,56);for(var r=0;r<5;r++){g.fillStyle=['#46d27a','#ffcf4d','#49c7ff','#ff5a5a','#e8edf5'][(r+k)%5];g.fillRect(k*128+10,10+r*10,20+((r*37+k*23)%70),4);}}
  var t=new THREE.CanvasTexture(c);_psm=new THREE.MeshStandardMaterial({map:t,emissiveMap:t,emissive:0xffffff,emissiveIntensity:1.0,roughness:0.3});return _psm;
}
function buildPitWallStand(cfg,bx){
  var gz=PIT_Z-PIT_W*0.5-2.6;
  var topY=1.5,segW=BOX_SP*0.82,half=segW/2;
  var body=new THREE.MeshStandardMaterial({color:0x16181d,roughness:0.6,metalness:0.3});
  var trim=new THREE.MeshStandardMaterial({color:cfg.col,emissive:cfg.col,emissiveIntensity:0.12,roughness:0.5});
  var scr=pitScreenMat();
  function m(geo,mat,x,y,z){var me=new THREE.Mesh(geo,mat);me.position.set(x,y,z);me.castShadow=true;me.receiveShadow=true;scene.add(me);return me;}
  m(new THREE.BoxGeometry(segW,0.18,3.0),body,bx,topY,gz);
  [-half+0.4,half-0.4].forEach(function(lx){m(new THREE.BoxGeometry(0.3,topY,0.3),body,bx+lx,topY*0.5,gz+1.2);});
  m(new THREE.BoxGeometry(segW,0.9,1.0),body,bx,topY+0.55,gz-0.9);
  m(new THREE.BoxGeometry(segW,0.14,0.06),trim,bx,topY+0.95,gz-1.4);
  var nMon=3;for(var mi=0;mi<nMon;mi++){
    var sm=m(new THREE.BoxGeometry(segW/nMon-0.2,0.7,0.07),body,bx-half+segW/nMon*(mi+0.5),topY+1.4,gz-1.34);sm.rotation.x=-0.18;
    sm=m(new THREE.PlaneGeometry(segW/nMon-0.3,0.6),scr,bx-half+segW/nMon*(mi+0.5),topY+1.4,gz-1.3);sm.rotation.x=-0.18;
  }
  m(new THREE.BoxGeometry(segW+0.6,0.1,3.4),body,bx,topY+2.5,gz);
  m(new THREE.BoxGeometry(segW+0.6,0.12,0.12),trim,bx,topY+2.5,gz-1.7);
  [-half,half].forEach(function(lx){m(new THREE.BoxGeometry(0.12,1.0,0.12),body,bx+lx,topY+2.0,gz-1.6);});
  [-segW*0.22,segW*0.22].forEach(function(ox){
    var pn=pitPerson(cfg.col,true);
    pn.grp.position.set(bx+ox,topY+0.18,gz+0.4);pn.grp.rotation.y=Math.PI;scene.add(pn.grp);
    idleFolk.push({head:pn.head,mode:'type',ph:Math.random()*6.28});
  });
}

function animateStop(cr,tt,go){
  var working=tt>=0.45&&tt<PIT_STOP_DUR-0.35;
  var jacked=tt>=0.35&&tt<PIT_STOP_DUR-0.3;
  var k;
  // Wheel crews wait a step back from the box while the car arrives, then dive in.
  for(k=0;k<cr.crouchers.length;k++){
    var fg=cr.crouchers[k],ty=working?-0.22:0,bz=fg.userData.bz,tz=tt>=0?bz:bz*1.75;
    fg.position.y+=(ty-fg.position.y)*0.3;fg.position.z+=(tz-fg.position.z)*0.25;
  }
  for(k=0;k<cr.guns.length;k++) if(working) cr.guns[k].rotation.y+=0.6;
  for(k=0;k<cr.jacks.length;k++){var jr=jacked?0.5:0;cr.jacks[k].rotation.x+=(jr-cr.jacks[k].rotation.x)*0.3;}
  if(cr.rel) cr.rel.emissive.setRGB(go?0.05:1.0,go?1.0:0.06,go?0.25:0.06);
}
function idleCrew(cr,clock){
  for(var i=0;i<cr.crouchers.length;i++) cr.crouchers[i].position.y=Math.sin(clock*1.6+i*1.3)*0.03;
  if(cr.rel) cr.rel.emissive.setRGB(1.0,0.06,0.06);
  for(var j=0;j<cr.jacks.length;j++) cr.jacks[j].rotation.x+=(0-cr.jacks[j].rotation.x)*0.1;
}
function updatePits(dt){
  pitClock+=dt;
  var id;for(id in teamCrew) teamCrew[id]._busy=false;
  var cars=[P].concat(AI),i;
  for(i=0;i<cars.length;i++){
    var c=cars[i];if(!inPit(c))continue;
    var cr=teamCrew[c.team];if(!cr)continue;
    var dApproach=boxXOf(c)-c.x;
    var ready=(c.pitState==='ENTER'||c.pitState==='BOX'||c.pitState==='LEAVE')||
              (c.pitState==='LANE'&&dApproach>-4&&dApproach<45);
    if(!ready)continue;
    cr._busy=true;
    if(c.pitState==='BOX'){
      animateStop(cr,c.pitTimer,c._relGo);
      c.pitLift=(c.pitTimer>0.45&&c.pitTimer<PIT_STOP_DUR-0.35)?0.26:0;
      if(c===P&&c.pitTimer>0.5&&c.pitTimer<2.0){c._gunT=(c._gunT||0)-dt;if(c._gunT<=0){_fireWheelGun();c._gunT=0.13;}}
    } else {animateStop(cr,-1);c.pitLift=0;}
  }
  for(id in teamCrew){
    var cr2=teamCrew[id];
    cr2._emerge+=((cr2._busy?1:0)-cr2._emerge)*Math.min(dt*4,1);
    cr2.grp.position.z=CREW_STOW_Z+(PIT_BOX_Z-CREW_STOW_Z)*cr2._emerge;
    if(cr2._busy)continue;
    idleCrew(cr2,pitClock);
  }
  for(var fi=0;fi<idleFolk.length;fi++){
    var fk=idleFolk[fi];
    if(fk.mode==='type'){fk.head.rotation.x=Math.sin(pitClock*1.3+fk.ph)*0.12;fk.head.rotation.y=Math.sin(pitClock*0.5+fk.ph)*0.18;}
    else{
      fk.head.rotation.y=Math.sin(pitClock*0.6+fk.ph)*0.4;
      fk.head.rotation.x=Math.sin(pitClock*0.9+fk.ph*1.7)*0.12;
      if(fk.grp){
        fk.grp.position.y=Math.abs(Math.sin(pitClock*1.4+fk.ph))*0.03;
        fk.grp.rotation.z=Math.sin(pitClock*0.8+fk.ph)*0.05;
        fk.grp.rotation.y=(fk.baseRot||0)+Math.sin(pitClock*0.3+fk.ph)*0.28;
      }
    }
  }
}

if(!gameCanvas||typeof THREE==='undefined') return;
var renderer=new THREE.WebGLRenderer({canvas:gameCanvas,antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.NoToneMapping;
renderer.toneMappingExposure=1.0;
var scene=new THREE.Scene();
scene.background=null;
var NEON_RED=0xFF3B4E, NEON_AMBER=0xFFB347, NEON_CYAN=0x22D3EE, NEON_MAG=0xE94FD8;
var WARM_SIGN=0xFFE2B0, TOKYO_VIOLET=0x8B7BFF;
var NEON_CYCLE=[NEON_CYAN,WARM_SIGN,NEON_MAG,NEON_AMBER,NEON_RED];
// Night lighting. The circuit is lit by a ring of floodlight masts, far too many to be real lights, so
// their pattern is baked once into a map of the world that every lit surface reads: alpha is how much
// floodlight arrives there, rgb is coloured spill from shops and signs. One overhead light casts the
// shadows. Only shaders with fog (the game scene) are touched, so the dashboard's studio car is not.
var SUN_DIR=new THREE.Vector3(-0.34,0.88,-0.33).normalize(),MOON_DIR=new THREE.Vector3(0.66,0.36,-0.52).normalize();
var LAMP_H=11.4,LAMPS=[],SPILL=[],LSTEP=14;
var NB=[-760,-240,1560,1120];
function sharedTex(w,h){var t=new THREE.DataTexture(new Uint8Array(w*h*4),w,h,THREE.RGBAFormat);t.minFilter=t.magFilter=THREE.LinearFilter;t.clone=function(){return t;};return t;}
var nightTex=sharedTex(1040,748),lampTex=sharedTex(2080,1494);
(function(){
  var C=THREE.ShaderChunk,U={nMap:{value:nightTex},nLamp:{value:lampTex}};
  ['standard','physical','phong','lambert'].forEach(function(k){for(var u in U)THREE.ShaderLib[k].uniforms[u]=U[u];});
  function sub(k,a,b){if(C[k].indexOf(a)<0) console.warn('night: '+k);C[k]=C[k].replace(a,b);}
  C.lights_pars_begin='#ifdef USE_FOG\nuniform sampler2D nMap,nLamp;vec4 gN=vec4(0.,0.,0.,1.);vec3 gW=vec3(0.);\n'+
    'const vec4 NB=vec4('+NB.map(function(v,i){return (i<2?v:1/v).toFixed(8);}).join(',')+');\n'+
    'void nightAt(vec3 vp){gW=cameraPosition+(vec4(vp,0.)*viewMatrix).xyz;gN=texture2D(nMap,(gW.xz-NB.xy)*NB.zw);gN.a*=exp(-max(0.,gW.y-7.)*.085);gN.rgb*=exp(-max(0.,gW.y-3.5)*.13);}\n#endif\n'+C.lights_pars_begin;
  sub('lights_pars_begin','directLight.color = directionalLight.color;','directLight.color = directionalLight.color;\n#ifdef USE_FOG\ndirectLight.color*=gN.a;\n#endif');
  sub('lights_fragment_begin','IncidentLight directLight;','IncidentLight directLight;\n#ifdef USE_FOG\nnightAt(geometry.position);\n#endif');
  sub('lights_fragment_begin','irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometry );',
    '#ifdef USE_FOG\nirradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometry )*(.09+.91*gN.a)+gN.rgb*5.5;\n#else\nirradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometry );\n#endif');
  // Reflections follow the light too, and clear-coated paint sees the lamps it is actually passing.
  C.lights_fragment_maps+=['','#if defined(USE_FOG)&&defined(USE_ENVMAP)&&defined(RE_IndirectSpecular)',
    'float nEnv=.22+.78*gN.a;radiance*=nEnv;','#if defined(RE_IndirectDiffuse)&&defined(STANDARD)&&defined(ENVMAP_TYPE_CUBE_UV)','iblIrradiance*=nEnv;','#endif',
    '#ifdef CLEARCOAT','clearcoatRadiance*=nEnv;',
    '{vec3 wr=inverseTransformDirection(reflect(-geometry.viewDir,geometry.clearcoatNormal),viewMatrix);if(wr.y>.10){vec2 hp=gW.xz+wr.xz*('+LAMP_H.toFixed(1)+'-gW.y)/wr.y;',
    'float lp=texture2D(nLamp,(hp-NB.xy)*NB.zw).r;clearcoatRadiance+=vec3(1.,.96,.88)*lp*7.*smoothstep(.10,.22,wr.y)*(1.-material.clearcoatRoughness);}}','#endif','#endif'].join('\n');
})();
scene.fog=new THREE.FogExp2(0xb59a94,0.0011);
var gameCam=new THREE.PerspectiveCamera(72,1,0.1,4200);
scene.add(gameCam);

// Frame pipeline: scene -> 4x MSAA half-float buffer -> soft bloom -> one grading pass that does
// exposure, ACES, sRGB, vignette and dither together. Everything before the grade stays linear HDR.
var bloomPass=null,sceneRT=null,gradeMat=null,gradeScene=null,gradeCam=null;
try{
  if(renderer.capabilities.isWebGL2&&THREE.UnrealBloomPass){
    sceneRT=new THREE.WebGLMultisampleRenderTarget(16,16,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
    sceneRT.samples=4;
    bloomPass=new THREE.UnrealBloomPass(new THREE.Vector2(256,256),0.30,0.62,1.15);
    // One bad pixel (a sliver triangle with no normal) would otherwise spread through the whole blur.
    var hp=bloomPass.materialHighPassFilter,hf=hp.fragmentShader;hp.fragmentShader=hf.replace(/vec4 texel = texture2D\( ?tDiffuse, vUv ?\);/,'vec4 texel=texture2D(tDiffuse,vUv);if(any(isnan(texel))||any(isinf(texel)))texel=vec4(0.);texel=min(texel,vec4(40.));');
    if(hp.fragmentShader===hf) console.warn('bloom: high pass shader changed');
    [bloomPass.renderTargetBright].concat(bloomPass.renderTargetsHorizontal,bloomPass.renderTargetsVertical).forEach(function(t){t.texture.type=THREE.HalfFloatType;});
    gradeMat=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{t:{value:null},bl:{value:null},bk:{value:0},ex:{value:1},sat:{value:1.08},vig:{value:0.30}},
      vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:['uniform sampler2D t,bl;uniform float ex,sat,vig,bk;varying vec2 u;',
        'vec3 fit(vec3 v){vec3 a=v*(v+0.0245786)-0.000090537;vec3 b=v*(0.983729*v+0.4329510)+0.238081;return a/b;}',
        'vec3 aces(vec3 c){const mat3 A=mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777);',
        'const mat3 B=mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602);return clamp(B*fit(A*c),0.,1.);}',
        'float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
        'void main(){vec3 c=max(texture2D(t,u).rgb,0.);if(bk>0.)c+=max(texture2D(bl,u).rgb,0.);c*=ex;float d=distance(u,vec2(0.5));c*=1.-vig*smoothstep(0.35,0.85,d);',
        'float l=dot(c,vec3(0.2126,0.7152,0.0722));c=max(mix(vec3(l),c,sat),0.);c=aces(c/0.6);',
        'c=mix(c*12.92,1.055*pow(max(c,vec3(0.0031308)),vec3(0.41666))-0.055,step(0.0031308,c));',
        'gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-0.5)/255.,1.);}'].join('')});
    gradeScene=new THREE.Scene();gradeCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    var _gq=new THREE.Mesh(new THREE.PlaneGeometry(2,2),gradeMat);_gq.frustumCulled=false;gradeScene.add(_gq);
  }
}catch(e){sceneRT=null;}
if(!sceneRT) renderer.toneMapping=THREE.ACESFilmicToneMapping;
// Same passes as UnrealBloomPass.render minus its last step: blending back into the multisampled
// scene buffer would force a second full resolve, so the grade pass adds the glow instead.
function renderBloom(){
  var b=bloomPass,q=b.fsQuad,B=THREE.UnrealBloomPass,src=b.renderTargetBright;
  function go(m,t){q.material=m;renderer.setRenderTarget(t);renderer.clear();q.render(renderer);}
  b.highPassUniforms.tDiffuse.value=sceneRT.texture;b.highPassUniforms.luminosityThreshold.value=b.threshold;go(b.materialHighPassFilter,src);
  for(var i=0;i<b.nMips;i++){var u=b.separableBlurMaterials[i].uniforms;
    u.colorTexture.value=src.texture;u.direction.value=B.BlurDirectionX;go(b.separableBlurMaterials[i],b.renderTargetsHorizontal[i]);
    u.colorTexture.value=b.renderTargetsHorizontal[i].texture;u.direction.value=B.BlurDirectionY;go(b.separableBlurMaterials[i],b.renderTargetsVertical[i]);src=b.renderTargetsVertical[i];}
  var c=b.compositeMaterial.uniforms;c.bloomStrength.value=b.strength;c.bloomRadius.value=b.radius;c.bloomTintColors.value=b.bloomTintColors;go(b.compositeMaterial,b.renderTargetsHorizontal[0]);
}
function renderFrame(){
  if(!sceneRT){renderer.render(scene,gameCam);return;}
  if(wetU.uWet.value){var _d=gameCam.getWorldDirection(new THREE.Vector3());wetU.uGl.value=bloomPass.renderTargetsHorizontal[0].texture;wetU.uRs.value.set(sceneRT.width,sceneRT.height);
    wetU.uHz.value=0.5-0.5*Math.tan(Math.asin(_d.y))/Math.tan(gameCam.fov*Math.PI/360);}
  renderer.setRenderTarget(sceneRT);renderer.clear();renderer.render(scene,gameCam);
  if(quality.bloom) renderBloom();
  gradeMat.uniforms.bl.value=quality.bloom?bloomPass.renderTargetsHorizontal[0].texture:null;gradeMat.uniforms.bk.value=quality.bloom?1:0;
  renderer.setRenderTarget(null);
  gradeMat.uniforms.t.value=sceneRT.texture;gradeMat.uniforms.ex.value=renderer.toneMappingExposure;
  renderer.render(gradeScene,gradeCam);
}

// Adaptive quality: hold 60 fps by trimming resolution to 1x, then shadows and crowd, then resolution
// again. Steady frames win it back; a step up that fails makes the next attempt wait twice as long.
var quality={scale:Math.min(window.devicePixelRatio||1,1.5),max:Math.min(window.devicePixelRatio||1,1.5),bloom:true,crowd:1,avg:16,t:0,wait:5000,up:false};
function resizeCam(){
  var W=gameCanvas.clientWidth||900,CH=gameCanvas.clientHeight||600;
  renderer.setPixelRatio(quality.scale);renderer.setSize(W,CH,false);
  if(sceneRT){var pw=Math.max(2,Math.floor(W*quality.scale)),ph=Math.max(2,Math.floor(CH*quality.scale));sceneRT.setSize(pw,ph);bloomPass.setSize(pw>>2<<1,ph>>2<<1);}
  gameCam.aspect=W/CH;gameCam.updateProjectionMatrix();
}
function tuneQuality(ms){
  if(ms>200) return;
  quality.avg+=(ms-quality.avg)*0.04;quality.t+=ms;
  if(quality.t<1600) return;
  var q=quality;
  if(q.avg>19.5){
    if(q.up){q.wait=Math.min(80000,q.wait*2);q.up=false;}
    q.t=0;q.avg=17;
    if(q.scale>1.01){q.scale=Math.max(1,q.scale-0.15);resizeCam();}
    else if(sun.shadow.mapSize.x>2048){sun.shadow.mapSize.set(2048,2048);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}}
    else if(q.crowd>0.5) setCrowdDensity(0.5);
    else if(q.scale>0.72){q.scale=Math.max(0.7,q.scale-0.15);resizeCam();}
  } else if(q.avg<17.8&&q.t>q.wait){
    q.t=0;q.up=true;
    if(q.scale<Math.min(1,q.max)){q.scale=Math.min(1,q.max,q.scale+0.15);resizeCam();}
    else if(q.crowd<1) setCrowdDensity(1);
    else if(q.scale<q.max){q.scale=Math.min(q.max,q.scale+0.15);resizeCam();}
  }
}
window.addEventListener('resize',resizeCam);resizeCam();

// One overhead floodlight casts the shadows; its strength at each spot comes from the night map. Sky and
// bounced light come from the baked probe on hero materials plus this hemisphere on everything else.
var hemi=new THREE.HemisphereLight(0xd6def2,0x8c8a88,0.8);scene.add(hemi);
var sun=new THREE.DirectionalLight(0xfff2e0,2.4);
sun.castShadow=true;sun.shadow.mapSize.set(3072,3072);
sun.shadow.camera.near=10;sun.shadow.camera.far=620;
sun.shadow.bias=-0.00012;sun.shadow.normalBias=0.035;sun.shadow.radius=1.6;
var SHADOW_R=80;
(function(c){c.left=c.bottom=-SHADOW_R;c.right=c.top=SHADOW_R;c.updateProjectionMatrix();})(sun.shadow.camera);
scene.add(sun);scene.add(sun.target);
// The shadow box rides just ahead of the camera, snapped to whole shadow texels so edges never crawl.
var _sx=new THREE.Vector3(0,1,0).cross(SUN_DIR).normalize(),_sy=new THREE.Vector3().crossVectors(SUN_DIR,_sx);
function followSun(){
  var d=new THREE.Vector3();gameCam.getWorldDirection(d);d.y=0;d.normalize();
  var c=gameCam.position.clone().addScaledVector(d,SHADOW_R*0.62),tx=2*SHADOW_R/sun.shadow.mapSize.x;
  var a=Math.round(c.dot(_sx)/tx)*tx,b=Math.round(c.dot(_sy)/tx)*tx,e=c.dot(SUN_DIR);
  sun.target.position.set(0,0,0).addScaledVector(_sx,a).addScaledVector(_sy,b).addScaledVector(SUN_DIR,e);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR,340);
  sun.target.updateMatrixWorld();
}

// One sky: the same shader is baked to the dome texture and lights the reflection probe.
var SKY_GLSL=['uniform vec3 zen,hor,glow,sunc;uniform vec3 sd;uniform float cloud,disc;',
  'float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
  'float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}',
  'float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}',
  'vec3 sky(vec3 d){float y=max(d.y,0.);vec2 az=normalize(d.xz+1e-5);float gl=.55+.9*ns(az*2.3+7.);',
  'vec3 c=zen+(hor-zen)*exp(-y*3.2)+glow*gl*exp(-y*11.);',
  'float s=max(dot(d,sd),0.);vec3 mu=normalize(cross(sd,vec3(0,1,0))),mv=cross(mu,sd);vec2 mp=vec2(dot(d,mu),dot(d,mv))/.021;float r=length(mp);',
  'float moon=smoothstep(1.,.93,r)*step(0.,dot(d,sd))*(.62+.55*fb(mp*1.7+4.));',
  'vec2 g=vec2(atan(d.z,d.x)*95.,asin(clamp(d.y,-1.,1.))*150.),gi=floor(g),gf=fract(g)-.5;float h=hs(gi+3.);vec2 o=(vec2(hs(gi+11.),hs(gi+29.))-.5)*.6;',
  'float st=step(.972,h)*smoothstep(.16,0.,length(gf-o))*(.25+hs(gi+51.))*smoothstep(.10,.45,d.y);',
  'c+=sunc*(moon*2.6+(pow(s,900.)*.22+pow(s,60.)*.035)*step(r,400.))*disc+vec3(.75,.85,1.)*st*.55*(1.-cloud);',
  'vec2 q=d.xz/(d.y+.16);float n=fb(q*vec2(.55,1.25)+3.);float m=smoothstep(.62-cloud*.34,.95-cloud*.22,n)*smoothstep(.015,.16,d.y);',
  'vec3 cc=hor*(.55+.75*n)*(.5+.8*exp(-y*2.6))+glow*.35*exp(-y*4.)+sunc*pow(s,12.)*.05*disc;return mix(c,cc,m*mix(.6,.95,cloud));}'].join('\n');
var skyU={zen:{value:new THREE.Color()},hor:{value:new THREE.Color()},glow:{value:new THREE.Color()},sunc:{value:new THREE.Color()},sd:{value:MOON_DIR},cloud:{value:0.35},disc:{value:1}};
var skyRT=null,skyDome=null,_skyScene=null;
function bakeSky(){
  if(!skyRT){
    skyRT=new THREE.WebGLRenderTarget(4096,1024,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false});
    skyRT.texture.wrapS=THREE.RepeatWrapping;
    _skyScene=new THREE.Scene();
    var q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({uniforms:skyU,depthTest:false,
      vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:SKY_GLSL+'\nvarying vec2 u;void main(){float a=(u.x-.5)*6.2831853,e=u.y*1.5707963;gl_FragColor=vec4(sky(vec3(cos(a)*cos(e),sin(e),sin(a)*cos(e))),1.);}'}));
    q.frustumCulled=false;_skyScene.add(q);
    skyDome=new THREE.Mesh(new THREE.SphereGeometry(3600,48,24),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{t:{value:skyRT.texture}},
      vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform sampler2D t;varying vec3 d;void main(){vec3 n=normalize(d);gl_FragColor=vec4(texture2D(t,vec2(atan(n.z,n.x)/6.2831853+.5,clamp(asin(n.y)/1.5707963,.002,.998))).rgb,1.);}'}));
    skyDome.frustumCulled=false;skyDome.renderOrder=-10;scene.add(skyDome);
  }
  renderer.setRenderTarget(skyRT);renderer.render(_skyScene,gradeCam||new THREE.OrthographicCamera(-1,1,1,-1,0,1));renderer.setRenderTarget(null);
}

var roadMat=null,pitRoadMat=null;
var standAnchors=[];
var fanWalk=[],fanBody=null,_fanDummy=new THREE.Object3D();
var staffWalk=[],staffBody=null,fanFlags=[];
var marshals=[],skyObjs=[];
// Shared instanced-people updater: 'walk' ping-pongs a line, 'mill' orbits a point,
// 'stand' idles in place with a slow sway. Used by both fan and staff meshes.
function _updateFolk(arr,bodyIM,t,dt){
  for(var i=0;i<arr.length;i++){
    var w=arr[i],fx,fy,fz,fa;
    if(w.kind==='walk'){
      w.t+=w.spd*w.dir*dt;
      if(w.t>1){w.t=1;w.dir=-1;}else if(w.t<0){w.t=0;w.dir=1;}
      fx=w.x0+w.dx*w.len*w.t;fz=w.z0+w.dz*w.len*w.t;
      fa=Math.atan2(w.dx*w.dir,w.dz*w.dir);
      fy=w.y;
    } else if(w.kind==='stand'){
      fx=w.x;fz=w.z;
      fa=w.ry+Math.sin(t*0.6+w.ph)*0.35;
      fy=w.y;
    } else {
      w.a+=w.va*dt;
      fx=w.cx+Math.cos(w.a)*w.r;fz=w.cz+Math.sin(w.a)*w.r;
      fa=-w.a;
      fy=w.y;
    }
    _fanDummy.position.set(fx,fy,fz);_fanDummy.rotation.y=fa;_fanDummy.updateMatrix();
    bodyIM.setMatrixAt(i,_fanDummy.matrix);
  }
  bodyIM.instanceMatrix.needsUpdate=true;
}
// People: one low-poly body, animated on the GPU
// aP tags each vertex: 0 shirt, 1 skin, 2 trousers, 3 hair or cap, +10 left arm, +20 right arm, +30/40 legs.
var folkU={uT:{value:0},uX:{value:0},uP:{value:new THREE.Vector3()}};
function folkGeometry(legs){
  var pos=[],nor=[],ap=[],idx=[];
  function add(g,part,x,y,z,sx,sy,sz){
    var a=g.attributes.position,n=g.attributes.normal,b=pos.length/3,k;
    for(k=0;k<a.count;k++){pos.push(a.getX(k)*sx+x,a.getY(k)*sy+y,a.getZ(k)*sz+z);nor.push(n.getX(k),n.getY(k),n.getZ(k));ap.push(part);}
    if(g.index)for(k=0;k<g.index.count;k++)idx.push(b+g.index.getX(k));else for(k=0;k<a.count;k++)idx.push(b+k);
  }
  var hi=legs,tube=new THREE.CylinderGeometry(0.5,0.40,1,hi?7:5,1,true),limb=new THREE.CylinderGeometry(0.5,0.42,1,hi?5:3,1,true),ball=new THREE.SphereGeometry(1,hi?8:5,hi?6:3),cap=new THREE.SphereGeometry(1,hi?8:5,2,0,6.3,0,1.5);
  add(tube,0,0,1.14,0,0.44,0.60,0.26);add(ball,0,0,1.40,0,0.205,0.085,0.12);
  add(ball,1,0,1.62,0.01,0.098,0.125,0.11);add(cap,3,0,1.64,-0.008,0.108,0.115,0.122);
  add(limb,11,-0.25,1.14,0,0.09,0.56,0.09);add(limb,21,0.25,1.14,0,0.09,0.56,0.09);
  if(hi){add(limb,10,-0.25,1.30,0,0.115,0.26,0.115);add(limb,20,0.25,1.30,0,0.115,0.26,0.115);}
  if(legs){add(limb,32,-0.10,0.44,0,0.155,0.88,0.165);add(limb,42,0.10,0.44,0,0.155,0.88,0.165);}
  var g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('aP',new THREE.Float32BufferAttribute(ap,1));g.setIndex(idx);
  return g;
}
// mode 0: spectators in a stand, 1: walkers, 2: people standing still
function folkMaterial(mode){
  var m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.92,side:THREE.DoubleSide});m.userData.cm=1;
  m.onBeforeCompile=function(s){
    for(var k in folkU) s.uniforms[k]=folkU[k];
    s.vertexShader='attribute float aP;uniform float uT,uX;uniform vec3 uP;float fh(float n){return fract(sin(n*12.9898)*43758.5453);}\n'+s.vertexShader
    .replace('#include <begin_vertex>',[
      'vec3 transformed=vec3(position);float id=float(gl_InstanceID),h1=fh(id+1.),h2=fh(id*1.7+3.),h3=fh(id*2.3+7.);',
      'float part=mod(aP,10.),limb=floor(aP/10.+.01);',
      mode===0?
        'vec3 wp=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;vec2 dd=wp.xz-uP.xz;float ex=clamp(exp(-dot(dd,dd)/5200.)*.85+uX,0.,1.);'+
        'float wv=pow(max(0.,sin(instanceMatrix[3].x*.075-uT*1.15)),14.)*.8*step(.25,h3);float up=max(smoothstep(h1*.85,h1*.85+.22,ex),wv);'+
        'float beat=sin(uT*(5.+h2*3.)+h1*6.28);transformed.y+=up*(.07+.05*beat)+.012*sin(uT*1.3+h2*6.28);transformed.x+=.03*sin(uT*.9+h1*6.28)*step(1.,transformed.y);'+
        'float arm=mix(.55+.5*step(.72,h2),2.75+.28*beat,up*step(.22,h2));if(limb>.5&&limb<2.5&&up<.2&&h3<.10)arm=1.9;'
      :mode===1?
        'float ph=uT*(5.4+h2)+h1*6.28,sw=sin(ph);transformed.y+=.025*abs(cos(ph));float arm=(limb<1.5?sw:-sw)*.45;'+
        'if(limb>2.5){float a=(limb<3.5?-sw:sw)*.5;float y=transformed.y-.88;transformed.y=.88+y*cos(a);transformed.z+=-y*sin(a);}'
      :'float arm=.12+.75*step(.6,h2)+.05*sin(uT+h1*6.);transformed.x+=.012*sin(uT*.8+h1*6.28)*transformed.y;',
      'if(limb>.5&&limb<2.5){float y=transformed.y-1.40,z=transformed.z;transformed.y=1.40+y*cos(arm)+z*sin(arm);transformed.z=z*cos(arm)-y*sin(arm);}'
    ].join('\n'))
    .replace('#include <color_vertex>',['#include <color_vertex>',
      '{float id=float(gl_InstanceID),a=fh(id*3.1+2.),b=fh(id*4.3+5.),q=mod(aP,10.);',
      'vec3 skin=mix(vec3(.62,.36,.22),vec3(.16,.075,.04),a*a);',
      'if(q>.5&&q<1.5)vColor.rgb=skin;else if(q>1.5&&q<2.5)vColor.rgb=mix(vec3(.02,.028,.05),vec3(.14,.12,.10),step(.7,b)*a);',
      'else if(q>2.5)vColor.rgb=b<.42?vColor.rgb*.85:mix(vec3(.012,.009,.008),vec3(.09,.045,.02),a);}'].join('\n'));
  };
  m.customProgramCacheKey=function(){return 'folk'+mode;};
  return m;
}
var KIT=[0x0c1c3f,0x0c1c3f,0x122a5c,0xd8d8d4,0xd8d8d4,0x1a1b1e,0x33363c,0xb3121a,0xb3121a,0xe8720c,0xe8720c,0x0fa08c,0x0b5a45,0xf0c419,0x2c5fb0,0x7d828a,0x5a2f2a,0xc9b79a];
function kitColor(){return new THREE.Color(KIT[(Math.random()*KIT.length)|0]).multiplyScalar(0.8+Math.random()*0.3).convertSRGBToLinear();}

var startLamps=[],crowdIMs=[];
var flagState='none',flagTimer=0;
function setFlag(state,secs){flagState=state;flagTimer=secs||0;}
function raiseYellow(c){if(flagState==='chequered') return;flagState='yellow';flagTimer=6.0;}
var FLAG_COLORS={green:0x18c83c,yellow:0xffd400,blue:0x1466ff,chequered:0xffffff,none:0x222222};
var chequerTexture=(function(){
  var cv=document.createElement('canvas');cv.width=cv.height=64;var g=cv.getContext('2d');
  for(var yy=0;yy<8;yy++)for(var xx=0;xx<8;xx++){g.fillStyle=((xx+yy)%2)?'#111':'#fff';g.fillRect(xx*8,yy*8,8,8);}
  return new THREE.CanvasTexture(cv);
})();
var _numTexCache={},_bgTex=null;
// Light beam: brightest at the lamp, fading along its length and at the edges.
function beamMat(k){return new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,uniforms:{k:{value:k}},
  vertexShader:'varying vec2 u;varying float e;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);e=abs(dot(normalize(normalMatrix*normal),normalize(p.xyz)));gl_Position=projectionMatrix*p;}',
  fragmentShader:'uniform float k;varying vec2 u;varying float e;void main(){gl_FragColor=vec4(vec3(.85,.92,1.)*k*pow(max(u.y,0.),1.6)*pow(max(e,0.),1.8),1.);}'});}

// The city beyond the fence: traffic, trains and the big wheel
var CITY=(function(){
  var ring=null,L=0,RP=[],cars=[],parts=[],trains=[],wheel=null,gond=null,beams=[],m4=new THREE.Matrix4(),o=new THREE.Object3D();
  var DECK=8.6,RAIL_Z=-78,WHL={x:540,z:30,r:44,y:52};
  var api={people:[],parked:[]};
  api.setRing=function(c){ring=c;L=c.getLength();var n=Math.round(L/6),p=c.getSpacedPoints(n);RP=[];
    for(var i=0;i<n;i++){var a=p[i],b=p[(i+1)%n],q=p[(i-1+n)%n];RP.push([a.x,a.z,Math.atan2(b.x-q.x,b.z-q.z)]);}};
  api.ring=function(){return RP;};
  api.near=function(x,z,d){if(Math.abs(z-RAIL_Z)<d-3||Math.hypot(x-WHL.x,z-WHL.z)<62) return true;return RP.some(function(p){var a=p[0]-x,b=p[1]-z;return a*a+b*b<d*d;});};
  // position and heading at distance d along the ring, lat metres to the left of travel
  function at(d,lat,out){var n=RP.length,s=((d/L*n)%n+n)%n,i=s|0,f=s-i,a=RP[i],b=RP[(i+1)%n],dh=Math.atan2(Math.sin(b[2]-a[2]),Math.cos(b[2]-a[2]));out.h=a[2]+dh*f;
    out.x=a[0]+(b[0]-a[0])*f+Math.cos(out.h)*lat;out.z=a[1]+(b[1]-a[1])*f-Math.sin(out.h)*lat;}
  function merge(list){var pos=[],nor=[],col=[];list.forEach(function(e){var g=e[0].toNonIndexed(),p=g.attributes.position,n=g.attributes.normal;for(var i=0;i<p.count;i++){pos.push(p.getX(i)+e[1],p.getY(i)+e[2],p.getZ(i)+e[3]);nor.push(n.getX(i),n.getY(i),n.getZ(i));var c=e[4]||[1,1,1];col.push(c[0],c[1],c[2]);}});
    var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));return g;}
  function box(w,h,d){return new THREE.BoxGeometry(w,h,d);}
  function strip(prof,mat){   // sweep a cross-section [lat,y] around the ring
    var pos=[],idx=[],n=prof.length,M=RP.length;
    for(var k=0;k<=M;k++){var p=RP[k%M],c=Math.cos(p[2]),s=Math.sin(p[2]);prof.forEach(function(q){pos.push(p[0]+c*q[0],q[1],p[1]-s*q[0]);});
      if(k<M)for(var j=0;j<n-1;j++){var a=k*n+j,b=a+n;idx.push(a,a+1,b,b,a+1,b+1);}}
    var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();var m=new THREE.Mesh(g,mat);scene.add(m);return m;}
  function inst(g,mat,list,fn){var m=new THREE.InstancedMesh(g,mat,Math.max(1,list.length));list.forEach(function(q,i){o.position.set(0,0,0);o.rotation.set(0,0,0);o.scale.set(1,1,1);fn(q,i,m);o.updateMatrix();m.setMatrixAt(i,o.matrix);});m.count=list.length;m.frustumCulled=false;scene.add(m);return m;}
  api.build=function(K){
    var std=K.std,lc=K.lc,road=std({color:lc(0x2c2e33),roughness:0.85,side:THREE.DoubleSide}),deckM=std({color:lc(0x7c7e84),emissive:new THREE.Color(0.10,0.075,0.05),emissiveIntensity:0.35,roughness:0.9,side:THREE.DoubleSide}),lineM=std({color:lc(0xd8d6cc),emissive:new THREE.Color(0.5,0.42,0.3),emissiveIntensity:0.25,roughness:0.8,side:THREE.DoubleSide});
    // deck with parapets, the surface street below, piers and amber lamps
    strip([[6.8,DECK],[-6.8,DECK]],road);strip([[-6.8,DECK-1.1],[-7,DECK-1.1],[-7,DECK+0.45],[-6.7,DECK+0.45],[-6.7,DECK]],deckM);strip([[6.7,DECK],[6.7,DECK+0.45],[7,DECK+0.45],[7,DECK-1.1],[-7,DECK-1.1]],deckM);
    strip([[0.12,DECK+0.03],[-0.12,DECK+0.03]],lineM);strip([[7.5,-0.62],[-7.5,-0.62]],road);
    var piers=RP.filter(function(p,i){return i%5===0;}),lampPts=RP.map(function(p,i){return [p,i];}).filter(function(q){return q[1]%5===2;});
    inst(box(1.6,DECK+1,1.6),deckM,piers,function(p){o.position.set(p[0],(DECK-2)/2-0.6,p[1]);o.rotation.y=p[2];});
    inst(box(12,1.0,1.8),deckM,piers,function(p){o.position.set(p[0],DECK-1.5,p[1]);o.rotation.y=p[2];});
    inst(new THREE.CylinderGeometry(0.07,0.10,6,5),K.steelD,lampPts,function(q){o.position.set(q[0][0]+Math.cos(q[0][2])*6.9,DECK+3.9,q[0][1]-Math.sin(q[0][2])*6.9);});
    inst(box(1.9,0.12,0.4),std({color:new THREE.Color(1,1,1),emissive:new THREE.Color(1,0.66,0.32),emissiveIntensity:6}),lampPts,function(q){o.position.set(q[0][0]+Math.cos(q[0][2])*6.0,DECK+6.9,q[0][1]-Math.sin(q[0][2])*6.0);o.rotation.y=q[0][2];});
    lampPts.forEach(function(q){SPILL.push([q[0][0],q[0][1],24,[255,170,90],0.55]);});
    // vehicles: cars, taxis, vans and buses share one body, scaled; lamps are separate so they glow
    var gl=[0.03,0.035,0.045],body=merge([[box(1.8,0.62,4.4),0,0.62,0],[box(1.56,0.55,2.3),0,1.18,-0.25,gl],[box(1.5,0.06,2.0),0,1.48,-0.25],[box(1.9,0.5,0.7),0,0.34,1.35,[0.02,0.02,0.02]],[box(1.9,0.5,0.7),0,0.34,-1.4,[0.02,0.02,0.02]]]);
    var head=merge([[box(0.50,0.24,0.10),0.62,0.72,2.22],[box(0.50,0.24,0.10),-0.62,0.72,2.22]]),tail=merge([[box(0.56,0.22,0.10),0.60,0.82,-2.22],[box(0.56,0.22,0.10),-0.60,0.82,-2.22]]);
    var paint=[0xe9e9ea,0x15171b,0x9aa0a8,0x2a3d66,0xf2b705,0xf2b705,0x8d1a1c,0x3a4048],vcm=std({color:0xffffff,vertexColors:true,roughness:0.35,metalness:0.2,emissive:new THREE.Color(0.02,0.02,0.022)});
    for(var i=0;i<340;i++){var up=i%5<4,dir=i%2?1:-1,ln=((i>>1)%2)?4.9:1.9,bus=srn(i*3)<0.12;
      cars.push({d:srn(i*7)*L,v:(up?17+srn(i)*5:8+srn(i)*3)*dir,lane:dir*ln*(up?1:0.95),y:up?DECK:-0.62,sx:bus?1.32:1,sy:bus?2.1:1,sz:bus?2.3:1,c:paint[(srn(i*11)*paint.length)|0]});}
    // one speed per lane, evenly shuffled, so nobody drives through the car in front
    var lanes={};cars.forEach(function(c){var k=c.y+'_'+c.lane;(lanes[k]=lanes[k]||[]).push(c);});
    for(var k in lanes){var a=lanes[k];a.forEach(function(c,j){c.v=a[0].v;c.d=L*(j+srn(j*5+a.length)*0.6)/a.length;});}
    var bm=new THREE.InstancedMesh(body,vcm,cars.length);cars.forEach(function(c,i){bm.setColorAt(i,lc(c.c));});
    var hm=new THREE.InstancedMesh(head,new THREE.MeshBasicMaterial({color:new THREE.Color(9,8.4,7)}),cars.length),tm=new THREE.InstancedMesh(tail,new THREE.MeshBasicMaterial({color:new THREE.Color(5.5,0.12,0.07)}),cars.length);
    parts=[bm,hm,tm];parts.forEach(function(m){m.instanceMatrix=bm.instanceMatrix;m.frustumCulled=false;m.userData.dyn=1;m.material.userData.cm=1;scene.add(m);});
    if(api.parked.length){var pk=inst(body,vcm,api.parked,function(q,i,m){o.position.set(q[0],q[1],q[2]);o.rotation.y=q[3];m.setColorAt(i,lc(paint[(q[4]*paint.length)|0]));});pk.castShadow=pk.receiveShadow=true;}
    if(api.people.length){var fm=inst(folkGeometry(true),folkMaterial(2),api.people,function(q,i,m){o.position.set(q[0],q[1],q[2]);o.rotation.y=q[3];m.setColorAt(i,kitColor());});fm.userData.dyn=1;}
    var x0=-900,x1=1000,vd=new THREE.Mesh(box(x1-x0,1.4,9),deckM);vd.position.set((x0+x1)/2,12,RAIL_Z);scene.add(vd);
    [-4.4,4.4].forEach(function(z){var w=new THREE.Mesh(box(x1-x0,1.1,0.2),deckM);w.position.set((x0+x1)/2,13.2,RAIL_Z+z);scene.add(w);});
    var pp=[];for(i=x0;i<x1;i+=28)pp.push(i);inst(box(2,13,3),deckM,pp,function(x){o.position.set(x,5,RAIL_Z);});
    var tc=document.createElement('canvas'),te=document.createElement('canvas');tc.width=te.width=512;tc.height=te.height=64;var g=tc.getContext('2d'),e=te.getContext('2d');
    g.fillStyle='#b9bec4';g.fillRect(0,0,512,64);g.fillStyle='#2d9d57';g.fillRect(0,38,512,7);e.fillStyle='#000';e.fillRect(0,0,512,64);
    for(i=0;i<12;i++){var dr=i%4===1;g.fillStyle='#20242b';g.fillRect(i*42+8,12,dr?18:32,dr?44:20);e.fillStyle='#fff3da';e.fillRect(i*42+9,13,dr?16:30,dr?22:18);e.fillStyle='rgba(0,0,0,0.55)';for(var j=0;j<3;j++)if(srn(i*9+j)<0.6)e.fillRect(i*42+11+j*9,21,6,10);}
    var tm2=std({map:K.srgbTex(tc),emissiveMap:K.srgbTex(te),emissive:new THREE.Color(1,1,1),emissiveIntensity:1.8,roughness:0.4,metalness:0.4});tm2.map.wrapS=tm2.emissiveMap.wrapS=THREE.RepeatWrapping;
    [1,-1].forEach(function(dir,k){var G=new THREE.Group();for(var c=0;c<8;c++){var b=new THREE.Mesh(box(19.2,3.1,2.8),tm2);b.position.set(c*19.8,0,0);G.add(b);}
      G.position.set(-3000,14.9,RAIL_Z-dir*2.1);G.userData.dyn=1;G.userData.keep=1;scene.add(G);trains.push({g:G,dir:dir,t:k*26+6});});
    wheel=new THREE.Group();wheel.position.set(WHL.x,WHL.y,WHL.z);wheel.rotation.y=Math.PI/2;wheel.userData.dyn=1;wheel.userData.keep=1;scene.add(wheel);
    var spin=new THREE.Group();wheel.add(spin);wheel.userData.spin=spin;
    var wm=new THREE.ShaderMaterial({uniforms:{t:{value:0}},vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform float t;varying vec2 p;void main(){float r=length(p)/44.;float a=t*.09+r*1.6;vec3 c=mix(vec3(.10,.45,1.),vec3(1.,.12,.45),.5+.5*sin(a));c=mix(c,vec3(1.,.55,.18),.5+.5*sin(a*.71+2.));gl_FragColor=vec4(c*1.5,1.);}'});
    wheel.userData.mat=wm;
    [WHL.r,WHL.r*0.94,WHL.r*0.55].forEach(function(r,i){[-1.5,1.5].forEach(function(z){if(i===2&&z>0) return;var t=new THREE.Mesh(new THREE.TorusGeometry(r,i?0.16:0.28,5,96),wm);t.position.z=z;spin.add(t);});});
    for(i=0;i<24;i++){var sp=new THREE.Mesh(box(0.16,WHL.r,0.16),wm);sp.geometry.translate(0,WHL.r/2,0);sp.rotation.z=i*Math.PI/12;spin.add(sp);}
    gond=new THREE.InstancedMesh(new THREE.SphereGeometry(1.7,10,8),std({color:lc(0xdfe5ee),emissive:new THREE.Color(1,0.86,0.62),emissiveIntensity:0.9,roughness:0.3}),24);gond.frustumCulled=false;wheel.add(gond);
    [-1,1].forEach(function(z){[-1,1].forEach(function(x){var lg=new THREE.Mesh(new THREE.CylinderGeometry(0.7,1.1,WHL.y+8,8),K.steelD),a=Math.atan2(20,WHL.y);lg.position.set(x*10,-WHL.y/2-1,z*5);lg.rotation.z=x*a;wheel.add(lg);});});
    [[-560,-520],[820,560],[160,1150]].forEach(function(q,i){var b=new THREE.Mesh(new THREE.ConeGeometry(34,620,20,1,true),beamMat(0.030));b.geometry.rotateX(Math.PI);b.geometry.translate(0,310,0);var uv=b.geometry.attributes.uv;for(var j=0;j<uv.count;j++)uv.setY(j,uv.getY(j));
      b.position.set(q[0],0,q[1]);b.userData.dyn=1;b.userData.keep=1;b.frustumCulled=false;scene.add(b);beams.push(b);});
  };
  function srn(k){var x=Math.sin(k*91.7+47.1)*43758.5453;return x-Math.floor(x);}
  var pt={x:0,z:0,h:0},sc=new THREE.Vector3(),qt=new THREE.Quaternion(),ps=new THREE.Vector3(),Y=new THREE.Vector3(0,1,0);
  api.update=function(dt,t){
    if(!parts.length) return;
    for(var i=0;i<cars.length;i++){var c=cars[i];c.d+=c.v*dt;at(c.d,c.lane,pt);qt.setFromAxisAngle(Y,pt.h+(c.v<0?Math.PI:0));m4.compose(ps.set(pt.x,c.y,pt.z),qt,sc.set(c.sx,c.sy,c.sz));parts[0].setMatrixAt(i,m4);}
    parts[0].instanceMatrix.needsUpdate=true;
    trains.forEach(function(q){q.t=(q.t+dt)%78;var x=-700+q.t*25;q.g.visible=x<1000;q.g.position.x=q.dir>0?x-160:200-x;});
    wheel.userData.spin.rotation.z=t*0.025;wheel.userData.mat.uniforms.t.value=t%6283;
    for(i=0;i<24;i++){var a=t*0.025+i*Math.PI/12;m4.makeTranslation(-Math.sin(a)*WHL.r,Math.cos(a)*WHL.r-1.6,0);gond.setMatrixAt(i,m4);}gond.instanceMatrix.needsUpdate=true;
    beams.forEach(function(b,i){b.rotation.set(0.42*Math.sin(t*0.05+i*2.1),0,0.42*Math.cos(t*0.037+i*1.3));});
  };
  return api;
})();
function buildWorld(){
  var i,b,wp,p,hw;
  // Ground texture module: large soft tonal mottle + directional grain (speckle noise
  // shimmers at distance). Blobs are drawn wrapped at the canvas edges so the textures
  // tile seamlessly.
  function mottle(g,size,count,aLo,aHi){
    for(var mi=0;mi<count;mi++){
      var mx=Math.random()*size,my=Math.random()*size,mr=size*(0.15+Math.random()*0.20);
      var col=Math.random()<0.5?'0,0,0':'255,255,255';
      var al=aLo+Math.random()*(aHi-aLo);
      for(var ox=-1;ox<=1;ox++)for(var oy=-1;oy<=1;oy++){
        var bx=mx+ox*size,by=my+oy*size;
        if(bx+mr<0||bx-mr>size||by+mr<0||by-mr>size) continue;
        var gr=g.createRadialGradient(bx,by,0,bx,by,mr);
        gr.addColorStop(0,'rgba('+col+','+al.toFixed(3)+')');
        gr.addColorStop(1,'rgba('+col+',0)');
        g.fillStyle=gr;g.fillRect(bx-mr,by-mr,mr*2,mr*2);
      }
    }
  }
  function canvasTex(cc,rep){
    var t=new THREE.CanvasTexture(cc);t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.anisotropy=renderer.capabilities.getMaxAnisotropy();
    if(rep) t.repeat.set(rep,rep);return t;
  }
  function normalFromHeight(hc,size,strength){
    var hd=hc.getContext('2d').getImageData(0,0,size,size).data;
    var nc=document.createElement('canvas');nc.width=nc.height=size;var ng=nc.getContext('2d');
    var out=ng.createImageData(size,size),od=out.data;
    function H(x,y){x=(x+size)%size;y=(y+size)%size;return hd[((y*size+x)*4)]/255;}
    for(var y=0;y<size;y++)for(var x=0;x<size;x++){
      var nx=-(H(x+1,y)-H(x-1,y))*strength,ny=-(H(x,y+1)-H(x,y-1))*strength,nz=1;
      var l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1,o=(y*size+x)*4;
      od[o]=(nx/l*0.5+0.5)*255;od[o+1]=(ny/l*0.5+0.5)*255;od[o+2]=(nz/l*0.5+0.5)*255;od[o+3]=255;
    }
    ng.putImageData(out,0,0);
    return canvasTex(nc,0);
  }
  // Tokyo texture module: seeded procedural canvases for street-wall facades, storefront
  // rows and vertical neon signs. Seeded srnd() keeps the layout identical run-to-run; all
  // canvases draw once and materials are cached per (variant, repeat).
  function srnd(si){var x=Math.sin(si*127.1+311.7)*43758.5453;return x-Math.floor(x);}
  var JFONT='"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo","Noto Sans CJK JP","MS PGothic",sans-serif';
  var JWORDS=['ラーメン','居酒屋','カラオケ','寿司','焼肉','薬局','ホテル','パチンコ','喫茶','酒場','電器','カメラ','銀座','東京','新宿','クラブ','本屋','うどん'];
  // Street-wall facades: eight wall types, each with colour, night-light and gloss maps so
  // windows mirror the sky while the wall stays matt. One tile is 4 bays x 2 floors (12 x 6.4 m).
  var WALLS=['#a98f76','#8d8f92','#8a5a47','#c9c2b4','#5f6d7c','#b4a38c','#74685f','#9aa3a8'];
  // Which windows are lit is decided per window in the shader, from the building's own offset, so no two
  // blocks match and a few lights go on or off over a race. Far away it settles to an even glow.
  function windows(m,cx,cy,frac,office){
    m.onBeforeCompile=function(s){s.uniforms.uT=folkU.uT;s.uniforms.uC={value:new THREE.Vector4(cx,cy,frac,office)};
      s.fragmentShader='uniform float uT;uniform vec4 uC;float wh(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',
        ['vec4 em=emissiveMapTexelToLinear(texture2D(emissiveMap,vUv));vec2 wc=vUv*uC.xy,ci=floor(wc);float h=wh(ci+.5),h2=wh(ci+17.3),h3=wh(ci+41.7),fl=wh(vec2(ci.y*1.7,floor(vUv.x/6.))+9.1);',
         'float fr=mix(uC.z,step(fl,uC.z+.08)*.92,uC.w);float on=step(h,fr);on=abs(on-step(.985,wh(ci+floor(uT/41.+h2)*.37)));',
         'vec3 tn=h3<.62?vec3(1.,.70,.38):h3<.86?vec3(1.,.88,.70):vec3(.70,.86,1.);if(uC.w>.5)tn=mix(vec3(1.,.90,.74),vec3(.80,.92,1.),step(.5,fl));',
         'float lv=on*(.30+1.15*h2*h2);vec2 fw=fwidth(wc);float bl=smoothstep(.35,1.1,max(fw.x,fw.y));',
         'totalEmissiveRadiance*=em.rgb*mix(tn*lv,vec3(1.,.80,.56)*uC.z*.68,bl);'].join('\n'));};
    m.customProgramCacheKey=function(){return 'win';};return m;
  }
  function floorTile(vi){
    function cv(){var c=document.createElement('canvas');c.width=1024;c.height=512;var g=c.getContext('2d');g.scale(2,2);return [c,g];}
    var A=cv(),E=cv(),R=cv(),g=A[1],e=E[1],r=R[1],sd=vi*977+13,glass=vi===4||vi===7,q;
    g.fillStyle=WALLS[vi];g.fillRect(0,0,512,256);e.fillStyle='#000';e.fillRect(0,0,512,256);r.fillStyle=glass?'#5a5a5a':'#e0e0e0';r.fillRect(0,0,512,256);
    if(vi===2||vi===6)for(q=0;q<64;q++){g.fillStyle='rgba(30,14,8,0.22)';g.fillRect(0,q*4,512,0.8);}
    for(q=0;q<900;q++){g.fillStyle='rgba('+(srnd(q+sd)<0.5?'0,0,0':'255,240,220')+',0.05)';g.fillRect(srnd(q*3+sd)*512,srnd(q*7+sd)*256,3+srnd(q)*8,2);}
    var wx=glass?5:[16,24,20,12][vi%4],wy=glass?10:[24,28,22,20][vi%4],ww=128-wx*2,wh=128-wy-(glass?10:30);
    for(var ry=0;ry<2;ry++){
      g.fillStyle='rgba(0,0,0,0.20)';g.fillRect(0,ry*128+122,512,6);g.fillStyle='rgba(255,245,230,0.16)';g.fillRect(0,ry*128,512,3);
      for(var c2=0;c2<4;c2++){
        var s2=sd+ry*17+c2*5,k=srnd(s2),px=c2*128+wx,py=ry*128+wy;
        g.fillStyle='rgba(0,0,0,0.42)';g.fillRect(px-3,py-5,ww+6,wh+8);
        var sky=g.createLinearGradient(0,py,0,py+wh);sky.addColorStop(0,'#3b4a63');sky.addColorStop(0.6,'#5d5f74');sky.addColorStop(1,'#7a6664');
        g.fillStyle=sky;g.fillRect(px,py,ww,wh);r.fillStyle='#1c1c1c';r.fillRect(px,py,ww,wh);
        g.fillStyle='rgba(10,13,20,0.72)';g.fillRect(px,py,ww,wh);
        // the room behind the glass: ceiling light, back wall, furniture, a curtain or a half-drawn blind
        var rg=e.createLinearGradient(0,py,0,py+wh);rg.addColorStop(0,'#ffffff');rg.addColorStop(0.25,'#d8d8d8');rg.addColorStop(1,'#8c8c8c');e.fillStyle=rg;e.fillRect(px,py,ww,wh);
        e.fillStyle='rgba(0,0,0,0.42)';e.fillRect(px+ww*srnd(s2+4)*0.6,py+wh*0.62,ww*0.34,wh*0.38);if(srnd(s2+8)<0.5)e.fillRect(px+ww*0.62,py+wh*0.34,ww*0.22,wh*0.66);
        if(srnd(s2+9)<0.35){e.fillStyle='rgba(0,0,0,0.6)';e.beginPath();e.arc(px+ww*0.4,py+wh*0.45,5,0,6.3);e.fill();e.fillRect(px+ww*0.4-8,py+wh*0.52,16,wh*0.48);}
        if(srnd(s2+5)<0.55){var cw=ww*(0.12+srnd(s2+6)*0.2);e.fillStyle='rgba(60,40,24,0.72)';e.fillRect(px,py,cw,wh);e.fillRect(px+ww-cw,py,cw,wh);}
        else if(srnd(s2+7)<0.5){e.fillStyle='rgba(30,30,34,0.7)';e.fillRect(px,py,ww,wh*(0.2+srnd(s2+10)*0.4));}
        g.fillStyle=glass?'#3a4049':'#2f2d2c';g.fillRect(px+ww/2-1.2,py,2.4,wh);if(!glass)g.fillRect(px,py+wh*0.32,ww,1.6);e.fillStyle='#000';e.fillRect(px+ww/2-1.2,py,2.4,wh);
        if(!glass){g.fillStyle='rgba(255,248,236,0.55)';g.fillRect(px-5,py+wh+2,ww+10,4);g.fillStyle='rgba(0,0,0,0.28)';g.fillRect(px-5,py+wh+6,ww+10,5);
          if(srnd(s2+2)<0.3){g.fillStyle='#c5c4bf';g.fillRect(px+ww*0.55,py+wh-15,ww*0.36,15);g.fillStyle='#6d6e6e';g.fillRect(px+ww*0.60,py+wh-12,ww*0.18,9);}}
      }
    }
    var rt=canvasTex(R[0],0);
    var m=std({map:srgbTex(A[0]),emissiveMap:srgbTex(E[0]),emissive:new THREE.Color(1,1,1),emissiveIntensity:glass?1.0:1.25,roughness:1,roughnessMap:rt,metalness:glass?0.25:0});m.userData.env=1;m.envMapIntensity=0.7;return windows(m,4,2,glass?0.42:0.40,glass?1:0);
  }
  function shopRow(vi){
    // 1024x256 coordinate space rasterized at 2x (2048x512) — kanji signboards and storefront
    // detail stay legible at racing distance.
    var c=document.createElement('canvas');c.width=2048;c.height=512;var g=c.getContext('2d');
    g.scale(2,2);
    var sd=vi*1543+71;
    g.fillStyle='#6a625a';g.fillRect(0,0,1024,256);
    var boards=[['#d22a35','#ffffff'],['#16204a','#ffe2b0'],['#0e0e10','#ffd400'],['#0e7a8a','#ffffff'],['#5a1030','#ff9ad2'],['#1c3a14','#d8ffb0']];
    for(var si2=0;si2<8;si2++){
      var x0=si2*128,s2=sd+si2*29,ty=srnd(s2);
      if(ty<0.22){
        g.fillStyle='#3a3d44';g.fillRect(x0+10,60,108,184);
        g.fillStyle='rgba(0,0,0,0.35)';
        for(var sh=0;sh<11;sh++)g.fillRect(x0+10,68+sh*16,108,5);
        g.fillStyle='rgba(20,22,26,0.8)';g.fillRect(x0+10,196,108,48);
        if(srnd(s2+17)<0.4){
          g.fillStyle='rgba(190,60,140,0.45)';g.font='900 30px '+JFONT;g.textAlign='center';
          g.save();g.translate(x0+64,150);g.rotate(-0.12);g.fillText(JWORDS[(s2+3)%JWORDS.length],0,0);g.restore();
        }
      } else if(ty<0.42){
        g.fillStyle='#16181f';g.fillRect(x0+8,90,112,154);
        g.fillStyle='rgba(255,220,160,0.85)';
        for(var aw=0;aw<3;aw++)g.fillRect(x0+18+aw*34,110+srnd(s2+5+aw)*14,26,40);
        g.fillStyle='rgba(255,236,200,0.9)';g.fillRect(x0+14,170,100,52);
        g.fillStyle='rgba(35,22,12,0.8)';
        for(var cr=0;cr<4;cr++)g.fillRect(x0+20+cr*24,182+srnd(s2+9+cr)*10,12,34);
        var awc=(s2%2)?'#c43a2e':'#0e6a4a';
        g.fillStyle=awc;
        for(var st2=0;st2<7;st2++){g.fillStyle=(st2%2)?'#efe8da':awc;g.fillRect(x0+6+st2*17,60,17,26);}
        g.fillStyle='rgba(0,0,0,0.3)';g.fillRect(x0+6,84,119,6);
      } else if(ty<0.56){
        g.fillStyle='#101116';g.fillRect(x0+8,60,112,184);
        var nrc=(s2%2)?'#1d2f6e':'#5a1420';
        g.fillStyle=nrc;
        for(var nr=0;nr<3;nr++)g.fillRect(x0+14+nr*36,60,32,96);
        g.fillStyle='rgba(255,244,220,0.95)';g.font='700 26px '+JFONT;g.textAlign='center';g.textBaseline='middle';
        g.fillText(JWORDS[(s2+7)%JWORDS.length].charAt(0),x0+64,106);
        var dg=g.createLinearGradient(0,160,0,244);
        dg.addColorStop(0,'#ffedca');dg.addColorStop(1,'#e8a050');
        g.fillStyle=dg;g.fillRect(x0+34,160,60,84);
        g.fillStyle='rgba(30,18,10,0.8)';g.fillRect(x0+58,178,12,66);
        g.fillStyle='rgba(255,180,80,0.9)';g.beginPath();g.arc(x0+22,150,7,0,6.283);g.fill();
        g.beginPath();g.arc(x0+106,150,7,0,6.283);g.fill();
      } else {
        var ig=g.createLinearGradient(0,60,0,244);
        ig.addColorStop(0,'#fff1d6');ig.addColorStop(1,'#ffb45e');
        g.fillStyle=ig;g.fillRect(x0+12,60,104,184);
        g.fillStyle='rgba(255,255,255,0.25)';
        for(var sf=0;sf<3;sf++)g.fillRect(x0+12,96+sf*46,104,4);
        g.fillStyle='rgba(30,18,10,0.85)';
        for(var fi2=0;fi2<3;fi2++){var fx2=x0+22+srnd(s2+3+fi2)*68;g.fillRect(fx2,116+srnd(s2+7+fi2)*60,18+srnd(s2+11+fi2)*22,68);}
        g.fillStyle='rgba(40,26,14,0.55)';g.fillRect(x0+88,104,28,140);
        if(srnd(s2+13)<0.4){g.fillStyle='rgba(180,40,50,0.9)';g.fillRect(x0+12,60,104,22);}
      }
      var bc=boards[s2%boards.length];
      g.fillStyle=bc[0];g.fillRect(x0+6,4,116,50);
      g.strokeStyle='rgba(255,255,255,0.25)';g.lineWidth=2;g.strokeRect(x0+8,6,112,46);
      g.fillStyle=bc[1];g.font='700 38px '+JFONT;g.textAlign='center';g.textBaseline='middle';
      g.fillText(JWORDS[s2%JWORDS.length],x0+64,30);
    }
    return c;
  }
  function vertSign(word,bg,fg,cap){
    // 96x384 coordinate space rasterized at 128x512 (power-of-two for clean mips).
    var c=document.createElement('canvas');c.width=128;c.height=512;var g=c.getContext('2d');
    g.scale(128/96,512/384);
    g.fillStyle='#05060a';g.fillRect(0,0,96,384);
    g.fillStyle=bg;g.fillRect(8,6,80,372);
    g.strokeStyle='rgba(255,255,255,0.45)';g.lineWidth=3;g.strokeRect(11,9,74,366);
    var iv=g.createLinearGradient(8,6,88,6);
    iv.addColorStop(0,'rgba(255,255,255,0.10)');iv.addColorStop(0.5,'rgba(255,255,255,0)');iv.addColorStop(1,'rgba(0,0,0,0.18)');
    g.fillStyle=iv;g.fillRect(8,6,80,372);
    g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';
    var L=word.length,yy0=(330-L*66)/2+50;
    g.font='900 56px '+JFONT;
    for(var ci=0;ci<L;ci++)g.fillText(word[ci],48,yy0+ci*66);
    g.font='700 22px '+JFONT;
    g.fillText(cap,48,358);
    return c;
  }
  var SIGN_COMBOS=[['#d22a35','#ffffff'],['#16204a','#ffe2b0'],['#0e7a8a','#ffffff'],['#0a0a0c','#ffd400'],['#14060f','#e94fd8']];
  var SIGN_CAPS=['BAR','24h','3F','CAFE','HOTEL','CLUB'];
  var signPool=[];
  for(var sgi=0;sgi<12;sgi++){
    var sgc=SIGN_COMBOS[sgi%SIGN_COMBOS.length];
    var sgt=new THREE.CanvasTexture(vertSign(JWORDS[(sgi*5+2)%JWORDS.length],sgc[0],sgc[1],SIGN_CAPS[sgi%SIGN_CAPS.length]));
    sgt.anisotropy=renderer.capabilities.getMaxAnisotropy();
    signPool.push(new THREE.MeshStandardMaterial({color:0xffffff,map:sgt,emissiveMap:sgt,emissive:0xffffff,emissiveIntensity:1.9,roughness:0.5,metalness:0.1}));
  }
  // Track surface
  var maxAniso=renderer.capabilities.getMaxAnisotropy();
  function srgbTex(cv,rx,ry){var t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxAniso;if(rx)t.repeat.set(rx,ry||rx);return t;}
  function std(o){var m=new THREE.MeshStandardMaterial(o);m.userData.cm=1;return m;}
  function live(o){var m=std(o);m.userData.live=1;return m;}
  function lc(h){return new THREE.Color(h).convertSRGBToLinear();}
  // Asphalt aggregate: thousands of light and dark stones in bitumen, one tile = 5 m. The same
  // canvas drives colour and relief, so highlights sit on the stones you can see.
  var agg=(function(){
    var S=1024,c=document.createElement('canvas');c.width=c.height=S;var g=c.getContext('2d');
    g.fillStyle='#5b5b5e';g.fillRect(0,0,S,S);mottle(g,S,22,0.02,0.05);
    for(var q=0;q<26000;q++){
      var v=Math.random(),l=v<0.55?40+Math.random()*34:v<0.93?96+Math.random()*40:150+Math.random()*50,r=0.7+Math.random()*1.9;
      g.fillStyle='rgba('+(l|0)+','+(l|0)+','+((l*1.01)|0)+','+(0.35+Math.random()*0.5).toFixed(2)+')';
      g.beginPath();g.ellipse(Math.random()*S,Math.random()*S,r,r*(0.6+Math.random()*0.5),Math.random()*3.1,0,6.3);g.fill();
    }
    return c;})();
  var aggTex=srgbTex(agg),aggNrm=normalFromHeight(agg,1024,1.5);aggNrm.wrapS=aggNrm.wrapT=THREE.RepeatWrapping;
  // Build a surface in track coordinates. cols(i) returns [[lat,yOff,r,g,b],...] for waypoint i.
  function trackSheet(cols,mat,keep){
    var pos=[],col=[],uv=[],idx=[],n=0,ii,jj;
    for(ii=0;ii<=N;ii++){
      var k=ii%N,w=waypoints[k],q=wpPerp(k),cs=cols(k);n=cs.length;
      for(jj=0;jj<n;jj++){var c=cs[jj];pos.push(w.x+q.x*c[0],w.y+c[1],w.z+q.z*c[0]);col.push(c[2],c[3],c[4]);uv.push(c[0]/5,ii*WPD/5);}
    }
    for(ii=0;ii<N;ii++){if(keep&&!keep(ii)) continue;
      for(jj=0;jj<n-1;jj++){var a=ii*n+jj,d=a+n;idx.push(a,d,a+1,a+1,d,d+1);}}
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    var m=new THREE.Mesh(geo,mat);m.receiveShadow=true;scene.add(m);return m;
  }
  function vnoise(x){var k=Math.floor(x),t=x-k;t=t*t*(3-2*t);return srnd(k)*(1-t)+srnd(k+1)*t;}
  // Rubber: tyres lay a dark band along the racing line, heaviest where cars brake and turn.
  var LOAD=[];for(i=0;i<N;i++)LOAD.push(Math.max(0,Math.min(1,(LINE_V[i]-LINE_V[(i+6)%N])*0.10+Math.abs(LINE_K[i])*30)));
  for(b=0;b<14;b++){var L2=LOAD.slice();for(i=0;i<N;i++)LOAD[i]=(L2[(i-1+N)%N]+L2[i]*2+L2[(i+1)%N])/4;}
  roadMat=std({color:0xffffff,vertexColors:true,map:aggTex,normalMap:aggNrm,normalScale:new THREE.Vector2(0.55,0.55),roughness:0.93,metalness:0});
  roadMat.userData.env=1;wetRoad(roadMat);
  function roadTone(k,lat){
    var d=(lat-LINE[k])/2.1,rub=Math.exp(-d*d)*(0.30+0.42*LOAD[k]);
    var e=(vnoise(k*0.045+7)*0.10+vnoise(k*0.4+lat*3.1)*0.05);
    return (0.64-rub*0.60)*(0.92+e);
  }
  trackSheet(function(k){var o=[];for(var j=0;j<=24;j++){var l=-TW/2+TW*j/24,t=roadTone(k,l);o.push([l,0.06,t,t,t*1.01]);}return o;},roadMat);
  // Verge and run-off out to the barrier: older, greyer asphalt with painted bands where it opens up.
  [1,-1].forEach(function(sd){
    trackSheet(function(k){
      var w=wallAt(k,sd)+1.3,h=TW/2,run=Math.min(1,Math.max(0,(w-13)/3)),o=[];
      [h-0.2,h+CURB,h+CURB+0.02,h+CURB+(w-h-CURB)*0.5,w].forEach(function(l,j){
        var t=j<2?0.56:0.80+vnoise(k*0.1+j*9)*0.12;
        o.push(j>=2?[sd*l,0.045,t*(1-0.40*run),t*(1-0.18*run),t*(1+0.35*run)]:[sd*l,0.045,t,t,t]);});
      return sd>0?o:o.reverse();
    },roadMat);
  });

  var paint={p:[],n:[],i:[]};
  function quadTo(buf,s0,s1,l0,l1,y,steps){
    steps=steps||Math.max(1,Math.ceil(Math.abs(s1-s0)));var base=buf.p.length/3;
    for(var q=0;q<=steps;q++){var t=trackAt(s0+(s1-s0)*q/steps);
      buf.p.push(t.x+t.px*l0,t.y+y,t.z+t.pz*l0,t.x+t.px*l1,t.y+y,t.z+t.pz*l1);buf.n.push(0,1,0,0,1,0);
      if(buf.u)buf.u.push(0,q/steps,1,q/steps);
      if(q<steps){var a=base+q*2;if((l1<l0)===(s1>s0))buf.i.push(a,a+1,a+2,a+2,a+1,a+3);else buf.i.push(a+1,a,a+3,a+3,a,a+2);}}
  }
  function bufMesh(buf,mat){var ge=new THREE.BufferGeometry();ge.setAttribute('position',new THREE.Float32BufferAttribute(buf.p,3));ge.setAttribute('normal',new THREE.Float32BufferAttribute(buf.n,3));
    if(buf.u)ge.setAttribute('uv',new THREE.Float32BufferAttribute(buf.u,2));if(buf.c)ge.setAttribute('color',new THREE.Float32BufferAttribute(buf.c,3));
    ge.setIndex(buf.i);var m=new THREE.Mesh(ge,mat);m.receiveShadow=true;scene.add(m);return m;}
  // Is the right-hand edge open to a pit road here? (dashed line instead of solid)
  var PIT_OPEN=new Uint8Array(N);
  for(b=0;b<=PIT_SEGS;b++){if(b>PIT_NOSE+3&&b<PIT_NOSE_OUT-3)continue;var pk=wpNear(pitPts[b].x,pitPts[b].z);PIT_OPEN[pk]=1;}
  for(i=0;i<N;i++){
    quadTo(paint,i,i+1,TW/2-0.28,TW/2-0.44,0.075,1);
    if(!PIT_OPEN[i]||(i%4)<2) quadTo(paint,i,i+1,-TW/2+0.44,-TW/2+0.28,0.075,1);
  }
  // Start line, grid boxes and the chequered finish
  for(b=0;b<20;b++){var gs=gridSlot(b),gx=2.75/WPD,ge0=gs.ti+gx;
    quadTo(paint,ge0,ge0+0.12,gs.lat+1.35,gs.lat-1.35,0.078,1);
    quadTo(paint,ge0-0.9,ge0,gs.lat+1.35,gs.lat+1.22,0.078,2);quadTo(paint,ge0-0.9,ge0,gs.lat-1.22,gs.lat-1.35,0.078,2);}
  for(b=0;b<14;b++)for(var cr2=0;cr2<3;cr2++)if((b+cr2)%2===0){var cw2=(TW-0.9)/14;quadTo(paint,cr2*0.26,cr2*0.26+0.26,TW/2-0.45-b*cw2,TW/2-0.45-(b+1)*cw2,0.079,1);}
  var paintMat=std({color:lc(0xe4e2dc),roughness:0.62,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3});
  bufMesh(paint,paintMat);
  // Skid marks: paired streaks into every braking zone plus wheelspin off the grid
  (function(){
    var c=document.createElement('canvas');c.width=16;c.height=256;var g=c.getContext('2d'),gr=g.createLinearGradient(0,0,0,256);
    gr.addColorStop(0,'rgba(8,8,9,0)');gr.addColorStop(0.25,'rgba(8,8,9,0.55)');gr.addColorStop(0.8,'rgba(8,8,9,0.75)');gr.addColorStop(1,'rgba(8,8,9,0)');
    g.fillStyle=gr;g.fillRect(2,0,12,256);
    var buf={p:[],n:[],i:[],u:[]},q;
    for(var k=0;k<N;k+=3){
      if(LINE_V[k]-LINE_V[(k+10)%N]<9) continue;
      for(q=0;q<2;q++){var l=LINE[k]+(Math.random()-0.5)*2.6,len=6+Math.random()*13;
        [-0.76,0.76].forEach(function(o){quadTo(buf,k,k+len,l+o+0.16,l+o-0.16,0.0765,5);});}
    }
    for(q=0;q<20;q++){var gs2=gridSlot(q);[-0.74,0.74].forEach(function(o){quadTo(buf,gs2.ti-0.6,gs2.ti+7,gs2.lat+o+0.2,gs2.lat+o-0.2,0.0765,4);});}
    var t=srgbTex(c);t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
    bufMesh(buf,std({map:t,transparent:true,opacity:0.62,depthWrite:false,roughness:0.75,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  })();

  // Kerbs: raised, ramped profile with red/white blocks, only where cars use them
  var kCurv=[],kAmt=[];
  for(i=0;i<N;i++){var da=wpDir((i+4)%N),db=wpDir((i-4+N)%N);kCurv.push(Math.abs(da.x*db.z-da.z*db.x)/(8*WPD));}
  for(i=0;i<N;i++){var cm0=0;for(b=-9;b<=13;b++)cm0=Math.max(cm0,kCurv[(i-b+N)%N]);kAmt.push(Math.max(0,Math.min(1,(cm0-0.0045)/0.004)));}
  (function(){
    var c=document.createElement('canvas');c.width=128;c.height=64;var g=c.getContext('2d');
    g.fillStyle='#dcdad4';g.fillRect(0,0,128,64);g.fillStyle='#b5161d';g.fillRect(0,0,64,64);
    for(var q=0;q<220;q++){g.fillStyle='rgba(20,18,18,'+(Math.random()*0.10).toFixed(2)+')';g.fillRect(Math.random()*128,Math.random()*64,8+Math.random()*30,1+Math.random()*2);}
    g.fillStyle='rgba(0,0,0,0.28)';g.fillRect(0,0,2,64);g.fillRect(63,0,2,64);
    var kt=srgbTex(c),prof=[[0,0.062],[0.35,0.10],[1.5,0.135],[1.95,0.12],[2.2,0.05]];
    [1,-1].forEach(function(sd){
      var pos=[],uv=[],idx=[],col=[];
      for(var k=0;k<=N;k++){var kk=k%N,w=waypoints[kk],q=wpPerp(kk),am=kAmt[kk];
        prof.forEach(function(pr,j){var l=sd*(TW/2+pr[0]);pos.push(w.x+q.x*l,w.y+0.046+(pr[1]-0.046)*am,w.z+q.z*l);uv.push(k*WPD/2.6,j/4);var rd=j===1?0.72:1;col.push(rd,rd,rd);});
        if(k<N&&kAmt[kk]>0.02&&!(sd<0&&PIT_OPEN[kk]))for(var j=0;j<4;j++){var a=k*5+j,d=a+5;if(sd>0)idx.push(a,d,a+1,a+1,d,d+1);else idx.push(a,a+1,d,d,a+1,d+1);}}
      var ge=new THREE.BufferGeometry();ge.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));ge.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));ge.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      ge.setIndex(idx);ge.computeVertexNormals();
      var m=new THREE.Mesh(ge,std({map:kt,vertexColors:true,roughness:0.6,side:THREE.DoubleSide}));m.receiveShadow=true;scene.add(m);
    });
  })();

  // Barriers: concrete with sponsor boards, capped, topped by a debris fence
  function nearPitPath(x,z){
    for(var pi=0;pi<=PIT_SEGS;pi++){var dx=pitPts[pi].x-x,dz=pitPts[pi].z-z;if(dx*dx+dz*dz<27) return true;}
    return false;
  }
  var SAFER=[new Float32Array(N),new Float32Array(N)];   // 1 where a TecPro row stands in front of the wall
  for(i=0;i<N;i++)for(b=0;b<2;b++)SAFER[b][i]=Math.max(0,Math.min(1,(WALL[b][i]-TW*0.5-CURB-3.2)/1.2));
  function wallR(k,sd){return wallAt(k,sd)+1.15*SAFER[sd>0?0:1][k];}
  var GAP=[new Uint8Array(N),new Uint8Array(N)];
  for(i=0;i<N;i++){wp=waypoints[i];p=wpPerp(i);[1,-1].forEach(function(sd,q){var o=sd*wallR(i,sd);if(nearPitPath(wp.x+p.x*o,wp.z+p.z*o))GAP[q][i]=1;});}
  var WALL_H=1.15,FENCE_H=BH+0.9;
  var BOARDS=[['#0b2d6b','#ffffff','ARAMCO'],['#ffcc00','#d40511','DHL'],['#111111','#ffd400','PIRELLI'],['#006039','#ffffff','ROLEX'],
              ['#e10600','#ffffff','FORMULA 1'],['#232f3e','#ff9900','AWS'],['#003a70','#ffffff','MSC'],['#0a0a0c','#ffffff','HEINEKEN 0.0']];
  var boardCv=document.createElement('canvas');boardCv.width=4096;boardCv.height=256;var bgc=boardCv.getContext('2d');bgc.scale(2,2);
  BOARDS.forEach(function(bd,k){var x0=k*256;bgc.fillStyle=bd[0];bgc.fillRect(x0,0,256,128);
    var gg=bgc.createLinearGradient(0,0,0,128);gg.addColorStop(0,'rgba(255,255,255,0.10)');gg.addColorStop(0.5,'rgba(255,255,255,0)');gg.addColorStop(1,'rgba(0,0,0,0.30)');bgc.fillStyle=gg;bgc.fillRect(x0,0,256,128);
    bgc.fillStyle='rgba(0,0,0,0.45)';bgc.fillRect(x0+254.5,0,1.5,128);
    bgc.fillStyle=bd[1];bgc.font='900 56px Arial,Helvetica,sans-serif';bgc.textAlign='center';bgc.textBaseline='middle';
    var tw=bgc.measureText(bd[2]).width,fs=Math.min(1,212/tw);bgc.save();bgc.translate(x0+128,66);bgc.scale(fs,1);bgc.fillText(bd[2],0,0);bgc.restore();});
  for(b=0;b<500;b++){bgc.fillStyle='rgba(18,16,16,'+(Math.random()*0.10).toFixed(2)+')';bgc.fillRect(Math.random()*2048,84+Math.random()*44,20+Math.random()*90,1+Math.random()*1.5);}
  var boardTex=srgbTex(boardCv);
  // ribs: list of [offset from wall face, y]; draws strips between consecutive points on both sides
  function wallRibs(ribs,mat,uS,opt){
    opt=opt||{};
    [1,-1].forEach(function(sd,q){
      var pos=[],uv=[],idx=[],n=ribs.length;
      for(var k=0;k<=N;k++){var kk=k%N,w=waypoints[kk],pp=wpPerp(kk),o0=wallR(kk,sd);
        for(var j=0;j<n;j++){var o=sd*(o0+ribs[j][0]);pos.push(w.x+pp.x*o,w.y+ribs[j][1],w.z+pp.z*o);uv.push(sd*k*uS,opt.vS?ribs[j][1]*opt.vS:j/(n-1));}
        if(k<N&&!GAP[q][kk]&&!GAP[q][(kk+1)%N])for(j=0;j<n-1;j++){var a=k*n+j,d=a+n;if(sd>0)idx.push(a,a+1,d,d,a+1,d+1);else idx.push(a,d,a+1,a+1,d,d+1);}}
      var ge=new THREE.BufferGeometry();ge.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));ge.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));ge.setIndex(idx);ge.computeVertexNormals();
      var m=new THREE.Mesh(ge,mat);m.receiveShadow=true;m.castShadow=!!opt.cast;scene.add(m);
    });
  }
  var wallMat=std({map:boardTex,roughness:0.55,side:THREE.DoubleSide});
  var concTex=srgbTex((function(){var c=document.createElement('canvas');c.width=c.height=256;var g=c.getContext('2d');g.fillStyle='#a3a099';g.fillRect(0,0,256,256);mottle(g,256,30,0.03,0.09);
    for(var q=0;q<2600;q++){g.fillStyle='rgba('+(Math.random()<0.5?'40,38,36':'220,216,208')+','+(Math.random()*0.14).toFixed(2)+')';g.fillRect(Math.random()*256,Math.random()*256,1.5,1.5);}
    g.fillStyle='rgba(30,28,26,0.35)';g.fillRect(0,0,2,256);return c;})());
  var concMat=std({map:concTex,roughness:0.9,side:THREE.DoubleSide});
  wallRibs([[0,0.10],[0.02,WALL_H]],wallMat,WPD/27,{cast:true});
  wallRibs([[0.02,WALL_H],[0.05,WALL_H+0.05],[0.42,WALL_H+0.05],[0.46,-0.6]],concMat,WPD/4,{cast:true});
  wallRibs([[-0.02,-0.2],[-0.02,0.10]],concMat,WPD/4);
  var fenceCv=document.createElement('canvas');fenceCv.width=fenceCv.height=128;var fgc=fenceCv.getContext('2d');
  fgc.strokeStyle='rgba(150,154,160,0.95)';fgc.lineWidth=2.4;
  for(var fd=-128;fd<=128;fd+=32){fgc.beginPath();fgc.moveTo(fd,0);fgc.lineTo(fd+128,128);fgc.stroke();fgc.beginPath();fgc.moveTo(fd+128,0);fgc.lineTo(fd,128);fgc.stroke();}
  var fenceMat=std({map:srgbTex(fenceCv),transparent:true,opacity:0.62,side:THREE.DoubleSide,roughness:0.5,metalness:0.5,depthWrite:false});
  wallRibs([[0.24,WALL_H+0.05],[0.24,FENCE_H-0.7],[-0.35,FENCE_H]],fenceMat,WPD*1.25,{vS:1.25});
  var railMat=std({color:lc(0x74787f),roughness:0.4,metalness:0.8,side:THREE.DoubleSide});
  [[0.24,2.05],[0.24,3.0],[-0.35,FENCE_H]].forEach(function(r){wallRibs([[r[0]-0.03,r[1]-0.025],[r[0]-0.03,r[1]+0.025]],railMat,1);});
  (function(){
    var posts=[];
    for(i=0;i<N;i+=2){wp=waypoints[i];p=wpPerp(i);[1,-1].forEach(function(sd,q){if(GAP[q][i])return;var o=sd*(wallR(i,sd)+0.30);posts.push([wp.x+p.x*o,wp.y,wp.z+p.z*o]);});}
    var pim=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055,0.055,FENCE_H-0.6,6),railMat,posts.length),d=new THREE.Object3D();
    posts.forEach(function(q,k){d.position.set(q[0],q[1]+(FENCE_H-0.6)/2,q[2]);d.updateMatrix();pim.setMatrixAt(k,d.matrix);});scene.add(pim);
    // TecPro blocks: alternating red and white in front of the wall at the slow-corner run-offs
    var bl=[];
    for(i=0;i<N;i++)[1,-1].forEach(function(sd,q){if(SAFER[q][i]<0.95||GAP[q][i])return;
      for(var h=0;h<2;h++){var t=trackAt(i+h*0.5),o=sd*(wallR(i,sd)-0.62);bl.push([t.x+t.px*o,t.y+0.55,t.z+t.pz*o,t.h,(i+h)%6<3]);}});
    if(bl.length){
      var bi=new THREE.InstancedMesh(F1FX.roundedBox(0.95,1.05,1.14,0.10),std({color:0xffffff,roughness:0.55}),bl.length);
      bl.forEach(function(q,k){d.position.set(q[0],q[1],q[2]);d.rotation.set(0,q[3],0);d.updateMatrix();bi.setMatrixAt(k,d.matrix);bi.setColorAt(k,lc(q[4]?0xb8181f:0xe6e4de));});
      bi.castShadow=bi.receiveShadow=true;scene.add(bi);
    }
  })();
  // Paved spectator strip behind the fence
  var paveTex=srgbTex((function(){var c=document.createElement('canvas');c.width=c.height=512;var g=c.getContext('2d');g.fillStyle='#8b857d';g.fillRect(0,0,512,512);
    for(var yy=0;yy<8;yy++)for(var xx=0;xx<4;xx++){var l=(Math.random()*26-13)|0;g.fillStyle='rgb('+(136+l)+','+(130+l)+','+(122+l)+')';g.fillRect(xx*128+(yy%2)*64+1,yy*64+1,126,62);if(yy%2&&xx===3)g.fillRect(1-64,yy*64+1,126,62);}
    mottle(g,512,20,0.02,0.05);return c;})());
  var paveMat=std({map:paveTex,roughness:0.88,vertexColors:true});
  [1,-1].forEach(function(sd,q){trackSheet(function(k){var o=wallR(k,sd)+0.4,r=[[sd*o,-0.03,1,1,1],[sd*(o+11),-0.05,0.86,0.86,0.86]];return sd>0?r:r.reverse();},paveMat,function(k){
    return !GAP[q][k]&&!(sd<0&&(k<130||k>PIT_ENTRY_TI-4));});});

  var TS=9,TER=1700,cx=WC.x,cz=WC.z;
  // Ground: mown grass inside the lap, city paving outside. The shoulder stays at track height
  // out to the building line, then eases down to the city floor.
  function insideLap(x,z){var c=false;for(var a=0,q=N-6;a<N;q=a,a+=6){var A=waypoints[a],B=waypoints[q];if((A.z>z)!==(B.z>z)&&x<(B.x-A.x)*(z-A.z)/(B.z-A.z)+A.x)c=!c;}return c;}
  (function(){
    var n=Math.floor(TER/TS)+1,pos=[],col=[],uv=[],idx=[];
    for(var r=0;r<n;r++)for(var c=0;c<n;c++){
      var vx=cx-TER/2+c*TS,vz=cz-TER/2+r*TS,vi=r*n+c,bd=1e9,bY=0;
      for(var k=0;k<N;k+=3){var w=waypoints[k],dx=w.x-vx,dz=w.z-vz,d2=dx*dx+dz*dz;if(d2<bd){bd=d2;bY=w.y;}}
      var dist=Math.sqrt(bd),t=Math.max(0,Math.min(1,(dist-60)/60));
      pos.push(vx,(bY-0.30)*(1-t)-1.2*t,vz);uv.push(vx/7,vz/7);
      var v=0.85+0.30*vnoise(vx*0.03+vz*0.021)*vnoise(vz*0.05+9),ins=insideLap(vx,vz),yard=vx>-300&&vx<215&&vz>52&&vz<150,grass=ins?!yard:(dist>150&&vnoise(vx*0.012+vz*0.017+40)>0.45);
      if(grass) col.push(0.105*v,0.150*v,0.046*v);else col.push(0.128*v,0.130*v,0.136*v);
      if(r<n-1&&c<n-1) idx.push(vi,vi+n,vi+1,vi+1,vi+n,vi+n+1);
    }
    var g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(idx);g.computeVertexNormals();
    var dc=document.createElement('canvas');dc.width=dc.height=512;var q=dc.getContext('2d');q.fillStyle='#dcdcdc';q.fillRect(0,0,512,512);mottle(q,512,26,0.015,0.04);
    for(var s=0;s<9000;s++){var l=Math.random()<0.5?90+Math.random()*60:220+Math.random()*35;q.fillStyle='rgba('+(l|0)+','+(l|0)+','+(l|0)+',0.35)';q.fillRect(Math.random()*512,Math.random()*512,1.5,1.5+Math.random()*4);}
    var m=new THREE.Mesh(g,std({vertexColors:true,map:srgbTex(dc),roughness:1,metalness:0}));m.receiveShadow=true;scene.add(m);
    // Outer plain runs into the haze so the ground always meets the horizon.
    var og=new THREE.RingGeometry(TER/2-60,3500,64,1);og.rotateX(-Math.PI/2);
    var om=new THREE.Mesh(og,std({color:new THREE.Color(0.13,0.135,0.13),roughness:1}));om.position.set(cx,-1.35,cz);scene.add(om);
  })();

  // Tokyo street circuit: continuous building walls line the track in three districts
  // (Neo-Shinjuku towers / izakaya alley / Shibuya media), with masked gaps reserved for
  // grandstands, light towers, the pit complex and the trackside landmarks. blocked[] holds
  // reservations; walled[] records where facades actually landed so billboards and street
  // furniture can key off real coverage.
  var unit=new THREE.BoxGeometry(1,1,1);
  var beaconMat=new THREE.MeshBasicMaterial({color:0xff1e3c,fog:false});
  var SEG_LEN=waypoints[0].distanceTo(waypoints[1]);
  var blocked=[new Uint8Array(N),new Uint8Array(N)];
  var walled=[new Uint8Array(N),new Uint8Array(N)];
  function blockArc(side,wpI,halfWp){
    var si=(side>0)?0:1;
    for(var bi=-halfWp;bi<=halfWp;bi++)blocked[si][((wpI+bi)%N+N)%N]=1;
  }
  STANDS.forEach(function(gs){blockArc(gs[1],gs[0],Math.ceil((gs[2]*0.5+10)/SEG_LEN));});
  TOWERS.forEach(function(twI,ti2){blockArc((ti2%2===0)?1:-1,twI,5);});
  blockArc(1,TORII_WP,4);blockArc(-1,TORII_WP,4);
  GANTRY_WPS.forEach(function(g){blockArc(1,g,3);blockArc(-1,g,3);});
  blockArc(1,MEDIA_WP,9);
  // Pit complex, plus the corridors of the entry and exit roads.
  function inPitRect(x,z){
    if(x>-315&&x<330&&z>38&&z<104) return true;
    for(var pi=0;pi<=PIT_SEGS;pi+=4){var dx=pitPts[pi].x-x,dz=pitPts[pi].z-z;if(dx*dx+dz*dz<169) return true;}
    return false;
  }
  // True when (x,z) sits clear of the racing surface by `margin` units beyond the
  // track edge. Coarse full-loop scan (build-time only) so a prop projected off one
  // waypoint can't land on a neighbouring track section on a tight inside corner.
  function clearsTrack(x,z,margin){
    var lim=TW*0.5+CURB+(margin||0);lim*=lim;
    for(var wi=0;wi<N;wi+=3){
      var dx=x-waypoints[wi].x,dz=z-waypoints[wi].z;
      if(dx*dx+dz*dz<lim)return false;
    }
    return true;
  }
  var DISTRICTS=[
    {a:60,b:wpNear(322,580),face:30,w0:18,w1:24,f0:6,f1:12,depth:16,sg:1},
    {a:wpNear(322,580),b:wpNear(-300,554),face:25,w0:12,w1:15,f0:2,f1:4,depth:10,sg:3},
    {a:wpNear(-300,554),b:N-60,face:28,w0:16,w1:20,f0:4,f1:9,depth:13,sg:2}
  ];
  var UPPER_M=[0,1,2,3,4,5,6,7].map(floorTile);
  var SHOP_M=[0,1,2,3,4,5].map(function(v){var t=srgbTex(shopRow(v));return std({map:t,emissiveMap:t,emissive:new THREE.Color(1,0.94,0.86),emissiveIntensity:1.05,roughness:0.55});});
  var TRIM_M=[0xcfc8ba,0x6b6a6a,0x8d7b6a,0x43464c].map(function(h){return std({color:lc(h),roughness:0.85});});
  // Box whose UVs are laid out in metres (tile width tw, height th); caps get a flat texel.
  function facadeBox(d,h,w,tw,th,u0,v0){
    var g=new THREE.BoxGeometry(d,h,w),u=g.attributes.uv,k;
    for(k=0;k<u.count;k++){var f=k>>2,L=f<2?w:d;if(f===2||f===3)u.setXY(k,0.001,0.02);else u.setXY(k,u.getX(k)*Math.max(0.25,Math.round(L/tw*4)/4)+u0,u.getY(k)*h/th+(v0||0));}
    return g;
  }
  function placeBuilding(bx,bz,rotY,w,dst,mid,s){
    var y0=waypoints[mid].y-0.3,shopH=4.6,dep=dst.depth,sd=mid*61+s*7,vi=(srnd(sd)*8)|0,p2=wpPerp(mid),dd=wpDir(mid);
    var floors=Math.min(dst.f1,dst.f0+2*Math.floor(srnd(mid*13+s)*((dst.f1-dst.f0)/2+1))),upH=floors*3.2,tm=TRIM_M[(srnd(sd+3)*4)|0],q;
    function put(g,m,along,y,out,shadow){var o=new THREE.Mesh(g,m);o.position.set(bx+dd.x*along-p2.x*s*out,y0+y,bz+dd.z*along-p2.z*s*out);o.rotation.y=rotY;o.castShadow=!!shadow;o.receiveShadow=true;scene.add(o);return o;}
    put(facadeBox(dep,shopH,w,36,shopH,Math.floor(srnd(sd+1)*8)/8),SHOP_M[(srnd(sd+2)*6)|0],0,shopH/2,0,true);
    put(facadeBox(dep*0.96,upH,w*0.985,12,6.4,Math.floor(srnd(sd+31)*60),Math.floor(srnd(sd+32)*60)),UPPER_M[vi],0,shopH+upH/2,0,true);
    put(new THREE.BoxGeometry(dep+1.6,0.30,w),tm,0,shopH+0.1,0,true);
    put(new THREE.BoxGeometry(dep+0.3,1.0,w+0.05),tm,0,shopH+upH+0.4,0,true);
    if(vi===0||vi===3||vi===5){   // balconies
      var bw=w/Math.max(2,Math.round(w/6));
      for(var fl=1;fl<floors;fl++)for(q=0;q<Math.round(w/bw);q++){if(srnd(sd+fl*3+q*11)<0.35)continue;var al=-w/2+bw*(q+0.5);
        put(new THREE.BoxGeometry(1.1,0.14,bw*0.72),tm,al,shopH+fl*3.2+0.05,dep*0.48+0.5);put(new THREE.BoxGeometry(0.06,0.85,bw*0.72),TRIM_M[3],al,shopH+fl*3.2+0.5,dep*0.48+1.0);}
    }
    put(new THREE.BoxGeometry(dep*0.4,2.6,w*0.32),tm,(srnd(sd+5)-0.5)*w*0.4,shopH+upH+1.3,0);
    if(srnd(sd+6)<0.5){var tk=put(new THREE.CylinderGeometry(1.1,1.1,2.4,10),TRIM_M[1],(srnd(sd+7)-0.5)*w*0.6,shopH+upH+2.4,-dep*0.2);}
    if(floors>=11){put(new THREE.CylinderGeometry(0.10,0.22,8,6),TRIM_M[3],0,shopH+upH+6,0);var bc=put(new THREE.SphereGeometry(0.28,8,6),beaconMat,0,shopH+upH+10,0);bc.receiveShadow=false;}
    if(floors>=4&&srnd(sd+80)<(dst.back?0.16:0.42)){   // roof sign on a frame
      var rs=put(new THREE.BoxGeometry(0.35,1,1),roofAds[(srnd(sd+81)*roofAds.length)|0],0,shopH+upH+4.1,dep*0.38,true);rs.scale.set(1,4.2,Math.min(w*0.8,15));
      for(q=-1;q<=1;q+=2)put(new THREE.BoxGeometry(0.2,2.4,0.2),TRIM_M[3],q*w*0.28,shopH+upH+1.8,dep*0.36);}
    if(floors>=6&&srnd(sd+83)<0.34){var em=edgeM[(srnd(sd+84)*edgeM.length)|0];   // light strips down the corners
      for(q=-1;q<=1;q+=2)put(new THREE.BoxGeometry(0.16,upH,0.16),em,q*w*0.495,shopH+upH/2,dep*0.485);put(new THREE.BoxGeometry(0.16,0.16,w),em,0,shopH+upH+0.95,dep*0.5+0.16);}
    if(!dst.back&&floors<=6)for(q=0;q<5;q++)if(srnd(sd+q+90)<0.7)CITY.people.push([bx+dd.x*(srnd(sd+q+95)-0.5)*w*0.8-p2.x*s*(dep*0.42),y0+shopH+upH+0.55,bz+dd.z*(srnd(sd+q+95)-0.5)*w*0.8-p2.z*s*(dep*0.42),Math.atan2(-p2.x*s,-p2.z*s)]);
    if(dst.sg){var SPC=[[255,176,96],[255,196,128],[255,150,90],[255,90,190],[80,190,255],[240,240,255],[255,70,60]];
      for(q=-1;q<=1;q++) SPILL.push([bx+dd.x*q*w*0.33-p2.x*s*(dep*0.5+2.5),bz+dd.z*q*w*0.33-p2.z*s*(dep*0.5+2.5),11+srnd(sd+q+50)*5,SPC[(srnd(sd+q*3+60)*7)|0],0.45+srnd(sd+q+70)*0.4]);}
    var nS=Math.round(dst.sg*(0.5+srnd(mid*43+s)*0.8));
    for(q=0;q<nS;q++){
      var sh=Math.min(7.5,Math.max(3.6,upH-4)),la=(q%2?1:-1)*(0.20+srnd(mid*37+q)*0.24)*w;
      var sg=put(unit,signPool[((mid*7+q*5+s)%12+12)%12],la,shopH+upH*0.55,dep*0.48+0.95,true);sg.scale.set(1.5,sh,0.28);
      put(new THREE.BoxGeometry(1.0,0.10,0.10),TRIM_M[3],la,shopH+upH*0.55+sh*0.4,dep*0.48+0.3);
    }
  }
  var roofAds=[['#07122e','#ffffff','東京'],['#c3121c','#ffffff','カメラ'],['#0b0b10','#ffd21a','ホテル'],['#063b47','#7ff3ff','電器'],['#3a0730','#ff9be0','カラオケ'],['#f3efe4','#b3121a','寿司']].map(function(a){
    var c=document.createElement('canvas');c.width=512;c.height=160;var g=c.getContext('2d');g.fillStyle=a[0];g.fillRect(0,0,512,160);g.strokeStyle=a[1];g.lineWidth=6;g.strokeRect(9,9,494,142);
    g.fillStyle=a[1];g.font='900 104px '+JFONT;g.textAlign='center';g.textBaseline='middle';g.fillText(a[2],256,86);var t=srgbTex(c);return std({map:t,emissiveMap:t,emissive:new THREE.Color(1,1,1),emissiveIntensity:1.7,roughness:0.5});});
  var edgeM=[[1,0.62,0.28],[0.25,0.75,1],[1,0.30,0.62],[0.92,0.95,1]].map(function(c){return std({color:new THREE.Color(0.05,0.05,0.05),emissive:new THREE.Color(c[0],c[1],c[2]),emissiveIntensity:2.2});});
  var placedBlds=[];
  DISTRICTS.forEach(function(dst,di){
    [1,-1].forEach(function(s){
      var sideIdx=(s>0)?0:1;
      var cur=dst.a;
      while(cur<dst.b-4){
        if(blocked[sideIdx][cur]){cur++;continue;}
        var w=(srnd(cur*3+sideIdx)<0.5)?dst.w0:dst.w1;
        var span=Math.ceil(w/SEG_LEN);
        var hitBlock=false;
        for(var q2=cur;q2<=cur+span&&q2<dst.b;q2++){if(blocked[sideIdx][q2%N]){hitBlock=true;cur=q2+1;break;}}
        if(hitBlock)continue;
        var mid=(cur+(span>>1))%N,wp2=waypoints[mid],p3=wpPerp(mid),dd3=wpDir(mid);
        var off=dst.face+dst.depth*0.5;
        var bx=wp2.x+p3.x*s*off,bz=wp2.z+p3.z*s*off;
        var rotY=Math.atan2(dd3.x,dd3.z);
        var ok=true;
        // (1) pit complex + exit corridor exclusion: test all four footprint corners + center
        var hwF=w*0.5,hdF=dst.depth*0.5;
        var corners=[[1,1],[1,-1],[-1,1],[-1,-1],[0,0]];
        for(var pc=0;pc<corners.length&&ok;pc++){
          var ccx=bx+dd3.x*hwF*corners[pc][0]+p3.x*hdF*corners[pc][1];
          var ccz=bz+dd3.z*hwF*corners[pc][0]+p3.z*hdF*corners[pc][1];
          if(inPitRect(ccx,ccz))ok=false;
        }
        // (2) track clearance, sampled every 4th waypoint over the whole loop: front corners
        // must stay >= face-1.5 from any track section, and back corners must stay outside
        // the barrier zone of any OTHER section the building might back onto (>= 15)
        if(ok){
          var fOff=dst.face,bOffc=dst.face+dst.depth;
          var minD2=(dst.face-1.5)*(dst.face-1.5),minB2=15*15;
          var f1x=wp2.x+p3.x*s*fOff+dd3.x*hwF,f1z=wp2.z+p3.z*s*fOff+dd3.z*hwF;
          var f2x=wp2.x+p3.x*s*fOff-dd3.x*hwF,f2z=wp2.z+p3.z*s*fOff-dd3.z*hwF;
          var b1x=wp2.x+p3.x*s*bOffc+dd3.x*hwF,b1z=wp2.z+p3.z*s*bOffc+dd3.z*hwF;
          var b2x=wp2.x+p3.x*s*bOffc-dd3.x*hwF,b2z=wp2.z+p3.z*s*bOffc-dd3.z*hwF;
          for(var q3=0;q3<N&&ok;q3+=4){
            var wq=waypoints[q3];
            var dx1=wq.x-f1x,dz1=wq.z-f1z,dx2=wq.x-f2x,dz2=wq.z-f2z;
            if(dx1*dx1+dz1*dz1<minD2||dx2*dx2+dz2*dz2<minD2)ok=false;
            if(ok){
              var dx3=wq.x-b1x,dz3=wq.z-b1z,dx4=wq.x-b2x,dz4=wq.z-b2z;
              if(dx3*dx3+dz3*dz3<minB2||dx4*dx4+dz4*dz4<minB2)ok=false;
            }
          }
        }
        // (3) overlap vs every placed building (also catches infield collisions where two
        // track sections run close and their inner walls would interpenetrate)
        for(var nb=0;nb<placedBlds.length&&ok;nb++){
          var ob=placedBlds[nb],nbx=bx-ob.x,nbz=bz-ob.z;
          var minSep=0.5*(w+ob.w)+1;
          if(nbx*nbx+nbz*nbz<minSep*minSep)ok=false;
        }
        if(!ok){cur+=2;continue;}
        placeBuilding(bx,bz,rotY,w,dst,mid,s);
        for(var q4=cur;q4<=cur+span;q4++)walled[sideIdx][q4%N]=1;
        placedBlds.push({x:bx,z:bz,w:w});
        cur+=span+1;
        // inside-of-corner convergence: skip a few extra waypoints when the track bends
        // toward this side so parcels don't fold into each other (gaps read as alleys)
        var dA=wpDir(cur%N),dB=wpDir((cur+span)%N);
        var crossT=dA.x*dB.z-dA.z*dB.x;
        if(crossT*s>0)cur+=Math.ceil(Math.abs(crossT)*6);
      }
    });
  });
  // An elevated expressway circles the lap behind the front row, with a street underneath it.
  (function(){
    var pts=[];
    for(var i=0;i<N;i+=12){var w=waypoints[i],p=wpPerp(i),s=insideLap(w.x+p.x*24,w.z+p.z*24)?-1:1,x=w.x+p.x*s*62,z=w.z+p.z*s*62,md=1e9;
      for(var k=0;k<N;k+=4){var a=waypoints[k].x-x,b=waypoints[k].z-z;md=Math.min(md,a*a+b*b);}
      if(md>59*59) pts.push(new THREE.Vector3(x,0,z));}
    // smooth it, pushing any point that drifts inwards back out behind the buildings
    for(var it=0;it<14;it++){pts=pts.map(function(v,i){var a=pts[(i-1+pts.length)%pts.length],b=pts[(i+1)%pts.length],x=(a.x+v.x*2+b.x)/4,z=(a.z+v.z*2+b.z)/4,m=1e9,n=0;
      for(var k=0;k<N;k+=2){var dx=waypoints[k].x-x,dz=waypoints[k].z-z,d=dx*dx+dz*dz;if(d<m){m=d;n=k;}}m=Math.sqrt(m);
      if(m<62){x+=(x-waypoints[n].x)/m*(62-m);z+=(z-waypoints[n].z)/m*(62-m);}return new THREE.Vector3(x,0,z);});}
    CITY.setRing(new THREE.CatmullRomCurve3(pts,true,'centripetal'));
  })();
  // City blocks behind the front row, so no view ends in open ground.
  (function(){
    for(var gx=-26;gx<=26;gx++)for(var gz=-22;gz<=22;gz++){
      var k=gx*131+gz*17,x=WC.x+gx*36+(srnd(k)-0.5)*12,z=WC.z+gz*36+(srnd(k+1)-0.5)*12;
      if(insideLap(x,z)||srnd(k+2)<0.16) continue;
      var w=wpNear(x,z),t=waypoints[w],d=Math.hypot(t.x-x,t.z-z);if(d<74||d>330) continue;
      if(placedBlds.some(function(b){var a=b.x-x,c=b.z-z;return a*a+c*c<30*30;})||CITY.near(x,z,23)) continue;
      SPILL.push([x+18,z+18,22,srnd(k+9)<0.75?[255,180,105]:[170,205,255],0.75]);
      var far=Math.min(1,(d-74)/200),p=wpPerp(w),s=(x-t.x)*p.x+(z-t.z)*p.z>0?1:-1,dd=wpDir(w);
      placeBuilding(x,z,Math.atan2(dd.x,dd.z),20+srnd(k+3)*8,{face:0,f0:5,f1:Math.round(8+far*12),depth:16+srnd(k+4)*6,sg:0,back:1},w,s);
    }
  })();
  // Metres behind the nearest barrier, negative on the road side.
  function behindFence(x,z){var m=1e9,n=0;for(var k=0;k<N;k++){var dx=x-waypoints[k].x,dz=z-waypoints[k].z,d=dx*dx+dz*dz;if(d<m){m=d;n=k;}}
    var p=wpPerp(n),l=(x-waypoints[n].x)*p.x+(z-waypoints[n].z)*p.z;return Math.sqrt(m)-wallR(n,l>0?1:-1);}
  // Lamp posts light the park inside the lap and the open ground by the grandstands.
  (function(){
    var L=[],lM=std({color:new THREE.Color(1,1,1),emissive:new THREE.Color(1,0.78,0.48),emissiveIntensity:4.5}),pM=std({color:lc(0x2a2c30),roughness:0.7});
    for(var gx=-15;gx<=15;gx++)for(var gz=-10;gz<=10;gz++){var k=gx*57+gz*13,x=WC.x+gx*34+(srnd(k)-0.5)*14,z=WC.z+gz*34+(srnd(k+1)-0.5)*14,ins=insideLap(x,z);
      if(!ins&&(z>10||z<-62||x<-330||x>330)) continue;
      if(inPitRect(x,z)||!clearsTrack(x,z,16)||CITY.near(x,z,9)||placedBlds.some(function(b){var a=b.x-x,c=b.z-z;return a*a+c*c<260;})) continue;
      if(STANDS.some(function(s){var w=waypoints[s[0]],a=w.x-x,c=w.z-z;return a*a+c*c<(s[2]*0.5+26)*(s[2]*0.5+26);})) continue;
      L.push([x,z]);SPILL.push([x,z,24,srnd(k+3)<0.8?[255,205,140]:[190,215,255],0.62]);}
    [[new THREE.CylinderGeometry(0.06,0.10,5,6),pM,2.0],[new THREE.SphereGeometry(0.27,10,8),lM,4.7]].forEach(function(d){
      var m=new THREE.InstancedMesh(d[0],d[1],L.length),o=new THREE.Object3D();L.forEach(function(q,i){o.position.set(q[0],d[2]-0.3,q[1]);o.updateMatrix();m.setMatrixAt(i,o.matrix);});m.frustumCulled=false;scene.add(m);});
    for(var i=8;i<N;i+=5)[1,-1].forEach(function(e){var q=e>0?0:1,k=i*3+q;if(blocked[q][i]||GAP[q][i]||srnd(k)>0.42||e<0&&(i<130||i>PIT_ENTRY_TI-4)) return;
      var n=1+(srnd(k+1)*4|0),w=waypoints[i],p=wpPerp(i),d=wpDir(i);
      for(var j=0;j<n;j++){var o=e*(wallR(i,e)+1.5+srnd(k+j+4)*1.5),l=(j-n/2)*0.75,x=w.x+p.x*o+d.x*l,z=w.z+p.z*o+d.z*l;if(inPitRect(x,z)||behindFence(x,z)<0.9) continue;
        CITY.people.push([x,w.y-0.02,z,Math.atan2(-p.x*e,-p.z*e)+(srnd(k+j+9)-0.5)*0.9]);}});
  })();
  // Tokyo street furniture in the sidewalk zone between barrier and facades: power poles
  // strung with sagging cables (one LineSegments draw call), vending machines glowing by the
  // storefronts, lantern strings in the izakaya district and two kanji wayfinding gantries.
  (function(){
    function districtAt(wpI){
      for(var di=0;di<DISTRICTS.length;di++){if(wpI>=DISTRICTS[di].a&&wpI<DISTRICTS[di].b)return DISTRICTS[di];}
      return null;
    }
    var mPole=new THREE.MeshStandardMaterial({color:0x2a2c30,roughness:0.85,metalness:0.15});
    var poleGeo=new THREE.CylinderGeometry(0.16,0.22,8.5,6);
    var armGeo=new THREE.BoxGeometry(2.0,0.16,0.16);
    var cablePts=[];
    var prevTop=[null,null];
    for(var pi=0;pi<N;pi+=28){
      var dstP=districtAt(pi);if(!dstP)continue;
      var sP=((pi/28)|0)%2===0?1:-1,siP=(sP>0)?0:1;
      if(blocked[siP][pi]&&!walled[siP][pi]){prevTop[siP]=null;continue;}
      var wpP=waypoints[pi],ppP=wpPerp(pi);
      var pxP=wpP.x+ppP.x*sP*(dstP.face-2),pzP=wpP.z+ppP.z*sP*(dstP.face-2);
      if(inPitRect(pxP,pzP)||!clearsTrack(pxP,pzP,BH+0.5)){prevTop[siP]=null;continue;}
      var pole=new THREE.Mesh(poleGeo,mPole);
      pole.position.set(pxP,wpP.y+4.25,pzP);scene.add(pole);
      var arm=new THREE.Mesh(armGeo,mPole);
      var ddP=wpDir(pi);
      arm.position.set(pxP,wpP.y+7.6,pzP);arm.rotation.y=Math.atan2(ddP.x,ddP.z);scene.add(arm);
      var arm2=new THREE.Mesh(armGeo,mPole);
      arm2.position.set(pxP,wpP.y+6.8,pzP);arm2.rotation.y=Math.atan2(ddP.x,ddP.z);scene.add(arm2);
      var top={x:pxP,y:wpP.y+8.3,z:pzP};
      var pv=prevTop[siP];
      if(pv){
        var spanD=Math.sqrt((top.x-pv.x)*(top.x-pv.x)+(top.z-pv.z)*(top.z-pv.z));
        if(spanD<28*SEG_LEN*1.7){
          for(var cseg=0;cseg<4;cseg++){
            var t0=cseg/4,t1=(cseg+1)/4;
            var sag0=0.9*4*t0*(1-t0),sag1=0.9*4*t1*(1-t1);
            cablePts.push(pv.x+(top.x-pv.x)*t0,pv.y+(top.y-pv.y)*t0-sag0,pv.z+(top.z-pv.z)*t0,
                          pv.x+(top.x-pv.x)*t1,pv.y+(top.y-pv.y)*t1-sag1,pv.z+(top.z-pv.z)*t1);
          }
        }
      }
      prevTop[siP]=top;
    }
    if(cablePts.length){
      var cGeo=new THREE.BufferGeometry();
      cGeo.setAttribute('position',new THREE.Float32BufferAttribute(cablePts,3));
      scene.add(new THREE.LineSegments(cGeo,new THREE.LineBasicMaterial({color:0x05060a})));
    }
    // street lamps between fence and shops, and cars parked at the kerb
    var lampP=[],lM=std({color:new THREE.Color(1,1,1),emissive:new THREE.Color(1,0.74,0.42),emissiveIntensity:5});
    for(var sl=3;sl<N;sl+=11){var dS=districtAt(sl);if(!dS) continue;
      [1,-1].forEach(function(e){var q=e>0?0:1;if(!walled[q][sl]) return;var w=waypoints[sl],p=wpPerp(sl),d=wpDir(sl);
        function at(o){return [w.x+p.x*e*o,w.z+p.z*e*o];}
        var a=at(dS.face-5.2);if(inPitRect(a[0],a[1])||!clearsTrack(a[0],a[1],BH+wallAt(sl,e)-TW/2-CURB+1.5)) return;
        if(((sl/11|0)+q)%2===0){lampP.push([a[0],w.y,a[1]]);SPILL.push([a[0],a[1],15,[255,190,120],0.8]);}
        else if(srnd(sl*7+q)<0.8&&dS.face>=28){var b=at(dS.face-4.4);if(behindFence(b[0],b[1])<3) return;CITY.parked.push([b[0],w.y-0.05,b[1],Math.atan2(d.x,d.z)+(srnd(sl)<0.5?Math.PI:0),srnd(sl*3+q)]);}
      });}
    [[new THREE.CylinderGeometry(0.06,0.10,5.6,6),mPole,2.8],[new THREE.SphereGeometry(0.24,10,8),lM,5.7]].forEach(function(d){
      var m=new THREE.InstancedMesh(d[0],d[1],lampP.length),o=new THREE.Object3D();lampP.forEach(function(q,i){o.position.set(q[0],q[1]+d[2],q[2]);o.updateMatrix();m.setMatrixAt(i,o.matrix);});m.frustumCulled=false;scene.add(m);});
    // vending machines: warm-lit boxes against the storefronts, facing the street
    function vendCanvas(bg,word){
      var c=document.createElement('canvas');c.width=64;c.height=96;var g=c.getContext('2d');
      g.fillStyle=bg;g.fillRect(0,0,64,96);
      g.fillStyle='rgba(255,255,255,0.92)';g.fillRect(6,8,52,34);
      g.fillStyle='#15171c';g.font='700 13px '+JFONT;g.textAlign='center';g.textBaseline='middle';
      g.fillText(word,32,25);
      for(var vr=0;vr<2;vr++)for(var vc=0;vc<3;vc++){g.fillStyle='rgba(20,24,30,0.85)';g.fillRect(9+vc*17,48+vr*16,14,12);}
      g.fillStyle='rgba(0,0,0,0.4)';g.fillRect(0,82,64,14);
      return c;
    }
    var vendMats=[['#d22a35','コーラ'],['#f2f2f4','ドリンク']].map(function(vd){
      var t=new THREE.CanvasTexture(vendCanvas(vd[0],vd[1]));
      return new THREE.MeshStandardMaterial({color:0xffffff,map:t,emissiveMap:t,emissive:0xffffff,emissiveIntensity:0.8,roughness:0.6,metalness:0.2});
    });
    var vendGeo=new THREE.BoxGeometry(0.95,1.7,0.85);
    for(var vi2=7;vi2<N;vi2+=35){
      var dstV=districtAt(vi2);if(!dstV)continue;
      [1,-1].forEach(function(sV){
        var siV=(sV>0)?0:1;
        if(!walled[siV][vi2])return;
        var wpV=waypoints[vi2],ppV=wpPerp(vi2);
        var vxV=wpV.x+ppV.x*sV*(dstV.face-1.3),vzV=wpV.z+ppV.z*sV*(dstV.face-1.3);
        if(inPitRect(vxV,vzV)||!clearsTrack(vxV,vzV,BH+0.3))return;
        var vm=new THREE.Mesh(vendGeo,vendMats[(vi2+siV)%2]);
        vm.position.set(vxV,wpV.y+0.85,vzV);
        vm.rotation.y=Math.atan2(-ppV.x*sV,-ppV.z*sV);scene.add(vm);
      });
    }
    // izakaya lantern strings (D2 only): warm paper-lantern rows on a shallow sag
    var lanGeo=new THREE.SphereGeometry(0.28,8,6);
    var lanMat=new THREE.MeshStandardMaterial({color:0xFF8C42,emissive:0xFF8C42,emissiveIntensity:1.6,roughness:0.6});
    var lanPole=new THREE.CylinderGeometry(0.07,0.09,3.2,5);
    for(var li=DISTRICTS[1].a+5;li<DISTRICTS[1].b;li+=45){
      var dstL=districtAt(li);if(!dstL)continue;
      var sL=((li/45)|0)%2===0?1:-1,siL=(sL>0)?0:1;
      if(!walled[siL][li])continue;
      var wpL=waypoints[li],ppL=wpPerp(li),ddL=wpDir(li);
      var lxL=wpL.x+ppL.x*sL*(dstL.face-3),lzL=wpL.z+ppL.z*sL*(dstL.face-3);
      if(inPitRect(lxL,lzL)||!clearsTrack(lxL,lzL,BH+0.3))continue;
      var pA=new THREE.Mesh(lanPole,mPole),pB=new THREE.Mesh(lanPole,mPole);
      pA.position.set(lxL-ddL.x*3,wpL.y+1.6,lzL-ddL.z*3);scene.add(pA);
      pB.position.set(lxL+ddL.x*3,wpL.y+1.6,lzL+ddL.z*3);scene.add(pB);
      for(var ln2=0;ln2<7;ln2++){
        var tL=ln2/6;
        var lan=new THREE.Mesh(lanGeo,lanMat);
        lan.position.set(lxL+ddL.x*(tL-0.5)*6,wpL.y+3.0-0.5*4*tL*(1-tL),lzL+ddL.z*(tL-0.5)*6);
        scene.add(lan);
      }
    }
    // kanji wayfinding gantries spanning the verge (wp 250 / 715), start-gantry family
    function wayBoard(){
      var c=document.createElement('canvas');c.width=512;c.height=128;var g=c.getContext('2d');
      g.fillStyle='#0b3d2e';g.fillRect(0,0,512,128);
      g.strokeStyle='rgba(255,255,255,0.85)';g.lineWidth=5;g.strokeRect(8,8,496,112);
      g.fillStyle='#ffffff';g.font='700 40px '+JFONT;g.textAlign='center';g.textBaseline='middle';
      g.fillText('新宿 Shinjuku ↑',256,40);
      g.font='700 34px '+JFONT;
      g.fillText('渋谷 Shibuya →',256,90);
      return new THREE.CanvasTexture(c);
    }
    var wbTex=wayBoard();
    var wbMat=new THREE.MeshStandardMaterial({color:0xffffff,map:wbTex,emissiveMap:wbTex,emissive:0xffffff,emissiveIntensity:0.7,roughness:0.6,metalness:0.2});
    GANTRY_WPS.forEach(function(gwp){
      var wpG=waypoints[gwp],ppG=wpPerp(gwp),ddG=wpDir(gwp);
      var gOff=TW*0.5+CURB+BH+1.2;
      var gxA=wpG.x+ppG.x*gOff,gzA=wpG.z+ppG.z*gOff;
      var gxB=wpG.x-ppG.x*gOff,gzB=wpG.z-ppG.z*gOff;
      if(inPitRect(gxA,gzA)||inPitRect(gxB,gzB))return;
      var postG=new THREE.CylinderGeometry(0.22,0.3,10.5,7);
      var pgA=new THREE.Mesh(postG,mPole),pgB=new THREE.Mesh(postG,mPole);
      pgA.position.set(gxA,wpG.y+5.25,gzA);scene.add(pgA);
      pgB.position.set(gxB,wpG.y+5.25,gzB);scene.add(pgB);
      var bar=new THREE.Mesh(unit,mPole);
      bar.position.set(wpG.x,wpG.y+10.2,wpG.z);
      bar.scale.set(gOff*2,0.35,0.35);bar.rotation.y=Math.atan2(ddG.x,ddG.z);scene.add(bar);
      var board=new THREE.Mesh(unit,wbMat);
      board.position.set(wpG.x,wpG.y+8.9,wpG.z);
      board.scale.set(9,2.2,0.2);board.rotation.y=Math.atan2(ddG.x,ddG.z);scene.add(board);
    });
  })();

  (function(){
    // Distant skyline: hazy towers in ward-like clusters, a few windows already lit.
    function tex(base,rows){
      var c=document.createElement('canvas'),e=document.createElement('canvas');c.width=e.width=256;c.height=e.height=512;var g=c.getContext('2d'),l=e.getContext('2d');
      g.fillStyle=base;g.fillRect(0,0,256,512);l.fillStyle='#000';l.fillRect(0,0,256,512);
      var ch=512/rows;for(var y=0;y<rows;y++)for(var x=0;x<16;x++){
        g.fillStyle='rgba(38,50,72,'+(0.55+Math.random()*0.3).toFixed(2)+')';g.fillRect(x*16+2,y*ch+3,12,ch-6);
        l.fillStyle='#fff';l.fillRect(x*16+2,y*ch+3,12,ch-6);}
      return windows(std({map:srgbTex(c),emissiveMap:srgbTex(e),emissive:new THREE.Color(1,1,1),emissiveIntensity:1.5,roughness:0.5}),16,rows,0.36,rows%8===0?1:0);
    }
    var mats=[tex('#8a8f9a',32),tex('#9b8d84',28),tex('#6f7a8c',40),tex('#a7a29a',30),tex('#7d7480',36)];
    for(var k=0;k<120;k++){
      var ang=[0.45,1.42,2.30,3.35,4.30,5.35][k%6]+(srnd(k*17+3)-0.5)*0.62,rad=880+srnd(k*23+7)*420,x=WC.x+Math.cos(ang)*rad,z=WC.z+Math.sin(ang)*rad;
      var slim=srnd(k*29+1)<0.5,w=slim?22+srnd(k*31)*16:38+srnd(k*31)*34,d=slim?22+srnd(k*37)*16:38+srnd(k*37)*30,h=slim?110+srnd(k*41)*srnd(k*43)*230:45+srnd(k*41)*90,m=mats[k%5];
      function blk(bw,bh,bd,y){var g=facadeBox(bd,bh,bw,48,102,(k*7)%50,(k*13)%50),o=new THREE.Mesh(g,m);o.position.set(x,y+bh/2-4,z);o.rotation.y=-ang;scene.add(o);}
      blk(w,h,d,0);if(slim){blk(w*0.72,h*0.16,d*0.72,h);var an=new THREE.Mesh(new THREE.CylinderGeometry(0.3,0.9,26,5),TRIM_M[3]);an.position.set(x,h*1.16+9,z);scene.add(an);if(h>190){var b2=new THREE.Mesh(new THREE.SphereGeometry(1.2,8,6),beaconMat);b2.position.set(x,h*1.16+22,z);scene.add(b2);}}
      else blk(w*0.4,6,d*0.4,h);
      if(srnd(k*47)<0.6){var cr=new THREE.Mesh(new THREE.BoxGeometry(d+0.8,srnd(k*53)<0.5?1.6:4,w+0.8),edgeM[(srnd(k*59)*4)|0]);cr.position.set(x,h-7,z);cr.rotation.y=-ang;scene.add(cr);}
      if(h>130)[-1,1].forEach(function(e){var a=new THREE.Mesh(new THREE.SphereGeometry(1.1,6,5),beaconMat);a.position.set(x+Math.sin(ang)*e*w*0.45,h-2,z-Math.cos(ang)*e*w*0.45);scene.add(a);});
    }
    // Trees: parkland in the infield, a few along the outer verges
    var spots=[];
    for(k=0;k<2600&&spots.length<330;k++){
      var tx=WC.x+(srnd(k*3.1)-0.5)*1050,tz=WC.z+(srnd(k*5.7+2)-0.5)*760;
      if(!insideLap(tx,tz)&&srnd(k)>0.25) continue;
      if(tz>15&&tz<160&&tx>-340&&tx<345||inPitRect(tx,tz)||!clearsTrack(tx,tz,24)) continue;
      if(placedBlds.some(function(b){var a=b.x-tx,c=b.z-tz;return a*a+c*c<340;})) continue;
      if(STANDS.some(function(s){var w=waypoints[s[0]],a=w.x-tx,c=w.z-tz;return a*a+c*c<(s[2]*0.6+34)*(s[2]*0.6+34);})) continue;
      spots.push([tx,tz,srnd(k*9+4)]);
    }
    [0,1].forEach(function(v){
      var pos=[],nor=[],col=[];
      function blob(cx,cy,cz,r,q,c0){var g=new THREE.IcosahedronGeometry(1,2),a=g.attributes.position;
        for(var j=0;j<a.count;j++){var X=a.getX(j),Y=a.getY(j),Z=a.getZ(j),n=1+0.24*(Math.sin(X*5.1+q)*Math.sin(Y*4.7+q*2)+Math.sin(Z*6.3+q*3)*0.6);
          pos.push(cx+X*r*n,cy+Y*r*0.82*n,cz+Z*r*n);nor.push(X*0.8,Y*0.8+0.25,Z*0.8);var t=(0.55+0.45*(Y*0.5+0.5))*(0.8+0.35*srnd(((X*37+Y*91+Z*53)*9)|0));col.push(c0[0]*t,c0[1]*t,c0[2]*t);}}
      var tr=new THREE.CylinderGeometry(0.12,0.24,3.2,6).toNonIndexed(),a=tr.attributes.position,b=tr.attributes.normal;
      for(var j=0;j<a.count;j++){pos.push(a.getX(j),a.getY(j)+1.4,a.getZ(j));nor.push(b.getX(j),b.getY(j),b.getZ(j));col.push(0.07,0.048,0.033);}
      var cc=v?[0.10,0.135,0.036]:[0.055,0.105,0.034];
      blob(0,4.6,0,1.9,v,cc);blob(1.2,4.0,0.5,1.35,v+2,cc);blob(-1.0,4.2,-0.8,1.45,v+4,cc);blob(0.1,5.8,0.3,1.3,v+6,cc);
      var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      var set=spots.filter(function(s,k){return k%2===v;}),im=new THREE.InstancedMesh(g,std({vertexColors:true,roughness:0.95}),set.length),d=new THREE.Object3D();
      set.forEach(function(s,k){d.position.set(s[0],-0.7,s[1]);d.rotation.y=s[2]*6.3;d.scale.setScalar(0.95+s[2]*0.75);d.updateMatrix();im.setMatrixAt(k,d.matrix);});
      im.castShadow=im.receiveShadow=true;im.frustumCulled=false;scene.add(im);
    });
  })();
  (function(){
    // Tokyo Tower: red/white lattice landmark on the skyline at the reserved azimuth —
    // 4 tilted legs, cross-brace rings, two observation decks and a beaconed mast. Emissive
    // tints keep it readable through the fog without real lights.
    var TX=640,TZ=-330,TY=-3;
    var mOr=new THREE.MeshStandardMaterial({color:0xE8492A,emissive:0xFF6A2C,emissiveIntensity:1.5,roughness:0.6,metalness:0.3});
    var mWh=new THREE.MeshStandardMaterial({color:0xF4F1E8,emissive:0xFFE2B8,emissiveIntensity:1.6,roughness:0.6,metalness:0.2});
    var legGeo=new THREE.CylinderGeometry(1.6,3.2,126,6);
    [[1,1],[1,-1],[-1,1],[-1,-1]].forEach(function(lc){
      var x0=TX+lc[0]*34,z0=TZ+lc[1]*34,x1=TX+lc[0]*7,z1=TZ+lc[1]*7;
      var leg=new THREE.Mesh(legGeo,mOr);
      leg.position.set((x0+x1)/2,TY+60,(z0+z1)/2);
      var dy=120,dxl=x1-x0,dzl=z1-z0;
      leg.rotation.z=Math.atan2(dxl,dy);leg.rotation.x=-Math.atan2(dzl,Math.sqrt(dy*dy+dxl*dxl));
      scene.add(leg);
    });
    for(var br=0;br<4;br++){
      var by=TY+24+br*24,hwB=30-(br*22/3);
      var brMat=(br%2===0)?mWh:mOr;
      [[TX,TZ-hwB,hwB*2,1],[TX,TZ+hwB,hwB*2,1],[TX-hwB,TZ,1,hwB*2],[TX+hwB,TZ,1,hwB*2]].forEach(function(ed){
        var brc=new THREE.Mesh(unit,brMat);
        brc.position.set(ed[0],by,ed[1]);
        brc.scale.set(ed[2],1.0,ed[3]);
        scene.add(brc);
      });
    }
    var deck=new THREE.Mesh(unit,mWh);
    deck.position.set(TX,TY+125,TZ);deck.scale.set(22,9,22);scene.add(deck);
    var deckBand=new THREE.Mesh(unit,mOr);
    deckBand.position.set(TX,TY+129,TZ);deckBand.scale.set(23,1.6,23);scene.add(deckBand);
    var mast1=new THREE.Mesh(new THREE.CylinderGeometry(4.5,7,54,6),mOr);
    mast1.position.set(TX,TY+156,TZ);scene.add(mast1);
    var deck2=new THREE.Mesh(unit,mWh);
    deck2.position.set(TX,TY+183,TZ);deck2.scale.set(10,5,10);scene.add(deck2);
    var mast2=new THREE.Mesh(new THREE.CylinderGeometry(0.9,2.2,40,5),mOr);
    mast2.position.set(TX,TY+205,TZ);scene.add(mast2);
    var tBeac=new THREE.Mesh(new THREE.SphereGeometry(1.6,8,6),new THREE.MeshBasicMaterial({color:0xff2030,fog:false}));
    tBeac.position.set(TX,TY+226,TZ);scene.add(tBeac);
  })();
  (function(){
    // Giant vermilion torii gate spanning the track in the izakaya district (wp 352, arc
    // reserved in the mask). Legs sit outside the barriers, lowest beam ~8.6u over the road.
    var gwp=TORII_WP,wpT=waypoints[gwp],ppT=wpPerp(gwp),ddT=wpDir(gwp);
    var rotT=Math.atan2(ddT.x,ddT.z);
    var legOff=TW*0.5+CURB+BH+2;
    var mVer=new THREE.MeshStandardMaterial({color:0xD93A2B,emissive:0xFF4830,emissiveIntensity:0.85,roughness:0.55,metalness:0.15});
    var mInk=new THREE.MeshStandardMaterial({color:0x14161c,roughness:0.7,metalness:0.3});
    var legG=new THREE.CylinderGeometry(1.1,1.4,12.5,10);
    [1,-1].forEach(function(sT){
      var leg=new THREE.Mesh(legG,mVer);
      leg.position.set(wpT.x+ppT.x*sT*legOff,wpT.y+6.25,wpT.z+ppT.z*sT*legOff);
      scene.add(leg);
    });
    var nuki=new THREE.Mesh(unit,mVer);
    nuki.position.set(wpT.x,wpT.y+9.2,wpT.z);
    nuki.scale.set(legOff*2+2,1.2,1.1);nuki.rotation.y=rotT;scene.add(nuki);
    var shimaki=new THREE.Mesh(unit,mInk);
    shimaki.position.set(wpT.x,wpT.y+11.4,wpT.z);
    shimaki.scale.set(legOff*2+3,1.0,1.4);shimaki.rotation.y=rotT;scene.add(shimaki);
    var kasagi=new THREE.Mesh(unit,mVer);
    kasagi.position.set(wpT.x,wpT.y+12.6,wpT.z);
    kasagi.scale.set(legOff*2+7.2,1.5,1.6);kasagi.rotation.y=rotT;scene.add(kasagi);
    var plq=document.createElement('canvas');plq.width=64;plq.height=96;var pg=plq.getContext('2d');
    pg.fillStyle='#101216';pg.fillRect(0,0,64,96);
    pg.strokeStyle='#c8a44a';pg.lineWidth=4;pg.strokeRect(4,4,56,88);
    pg.fillStyle='#f2ead8';pg.font='900 34px '+JFONT;pg.textAlign='center';pg.textBaseline='middle';
    pg.fillText('東',32,30);pg.fillText('京',32,66);
    var plqTex=new THREE.CanvasTexture(plq);
    var plaque=new THREE.Mesh(unit,new THREE.MeshStandardMaterial({color:0xffffff,map:plqTex,emissiveMap:plqTex,emissive:0xffffff,emissiveIntensity:0.6,roughness:0.6}));
    plaque.position.set(wpT.x,wpT.y+10.4,wpT.z);
    plaque.scale.set(1.4,1.8,0.5);plaque.rotation.y=rotT;scene.add(plaque);
  })();
  (function(){
    // Shibuya media wall: a 12-floor host tower at wp 605 carrying a giant animated screen.
    // Four pre-rendered frames cycle by swapping map/emissiveMap on the already-uploaded
    // textures — same no-needsUpdate trick as the sponsor boards (avoids shader recompiles).
    var mwp=MEDIA_WP,sM=1,wpM=waypoints[mwp],ppM=wpPerp(mwp),ddM=wpDir(mwp);
    var dstM={face:25,w0:30,w1:30,f0:12,f1:12,depth:14,sg:0};
    var offM=dstM.face+dstM.depth*0.5;
    var bxM=wpM.x+ppM.x*sM*offM,bzM=wpM.z+ppM.z*sM*offM;
    placeBuilding(bxM,bzM,Math.atan2(ddM.x,ddM.z),30,dstM,mwp,sM);
    for(var qm=mwp-9;qm<=mwp+9;qm++)walled[0][((qm%N)+N)%N]=1;
    function frame(draw){
      var c=document.createElement('canvas');c.width=512;c.height=288;var g=c.getContext('2d');
      g.fillStyle='#060608';g.fillRect(0,0,512,288);
      draw(g);
      g.fillStyle='rgba(0,0,0,0.22)';
      for(var sl=0;sl<288;sl+=6)g.fillRect(0,sl,512,2);
      return new THREE.CanvasTexture(c);
    }
    var frames=[
      frame(function(g){
        g.fillStyle='#e94fd8';g.font='900 120px '+JFONT;g.textAlign='center';g.textBaseline='middle';
        g.fillText('トーキョー',256,144);
        g.strokeStyle='rgba(233,79,216,0.6)';g.lineWidth=6;g.strokeRect(16,16,480,256);
      }),
      frame(function(g){
        g.fillStyle='#0A1530';g.fillRect(0,0,512,288);
        g.fillStyle='#D7202E';
        for(var ch=0;ch<5;ch++){g.beginPath();g.moveTo(40+ch*90,250);g.lineTo(85+ch*90,60);g.lineTo(130+ch*90,250);g.lineTo(108+ch*90,250);g.lineTo(85+ch*90,140);g.lineTo(62+ch*90,250);g.closePath();g.fill();}
        g.fillStyle='#ffffff';g.font='900 54px Arial,sans-serif';g.textAlign='center';
        g.fillText('RED BULL RACING',256,52);
      }),
      frame(function(g){
        g.strokeStyle='#22d3ee';g.lineWidth=10;
        for(var wv=0;wv<4;wv++){
          g.beginPath();
          for(var wx2=0;wx2<=512;wx2+=16)g.lineTo(wx2,150+wv*26-60*Math.sin(wx2/512*Math.PI*2+wv*0.8));
          g.stroke();
        }
        g.fillStyle='#ffffff';g.font='900 88px '+JFONT;g.textAlign='center';g.textBaseline='middle';
        g.fillText('東京GP',256,84);
      }),
      frame(function(g){
        g.fillStyle='#f2ead8';g.fillRect(0,0,512,288);
        g.fillStyle='#d22a35';
        for(var ra=0;ra<12;ra++){
          var a0=ra/12*Math.PI*2,a1=a0+0.13;
          g.beginPath();g.moveTo(256,144);
          g.lineTo(256+Math.cos(a0)*400,144+Math.sin(a0)*400);
          g.lineTo(256+Math.cos(a1)*400,144+Math.sin(a1)*400);
          g.closePath();g.fill();
        }
        g.beginPath();g.arc(256,144,58,0,6.283);g.fill();
      })
    ];
    // Pre-upload all four frames so the first swap cycle does not hitch on a GPU upload.
    frames.forEach(function(t){if(renderer.initTexture)renderer.initTexture(t);});
    var scrMat=new THREE.MeshStandardMaterial({color:0x111111,map:frames[0],emissiveMap:frames[0],emissive:0xffffff,emissiveIntensity:1.25,roughness:0.4,metalness:0.1});
    scrMat.userData.live=1;
    var scr=new THREE.Mesh(new THREE.PlaneGeometry(24,13),scrMat);
    var scrOff=dstM.face-0.4;
    scr.position.set(wpM.x+ppM.x*sM*scrOff,wpM.y+13.5,wpM.z+ppM.z*sM*scrOff);
    scr.rotation.y=Math.atan2(-ppM.x*sM,-ppM.z*sM);
    scene.add(scr);
    var scrFrame=new THREE.Mesh(unit,new THREE.MeshStandardMaterial({color:0x0c0d12,roughness:0.6,metalness:0.5}));
    // Frame box sits 0.75 behind the screen centre so its front face (24.85) clears the
    // screen plane (24.6); coplanar faces z-fight and flicker.
    scrFrame.position.set(wpM.x+ppM.x*sM*(scrOff+0.75),wpM.y+13.5,wpM.z+ppM.z*sM*(scrOff+0.75));
    scrFrame.scale.set(1.0,14.4,25.4);scrFrame.rotation.y=Math.atan2(ddM.x,ddM.z);scene.add(scrFrame);
    var scrTick=0;
    setInterval(function(){
      scrTick=(scrTick+1)%frames.length;
      scrMat.map=frames[scrTick];scrMat.emissiveMap=frames[scrTick];
    },7000);
  })();

  var ROWS=13,ROW_Y=0.50,ROW_Z=0.85,crowdMat=folkMaterial(0),crowdGeo=folkGeometry(false);
  var steelM=std({color:lc(0xb9bcc0),roughness:0.45,metalness:0.6}),steelD=std({color:lc(0x3b3f46),roughness:0.5,metalness:0.6}),roofM=std({color:lc(0xe9e4da),roughness:0.7,side:THREE.DoubleSide});
  var phoneM=new THREE.ShaderMaterial({uniforms:{uT:folkU.uT},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:'uniform float uT;varying float a;void main(){vec4 p=modelViewMatrix*vec4(position,1.);float h=fract(sin(position.x*37.1+position.y*11.7)*4375.8);a=smoothstep(.35,.6,.5+.5*sin(uT*.22+h*40.));gl_Position=projectionMatrix*p;gl_PointSize=clamp(150./-p.z,1.5,9.);}',
    fragmentShader:'varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.7,1.9,2.3)*a*smoothstep(1.,.1,r),1.);}'});
  function buildGrandstand(wpIdx,side,width,seatHex){
    var wp2=waypoints[wpIdx],p2=wpPerp(wpIdx),ry2=Math.atan2(p2.x*side,p2.z*side),c2=Math.cos(ry2),s2=Math.sin(ry2),half=(width+4)/2,dist2=wallAt(wpIdx,side)+BH+12,gi,q;
    for(gi=0;gi<24;gi++){
      var ox0=wp2.x+p2.x*side*dist2,oz0=wp2.z+p2.z*side*dist2,near=1e9;
      for(var fx=-1;fx<=1;fx+=0.5)for(var fz=-8;fz<=9;fz+=8.5){var X=ox0+fx*half*c2+fz*s2,Z=oz0-fx*half*s2+fz*c2;for(var wi=0;wi<N;wi+=3){var a=X-waypoints[wi].x,b=Z-waypoints[wi].z;near=Math.min(near,a*a+b*b-Math.pow(wallAt(wi,1)+4,2));}}
      if(near>0) break;dist2+=2.5;
    }
    var g=new THREE.Group();g.position.set(wp2.x+p2.x*side*dist2,wp2.y-0.3,wp2.z+p2.z*side*dist2);g.rotation.y=ry2;scene.add(g);
    function bx(w,h,d,m,x,y,z,rx){var o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);if(rx)o.rotation.x=rx;o.castShadow=o.receiveShadow=true;g.add(o);return o;}
    var seat=std({color:lc(seatHex),roughness:0.6}),y0=2.4,z0=-6.6,aisle=Math.max(2,Math.round(width/16));
    function isAisle(x){for(var a=0;a<=aisle;a++)if(Math.abs(x-(-width/2+width*a/aisle))<0.75)return true;return false;}
    for(q=0;q<ROWS;q++){
      bx(width,ROW_Y,ROW_Z+0.02,concMat,0,y0+q*ROW_Y-ROW_Y/2,z0+q*ROW_Z+ROW_Z/2);
      for(var a2=0;a2<aisle;a2++){var sw=width/aisle-1.5,sx=-width/2+width*(a2+0.5)/aisle;bx(sw,0.08,0.42,seat,sx,y0+q*ROW_Y+0.42,z0+q*ROW_Z+0.52);bx(sw,0.42,0.06,seat,sx,y0+q*ROW_Y+0.62,z0+q*ROW_Z+0.75);}
    }
    // concourse wall with sponsor boards, front rail, side walls and a cantilevered canopy
    var fb=new THREE.BoxGeometry(width,1.5,0.2),fu=fb.attributes.uv;for(q=0;q<fu.count;q++)fu.setX(q,fu.getX(q)*width/35);
    var f=new THREE.Mesh(fb,wallMat);f.position.set(0,1.45,z0-0.12);f.rotation.y=Math.PI;f.castShadow=true;g.add(f);
    bx(width,0.8,0.18,concMat,0,0.4,z0-0.05);bx(width,0.06,0.06,steelM,0,y0+1.0,z0-0.05);bx(width,0.04,0.04,steelM,0,y0+0.6,z0-0.05);
    for(q=0;q<=width/2;q++)bx(0.05,1.0,0.05,steelM,-width/2+q*2,y0+0.5,z0-0.05);
    var topY=y0+ROWS*ROW_Y,bz=z0+ROWS*ROW_Z;
    bx(width,topY+1.6,0.25,concMat,0,(topY+1.6)/2,bz+0.15);
    [-1,1].forEach(function(e){for(var r=0;r<ROWS;r+=2)bx(0.25,y0+r*ROW_Y+1.2,ROW_Z*2,concMat,e*(width/2+0.12),(y0+r*ROW_Y+1.2)/2,z0+(r+1)*ROW_Z);});
    var cn=Math.round(width/9);
    for(q=0;q<=cn;q++){var X2=-width/2+width*q/cn;bx(0.30,topY+5.4,0.36,steelD,X2,(topY+5.4)/2,bz+0.6);bx(0.18,0.42,12.6,steelD,X2,topY+5.0,bz-5.5,0.075);bx(0.09,0.09,8.6,steelM,X2,topY+6.6,bz-3.6,0.36);}
    bx(width+2,0.12,13.4,roofM,0,topY+5.3,bz-5.8,0.075);bx(width+2,0.7,0.16,steelD,0,topY+5.75,bz-12.45);
    var li=bx(width,0.06,0.25,std({color:new THREE.Color(1,1,1),emissive:new THREE.Color(1,0.85,0.62),emissiveIntensity:1.3}),0,topY+5.05,bz-7);li.castShadow=false;
    // spectators, in random order so density can be cut by lowering the instance count
    var seats=[];
    for(q=0;q<ROWS;q++)for(var x=-width/2+0.9;x<width/2-0.8;x+=0.56)if(!isAisle(x)&&Math.random()<0.93)seats.push([x+(Math.random()-0.5)*0.12,q]);
    for(q=seats.length-1;q>0;q--){var j=(Math.random()*(q+1))|0,tmp=seats[q];seats[q]=seats[j];seats[j]=tmp;}
    var geo=crowdGeo.clone();geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,6,0),width/2+9);
    var im=new THREE.InstancedMesh(geo,crowdMat,seats.length),d=new THREE.Object3D();
    seats.forEach(function(s,k){d.position.set(s[0],y0+s[1]*ROW_Y-0.42+(Math.random()-0.5)*0.12,z0+s[1]*ROW_Z+0.34);d.rotation.y=Math.PI+(Math.random()-0.5)*0.5;d.scale.setScalar(0.94+Math.random()*0.12);d.updateMatrix();im.setMatrixAt(k,d.matrix);im.setColorAt(k,kitColor());});
    im.receiveShadow=true;im.userData.full=seats.length;g.add(im);crowdIMs.push(im);
    var ph=[];seats.forEach(function(s,k){if(k%13===0) ph.push(s[0]+0.12,y0+s[1]*ROW_Y+1.28,z0+s[1]*ROW_Z+0.12);});
    var pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.Float32BufferAttribute(ph,3));g.add(new THREE.Points(pg,phoneM));
    for(q=0;q<width/9;q++){var fr=(Math.random()*ROWS)|0,fx2=(Math.random()-0.5)*(width-6);addFlag(g,fx2,y0+fr*ROW_Y+1.5,z0+fr*ROW_Z-0.1,(Math.random()*FLAG_CV.length)|0);}
    standAnchors.push({x:g.position.x,y:wp2.y+topY+7,z:g.position.z,w:width*0.5,dx:c2,dz:-s2});
  }
  // Cloth flags: rippled in the vertex shader, team colours painted once
  var FLAG_CV=[['#0c1c3f','#ffc906','#c8102e'],['#b3121a','#ffffff','#1a6b2f'],['#e8720c','#111111','#e8720c'],['#0fa08c','#111111','#d8d8d4'],['#ffffff','#c8102e','#ffffff'],['#0b5a45','#cedc00','#0b5a45']].map(function(c,k){
    var cv=document.createElement('canvas');cv.width=192;cv.height=128;var g=cv.getContext('2d');g.fillStyle=c[0];g.fillRect(0,0,192,128);
    if(k===4){g.fillStyle=c[1];g.beginPath();g.arc(96,64,38,0,6.3);g.fill();}else{g.fillStyle=c[1];g.fillRect(0,44,192,40);g.fillStyle=c[2];g.fillRect(0,k===1?86:56,192,k===1?42:16);}
    var m=new THREE.MeshStandardMaterial({map:srgbTex(cv),side:THREE.DoubleSide,roughness:0.85});m.userData.cm=1;
    m.onBeforeCompile=function(s){s.uniforms.uT=folkU.uT;s.vertexShader='uniform float uT;\n'+s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=position;float ph=modelMatrix[3].x*.7+modelMatrix[3].z;float w=position.x;transformed.z+=sin(w*3.4-uT*6.5+ph)*.17*w;transformed.y+=sin(uT*2.1+ph)*.10*w-.07*w*w;');};
    m.customProgramCacheKey=function(){return 'flag';};return m;});
  var flagGeo=new THREE.PlaneGeometry(1.7,1.1,10,3);flagGeo.translate(0.85,0,0);
  function addFlag(par,x,y,z,k){var h=new THREE.Group();h.position.set(x,y,z);h.rotation.y=(Math.random()-0.5)*1.2;h.userData.dyn=1;
    var p=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.022,2.6,5),steelD);p.position.y=0.5;h.add(p);var f=new THREE.Mesh(flagGeo,FLAG_CV[k]);f.position.y=1.2;f.userData.dyn=1;h.add(f);par.add(h);}
  STANDS.forEach(function(s){buildGrandstand(s[0],s[1],s[2],s[3]);});

  (function(){
    // Track lighting: slim masts right behind the fence, alternating sides, each with an arm of lamps
    // over the edge of the road. Positions are recorded for the night map and for paint reflections.
    var im=[],armG=new THREE.BoxGeometry(0.16,0.16,4.4),panel=new THREE.BoxGeometry(3.6,0.10,0.62),hood=new THREE.BoxGeometry(3.8,0.22,0.84),poleG=new THREE.CylinderGeometry(0.11,0.19,LAMP_H+0.5,8);
    var panM=std({color:new THREE.Color(1,1,1),emissive:new THREE.Color(1,0.95,0.86),emissiveIntensity:7});
    for(var li=6,ln=0;li<N-4;li+=LSTEP,ln++){
      if(GANTRY_WPS.concat([TORII_WP,0,N]).some(function(g){return Math.abs(g-li)<4;})) continue;
      for(var tr=0;tr<2;tr++){
        var sd=(ln+tr)%2?-1:1,q=sd>0?0:1,t=waypoints[li],p=wpPerp(li),o=wallR(li,sd)+0.9;
        if(GAP[q][li]||GAP[q][(li+3)%N]||GAP[q][(li-3+N)%N]) continue;
        var x=t.x+p.x*sd*o,z=t.z+p.z*sd*o;if(inPitRect(x,z)&&sd<0||!clearsTrack(x,z,0.4)) continue;
        im.push([x,t.y,z,-p.x*sd,-p.z*sd]);LAMPS.push([x-p.x*sd*3.6,z-p.z*sd*3.6,Math.atan2(-p.x*sd,-p.z*sd)]);break;
      }
    }
    [[poleG,steelM,0,LAMP_H/2,0],[armG,steelD,1.9,LAMP_H+0.32,0],[hood,steelD,3.6,LAMP_H+0.18,0],[panel,panM,3.6,LAMP_H,0]].forEach(function(d,k){
      var m=new THREE.InstancedMesh(d[0],d[1],im.length),ob=new THREE.Object3D();
      im.forEach(function(q,i){ob.position.set(q[0]+q[3]*d[2],q[1]+d[3],q[2]+q[4]*d[2]);ob.rotation.set(k>1?0.18:0,Math.atan2(q[3],q[4]),0,'YXZ');ob.updateMatrix();m.setMatrixAt(i,ob.matrix);});
      m.frustumCulled=false;scene.add(m);});
    var lampM=std({color:new THREE.Color(1,1,1),emissive:new THREE.Color(1,0.95,0.86),emissiveIntensity:8});
    TOWERS.forEach(function(w,k){
      var s=k%2?-1:1,t=waypoints[w],p=wpPerp(w),o=wallAt(w,s)+BH+16,x=t.x+p.x*s*o,z=t.z+p.z*s*o;
      if(inPitRect(x,z)||!clearsTrack(x,z,8)){s=-s;x=t.x+p.x*s*o;z=t.z+p.z*s*o;}
      if(inPitRect(x,z)||!clearsTrack(x,z,8)) return;
      var g=new THREE.Group();g.position.set(x,t.y-0.3,z);g.rotation.y=Math.atan2(-p.x*s,-p.z*s);scene.add(g);
      var pole=new THREE.Mesh(new THREE.CylinderGeometry(0.22,0.48,26,10),steelM);pole.position.y=13;pole.castShadow=true;g.add(pole);
      for(var r=0;r<3;r++){var bar=new THREE.Mesh(new THREE.BoxGeometry(5.2,0.12,0.12),steelD);bar.position.set(0,24.4+r*1.0,0.25);g.add(bar);
        for(var c=0;c<5;c++){var b=new THREE.Mesh(new THREE.BoxGeometry(0.8,0.62,0.35),steelD);b.position.set((c-2)*1.05,24.4+r,0.45);b.rotation.x=0.5;g.add(b);
          var l=new THREE.Mesh(new THREE.PlaneGeometry(0.66,0.48),lampM);l.position.set((c-2)*1.05,24.31+r,0.61);l.rotation.x=0.5;g.add(l);}}
    });
  })();
  (function(){
    // Start gantry: truss portal over the line with a sponsor face and the five start lights
    var t=trackAt(1.2),L=wallR(1,1)+0.95,R=-(wallR(1,-1)+0.95),H=8.2,g=new THREE.Group(),q;g.position.set(t.x,t.y,t.z);g.rotation.y=t.h;scene.add(g);
    function bx(w,h,d,m,x,y,z){var o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;g.add(o);return o;}
    [L,R].forEach(function(x){[-0.35,0.35].forEach(function(a){[-0.35,0.35].forEach(function(b){bx(0.12,H+1.7,0.12,steelD,x+a,(H+1.7)/2,b);});});for(q=0;q<9;q++)bx(0.82,0.07,0.82,steelD,x,0.6+q*1.1,0);bx(1.2,0.5,1.2,concMat,x,0.1,0);});
    var W=L-R,mx=(L+R)/2;bx(W,0.14,0.9,steelD,mx,H,0);bx(W,0.14,0.9,steelD,mx,H+1.6,0);
    var c=document.createElement('canvas');c.width=2048;c.height=160;var k=c.getContext('2d');k.fillStyle='#0b1530';k.fillRect(0,0,2048,160);k.fillStyle='#e10600';k.fillRect(0,148,2048,12);
    k.fillStyle='#fff';k.font='italic 900 84px Arial,sans-serif';k.textAlign='center';k.textBaseline='middle';['FORMULA 1','TOKYO GRAND PRIX','2026'].forEach(function(s,j){k.fillText(s,[330,1130,1830][j],76);});
    var fm=std({map:srgbTex(c),roughness:0.5,emissive:new THREE.Color(1,1,1),emissiveMap:srgbTex(c),emissiveIntensity:0.22});
    [1,-1].forEach(function(s){var f=new THREE.Mesh(new THREE.PlaneGeometry(W-0.8,1.45),fm);f.position.set(mx,H+0.8,s*0.47);if(s<0)f.rotation.y=Math.PI;g.add(f);});
    for(q=0;q<5;q++){var x=(q-2)*1.15;bx(0.62,1.35,0.22,steelD,-x,H-0.85,-0.35);
      startLamps[q]=live({color:lc(0x2a0505),emissive:new THREE.Color(1,0.02,0.01),emissiveIntensity:0,roughness:0.35});
      [0.30,-0.30].forEach(function(y){var l=new THREE.Mesh(new THREE.CircleGeometry(0.21,18),startLamps[q]);l.position.set(-x,H-0.85+y,-0.47);l.rotation.y=Math.PI;g.add(l);});}
  })();
  (function(){
    // Pit road in its own frame: index along the path, offset positive toward the track.
    var gIn=pitPts.findIndex(function(p){return p.x>PIT_X0-17;}),gOut=pitPts.findIndex(function(p){return p.x>PIT_X1+17;});
    function pitFrame(i){var a=pitPts[Math.max(0,i-1)],b=pitPts[Math.min(PIT_SEGS,i+1)],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1;return {x:pitPts[i].x,y:pitPts[i].y,z:pitPts[i].z,nx:dz/L,nz:-dx/L,h:Math.atan2(dx,dz)};}
    var PF=[];for(var fi0=0;fi0<=PIT_SEGS;fi0++)PF.push(pitFrame(fi0));
    var PSTEP=PIT_LEN/PIT_SEGS;
    (function(){
      var pos=[],uv=[],col=[],idx=[],n=9;
      for(var i=0;i<=PIT_SEGS;i++){var f=PF[i],rt=(i>=gIn&&i<=gOut)?-9.7:-(PIT_W/2+0.25),lf=PIT_W/2+0.25;
        for(var j=0;j<n;j++){var o=lf+(rt-lf)*j/(n-1),d=Math.abs(o)-0.8,bay=o<-PIT_W/2-0.2;
          var t=bay?1.35:(0.98-0.22*Math.exp(-d*d*3))*(0.93+0.12*vnoise(i*0.13+j));
          pos.push(f.x+f.nx*o,f.y+0.042,f.z+f.nz*o);uv.push(o/5,i*PSTEP/5);col.push(t,t,t);
          if(i<PIT_SEGS&&j<n-1){var a=i*n+j,e=a+n;idx.push(a,a+1,e,e,a+1,e+1);}}}
      var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      g.setIndex(idx);g.computeVertexNormals();
      var m=roadMat.clone();m.polygonOffset=false;m.userData.cm=1;m.userData.env=1;pitRoadMat=m;wetRoad(m);
      var me=new THREE.Mesh(g,m);me.receiveShadow=true;scene.add(me);
    })();
    var pb={p:[],n:[],i:[]};
    function pq4(A,B,C,D,y){var k=pb.p.length/3;[A,B,C,D].forEach(function(v){pb.p.push(v[0],v[1]+y,v[2]);pb.n.push(0,1,0);});
      var nx=(B[2]-A[2])*(C[0]-A[0])-(B[0]-A[0])*(C[2]-A[2]);if(nx>0)pb.i.push(k,k+1,k+2,k,k+2,k+3);else pb.i.push(k,k+2,k+1,k,k+3,k+2);}
    function at(i,o){var f=PF[Math.max(0,Math.min(PIT_SEGS,i))];return [f.x+f.nx*o,f.y,f.z+f.nz*o];}
    function offTrack(v){var k=wpNear(v[0],v[2]);return Math.hypot(waypoints[k].x-v[0],waypoints[k].z-v[2])>TW/2+0.1;}
    for(var li0=0;li0<PIT_SEGS;li0++){
      [PIT_W/2-0.25,-(PIT_W/2-0.25)].forEach(function(o){var A=at(li0,o+0.07),B=at(li0+1,o+0.07);if(offTrack(A)&&offTrack(B))pq4(A,at(li0,o-0.07),at(li0+1,o-0.07),B,0.056);});
    }
    // Chevrons fill the wedge between the circuit's edge line and the pit road, up to the nose.
    function edgePt(v){var k=wpNear(v[0],v[2]),q=trackProj(v[0],v[2],k),t=q.t,l=-(TW/2+0.15);return [t.x+t.px*l,t.y,t.z+t.pz*l];}
    [[4,PIT_NOSE+4,1],[PIT_NOSE_OUT-4,PIT_SEGS-4,-1]].forEach(function(r){
      for(var c=r[0];c<r[1];c+=3){var A=at(c,PIT_W/2-0.1);if(!offTrack(A)) continue;var B=edgePt(A),lean=r[2]*1;
        if(Math.hypot(A[0]-B[0],A[2]-B[2])<0.8) continue;
        pq4(at(c+lean,PIT_W/2-0.1),at(c+lean+0.0,PIT_W/2-0.1),B,B,0.06);
        var A2=at(c+1+lean,PIT_W/2-0.1);var B2=edgePt(at(c+1,PIT_W/2-0.1));var A1=at(c+lean,PIT_W/2-0.1);pq4(A1,B,[(B[0]+B2[0])/2,B[1],(B[2]+B2[2])/2],[(A1[0]+A2[0])/2,A1[1],(A1[2]+A2[2])/2],0.06);}
    });
    var iLim=Math.round(PIT_S_IN*PIT_SEGS),iEnd=Math.round(PIT_S_OUT*PIT_SEGS);
    [iLim,iEnd].forEach(function(q){var f=PF[q],dx=-f.nz,dz=f.nx;[0,0.9].forEach(function(o){var A=at(q,PIT_W/2),B=at(q,-PIT_W/2);pq4([A[0]+dx*o,A[1],A[2]+dz*o],[B[0]+dx*o,B[1],B[2]+dz*o],[B[0]+dx*(o+0.35),B[1],B[2]+dz*(o+0.35)],[A[0]+dx*(o+0.35),A[1],A[2]+dz*(o+0.35)],0.058);});});
    bufMesh(pb,paintMat);
    var mLine=std({color:lc(0xe4e2dc),roughness:0.6});
    function roadText(txt,i,len,wid,col){
      var c=document.createElement('canvas');c.width=256;c.height=512;var g=c.getContext('2d');g.translate(128,256);g.scale(1,2.1);g.fillStyle=col||'#eceae4';g.font='900 '+(txt.length>2?118:170)+'px Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(txt,0,8);
      var f=PF[i],m=new THREE.Mesh(new THREE.PlaneGeometry(wid,len),std({map:srgbTex(c),transparent:true,depthWrite:false,roughness:0.65,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
      m.rotation.set(-Math.PI/2,0,f.h+Math.PI,'YXZ');m.rotation.order='YXZ';m.rotation.set(-Math.PI/2,f.h+Math.PI,0);m.position.set(f.x,f.y+0.06,f.z);m.receiveShadow=true;scene.add(m);
    }
    roadText('PIT',PIT_NOSE+8,9,4.4);roadText('80',iLim-9,6,3.4);roadText('80',iLim+12,6,3.4);
    // Walls either side of the entry and exit roads; the garage side opens along the pit lane.
    function pitWall(i0,i1,o,ribs,mat,uS,cast){
      var pos=[],uv=[],idx=[],n=ribs.length,sg=o>0?1:-1;
      for(var i=i0;i<=i1;i++){for(var j=0;j<n;j++){var v=at(i,o+sg*ribs[j][0]);pos.push(v[0],v[1]+ribs[j][1],v[2]);uv.push(sg*i*PSTEP*uS,j/(n-1));}
        if(i<i1)for(j=0;j<n-1;j++){var k=(i-i0)*n+j,d=k+n;if(sg>0)idx.push(k,k+1,d,d,k+1,d+1);else idx.push(k,d,k+1,k+1,d,d+1);}}
      var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
      var m=new THREE.Mesh(g,mat);m.castShadow=!!cast;m.receiveShadow=true;scene.add(m);
    }
    var body=[[0.02,-0.3],[0,1.10],[0.04,1.15],[0.36,1.15],[0.42,-0.6]],brd=[[-0.02,0.12],[-0.02,1.02]];
    var rA=0;while(Math.hypot(waypoints[wpNear(PF[rA].x,PF[rA].z)].x-PF[rA].x,waypoints[wpNear(PF[rA].x,PF[rA].z)].z-PF[rA].z)<TW/2+CURB-4.2)rA++;
    var rB=PIT_SEGS;while(Math.hypot(waypoints[wpNear(PF[rB].x,PF[rB].z)].x-PF[rB].x,waypoints[wpNear(PF[rB].x,PF[rB].z)].z-PF[rB].z)<TW/2+CURB-4.2)rB--;
    var wo=PIT_W/2+0.18;
    pitWall(PIT_NOSE+4,PIT_NOSE_OUT-4,wo,body,concMat,0.25,true);
    pitWall(rA,gIn,-wo,body,concMat,0.25,true);pitWall(gOut,rB,-wo,body,concMat,0.25,true);
    pitWall(rA,gIn,-wo,brd,wallMat,1/27);pitWall(gOut,rB,-wo,brd,wallMat,1/27);pitWall(PIT_NOSE+4,gIn,wo,brd,wallMat,1/27);
    var attR=std({color:lc(0xc01a20),roughness:0.5}),attW=std({color:lc(0xe8e6e0),roughness:0.5}),attG=F1FX.roundedBox(1.1,1.05,1.3,0.12);
    [[PIT_NOSE+4,-1],[PIT_NOSE_OUT-4,1]].forEach(function(r){for(var q=0;q<4;q++){var f=PF[r[0]+r[1]*Math.round(q*1.25/PSTEP)],o=wo+0.2+q*0.10,m=new THREE.Mesh(attG,q%2?attW:attR);m.position.set(f.x+f.nx*o,f.y+0.55,f.z+f.nz*o);m.rotation.y=f.h;m.scale.set(1-q*0.10,1,1);m.castShadow=m.receiveShadow=true;scene.add(m);}});
    // Signs: PIT ENTRY on a cantilever post before the split, 80 roundels at the limiter line
    function signTex(draw,w,h){var c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return srgbTex(c);}
    var postM=std({color:lc(0x6d7178),roughness:0.4,metalness:0.8});
    function postSign(x,y,z,h,w,ht,tex,base,arm){
      var G=new THREE.Group(),pl=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.14,base+ht,10),postM);pl.position.y=(base+ht)/2;G.add(pl);
      var bd=new THREE.Mesh(new THREE.BoxGeometry(w,ht,0.12),[postM,postM,postM,postM,postM,std({map:tex,emissiveMap:tex,emissive:new THREE.Color(1,1,1),emissiveIntensity:0.35,roughness:0.5})]);
      bd.position.set(arm||0,base+ht/2,0.0);G.add(bd);
      if(arm){var ar=new THREE.Mesh(new THREE.BoxGeometry(Math.abs(arm)+w/2,0.14,0.14),postM);ar.position.set(arm/2,base+ht+0.02,0.12);G.add(ar);}
      G.position.set(x,y,z);G.rotation.y=h;G.traverse(function(o){o.castShadow=true;});scene.add(G);
    }
    var entryT=signTex(function(g,w,h){g.fillStyle='#0b3f8f';g.fillRect(0,0,w,h);g.strokeStyle='#fff';g.lineWidth=8;g.strokeRect(10,10,w-20,h-20);g.fillStyle='#fff';g.font='900 104px Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('PIT ENTRY',w*0.42,h*0.54);
      g.lineWidth=20;g.lineCap='round';g.beginPath();g.moveTo(w-150,h-58);g.lineTo(w-62,58);g.moveTo(w-118,56);g.lineTo(w-60,56);g.lineTo(w-60,116);g.stroke();},768,192);
    [[PIT_ENTRY_TI-44,1],[PIT_ENTRY_TI+4,1]].forEach(function(r){var t=trackAt(r[0]),o=-(wallR(((r[0]%N)+N)%N,-1)+1.1);postSign(t.x+t.px*o,t.y,t.z+t.pz*o,t.h,6.4,1.6,entryT,4.6,1.9);});
    var limT=signTex(function(g,w,h){g.fillStyle='#e9e7e1';g.fillRect(0,0,w,h);g.beginPath();g.arc(w/2,h/2,w*0.40,0,6.3);g.lineWidth=w*0.11;g.strokeStyle='#c4141c';g.stroke();g.fillStyle='#111';g.font='900 '+(w*0.40)+'px Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('80',w/2,h*0.53);},256,256);
    [wo+0.25,-(wo+0.25)].forEach(function(o){var v=at(iLim,o);postSign(v[0],v[1],v[2],PF[iLim].h,1.1,1.1,limT,1.9,0);});
    // Upper floor of the pit building: glazed hospitality with a terrace full of guests, and race control on top.
    (function(){
      function slab(g,m,x,y,z){var o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;scene.add(o);return o;}
      var L=PIT_X1-PIT_X0+4,cx=(PIT_X0+PIT_X1)/2,gl=UPPER_M[4],white=std({color:lc(0xd9dadb),roughness:0.7}),y0=7.5;
      slab(new THREE.BoxGeometry(L,0.4,17),white,cx,y0+0.1,GARAGE_Z-1.2);
      slab(facadeBox(L,3.6,9,12,6.4,0),gl,cx,y0+2.1,GARAGE_Z+2);slab(new THREE.BoxGeometry(L+2,0.35,14.5),white,cx,y0+4.1,GARAGE_Z-0.2);
      slab(new THREE.BoxGeometry(L,0.05,0.05),steelM,cx,y0+1.35,GARAGE_Z-9.4);slab(new THREE.BoxGeometry(L,0.9,0.03),std({color:lc(0x9fb4c4),transparent:true,opacity:0.35,roughness:0.1,depthWrite:false}),cx,y0+0.8,GARAGE_Z-9.4);
      for(var x=PIT_X0;x<=PIT_X1;x+=7) slab(new THREE.CylinderGeometry(0.09,0.09,3.8,8),steelM,x,y0+2.1,GARAGE_Z-6.4);
      slab(facadeBox(34,7,9,12,6.4,0),gl,PIT_X1-22,y0+7.8,GARAGE_Z+2);slab(new THREE.BoxGeometry(36,0.4,11),white,PIT_X1-22,y0+11.5,GARAGE_Z+2);
      var pts=[],d=new THREE.Object3D();for(x=PIT_X0+2;x<PIT_X1-2;x+=0.62)for(var r=0;r<2;r++)if(Math.random()<(r?0.42:0.78))pts.push([x+Math.random()*0.3,GARAGE_Z-8.9+r*0.9+Math.random()*0.25]);
      var g=folkGeometry(true);g.boundingSphere=new THREE.Sphere(new THREE.Vector3(cx,9,GARAGE_Z),L/2+4);
      var im=new THREE.InstancedMesh(g,folkMaterial(2),pts.length);pts.forEach(function(p,k){d.position.set(p[0],y0+0.3,p[1]);d.rotation.y=Math.PI+(Math.random()-0.5)*0.9;d.updateMatrix();im.setMatrixAt(k,d.matrix);im.setColorAt(k,kitColor());});
      im.userData.full=pts.length;crowdIMs.push(im);scene.add(im);
      // paddock: team motorhomes and transporters behind the garages
      PIT_TEAMS.forEach(function(t,k){var bx=BOX_X[k],c=std({color:lc(t.col),roughness:0.4}),a=std({color:lc(t.acc),roughness:0.4});
        slab(facadeBox(17,6.4,9,12,6.4,0),gl,bx,2.9,GARAGE_Z+31);slab(new THREE.BoxGeometry(18,1.3,10),c,bx,6.6,GARAGE_Z+31);slab(new THREE.BoxGeometry(18.05,0.2,10.05),a,bx,6.0,GARAGE_Z+31);
        [-7,-3.4].forEach(function(o){slab(new THREE.BoxGeometry(2.6,3.4,11),c,bx+o,2.1,GARAGE_Z+16);slab(new THREE.BoxGeometry(2.62,0.25,11.02),a,bx+o,2.4,GARAGE_Z+16);slab(new THREE.BoxGeometry(2.5,2.8,2.4),white,bx+o,1.6,GARAGE_Z+23.2);slab(new THREE.BoxGeometry(2.2,0.8,9),concMat,bx+o,0.1,GARAGE_Z+16);});});
    })();
    var gm={conc:new THREE.MeshStandardMaterial({color:0xb4b2ad,roughness:0.85}),
            roof:new THREE.MeshStandardMaterial({color:0x8a8b8d,roughness:0.8}),
            metal:new THREE.MeshStandardMaterial({color:0x33343a,roughness:0.4,metalness:0.6}),
            screen:new THREE.MeshStandardMaterial({color:0x06101f,emissive:0x3a78d8,emissiveIntensity:0.75,roughness:0.3}),
            tyre:new THREE.MeshStandardMaterial({color:0x111111,roughness:0.95}),line:mLine};
    for(var ti=0;ti<PIT_TEAMS.length;ti++){
      var cfg=PIT_TEAMS[ti],bx=BOX_X[ti];
      buildGarage(cfg,bx,gm);
      var crew=buildPitCrew(cfg.col,bx,cfg.acc);scene.add(crew.grp);
      teamCrew[cfg.id]=crew;
      buildPitWallStand(cfg,bx);
      [-9,0.5,9].forEach(function(ox,qi){
        var pn=pitPerson(cfg.col,false);
        var baseRot=Math.PI+(qi===0?-0.4:qi===1?0.0:0.5);
        pn.grp.position.set(bx+ox,0,GARAGE_Z-7.5);pn.grp.rotation.y=baseRot;scene.add(pn.grp);
        idleFolk.push({head:pn.head,grp:pn.grp,mode:'stand',ph:Math.random()*6.28,baseRot:baseRot});
      });
      var trolley=new THREE.Group();
      var trM=new THREE.MeshStandardMaterial({color:0x2a2d33,roughness:0.6,metalness:0.4});
      var trBase=new THREE.Mesh(new THREE.BoxGeometry(1.5,0.2,0.85),trM);trBase.position.y=0.45;trolley.add(trBase);
      var trH=new THREE.Mesh(new THREE.CylinderGeometry(0.04,0.04,1.1,6),trM);trH.position.set(-0.7,0.95,0);trH.rotation.z=-0.5;trolley.add(trH);
      var trW=new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.5,0.34,16),gm.tyre);trW.rotation.x=Math.PI/2;trW.position.set(0.2,0.95,0);trolley.add(trW);
      // Trolley sits behind the box line, clear of the lane.
      trolley.position.set(bx-6.5,0,PIT_BOX_Z+0.5);scene.add(trolley);
    }
    var redPost=new THREE.MeshStandardMaterial({color:0xcc1c1c,roughness:0.5});
    for(var fp=0;fp<PIT_TEAMS.length;fp++){
      var ext=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.18,0.7,10),redPost);
      ext.position.set(BOX_X[fp]+5.2,0.55,PIT_BOX_Z+0.6);ext.castShadow=true;scene.add(ext);
    }
  })();
  (function(){
    var CW=1024,CH=256;
    function _bbOracle(ctx){
      var g=ctx.createLinearGradient(0,0,CW,0);
      g.addColorStop(0,'#0c1f3d');g.addColorStop(0.5,'#1a3a6b');g.addColorStop(1,'#0c1f3d');
      ctx.fillStyle=g;ctx.fillRect(0,0,CW,CH);
      ctx.fillStyle='#C74634';ctx.fillRect(0,0,22,CH);
      ctx.fillStyle='#ffffff';ctx.fillRect(22,0,7,CH);
      ctx.fillStyle='#ffffff';ctx.font='bold 110px Arial,sans-serif';
      ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText('ORACLE',100,CH*0.41);
      ctx.fillStyle='rgba(255,255,255,0.55)';ctx.font='400 36px Arial,sans-serif';
      ctx.fillText('RED BULL RACING PARTNER',100,CH*0.73);
      ctx.fillStyle='#C74634';ctx.font='bold 30px Arial,sans-serif';
      ctx.textAlign='right';ctx.fillText('ORACLE.COM',CW-24,CH*0.18);
    }
    function _bbF1(ctx){
      var g=ctx.createLinearGradient(0,0,0,CH);
      g.addColorStop(0,'#e8002d');g.addColorStop(1,'#9a0020');
      ctx.fillStyle=g;ctx.fillRect(0,0,CW,CH);
      ctx.fillStyle='rgba(255,255,255,0.14)';
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(CW*0.40,0);ctx.lineTo(CW*0.29,CH);ctx.lineTo(0,CH);ctx.fill();
      ctx.fillStyle='#ffffff';ctx.font='900 142px Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('F1',CW*0.5,CH*0.42);
      ctx.fillStyle='rgba(255,255,255,0.72)';ctx.font='600 34px Arial,sans-serif';
      ctx.fillText('FORMULA ONE WORLD CHAMPIONSHIP',CW*0.5,CH*0.78);
    }
    function _bbMcLaren(ctx){
      var g=ctx.createLinearGradient(0,0,CW,CH);
      g.addColorStop(0,'#ff8000');g.addColorStop(0.6,'#e06000');g.addColorStop(1,'#ff8000');
      ctx.fillStyle=g;ctx.fillRect(0,0,CW,CH);
      ctx.fillStyle='rgba(0,0,0,0.20)';
      ctx.beginPath();ctx.moveTo(CW*0.56,0);ctx.lineTo(CW,0);ctx.lineTo(CW*0.73,CH);ctx.lineTo(CW*0.18,CH);ctx.fill();
      ctx.fillStyle='#000000';ctx.font='900 118px Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('McLAREN',CW*0.5,CH*0.41);
      ctx.fillStyle='rgba(0,0,0,0.65)';ctx.font='500 36px Arial,sans-serif';
      ctx.fillText('BRITISH RACING · SINCE 1963',CW*0.5,CH*0.76);
    }
    function _bbPetronas(ctx){
      var g=ctx.createLinearGradient(0,0,CW,0);
      g.addColorStop(0,'#009e97');g.addColorStop(0.5,'#00b4ac');g.addColorStop(1,'#009e97');
      ctx.fillStyle=g;ctx.fillRect(0,0,CW,CH);
      ctx.fillStyle='rgba(0,0,0,0.15)';ctx.fillRect(0,CH*0.10,CW,CH*0.045);
      ctx.fillStyle='rgba(255,255,255,0.10)';ctx.fillRect(0,CH*0.15,CW,CH*0.045);
      ctx.fillStyle='#ffffff';ctx.font='bold 108px Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('PETRONAS',CW*0.5,CH*0.41);
      ctx.fillStyle='rgba(255,255,255,0.65)';ctx.font='400 36px Arial,sans-serif';
      ctx.fillText('PRIMAX · MOTORSPORT FUELS',CW*0.5,CH*0.76);
    }
    function _bbPirelli(ctx){
      ctx.fillStyle='#181818';ctx.fillRect(0,0,CW,CH);
      ctx.fillStyle='#FFD700';ctx.fillRect(0,CH*0.70,CW,CH*0.30);
      ctx.fillStyle='#FFD700';ctx.font='900 118px Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('PIRELLI',CW*0.5,CH*0.39);
      ctx.fillStyle='#181818';ctx.font='bold 38px Arial,sans-serif';
      ctx.fillText('P ZERO · THE POWER OF DREAMS',CW*0.5,CH*0.84);
    }
    function _bbAramco(ctx){
      var g=ctx.createLinearGradient(0,0,CW,0);
      g.addColorStop(0,'#004d2a');g.addColorStop(0.5,'#006b3c');g.addColorStop(1,'#004d2a');
      ctx.fillStyle=g;ctx.fillRect(0,0,CW,CH);
      ctx.strokeStyle='rgba(255,255,255,0.06)';ctx.lineWidth=1;
      for(var gx=0;gx<CW;gx+=64){ctx.beginPath();ctx.moveTo(gx,0);ctx.lineTo(gx,CH);ctx.stroke();}
      ctx.fillStyle='#ffffff';ctx.font='bold 112px Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('ARAMCO',CW*0.5,CH*0.40);
      ctx.fillStyle='rgba(255,255,255,0.60)';ctx.font='400 34px Arial,sans-serif';
      ctx.fillText("WORLD'S LEADING ENERGY COMPANY",CW*0.5,CH*0.76);
    }
    function _bbAmex(ctx){
      ctx.fillStyle='#016FD0';ctx.fillRect(0,0,CW,CH);
      ctx.fillStyle='rgba(255,255,255,0.08)';
      ctx.beginPath();ctx.moveTo(CW*0.62,0);ctx.lineTo(CW,0);ctx.lineTo(CW*0.84,CH);ctx.lineTo(CW*0.46,CH);ctx.fill();
      ctx.strokeStyle='#ffffff';ctx.lineWidth=9;ctx.strokeRect(40,34,CH-68,CH-68);
      ctx.fillStyle='#ffffff';ctx.font='900 46px Arial,sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('AMEX',40+(CH-68)*0.5,CH*0.5);
      ctx.font='900 78px Arial,sans-serif';ctx.textAlign='left';
      ctx.fillText('AMERICAN EXPRESS',CH+40,CH*0.40);
      ctx.fillStyle='rgba(255,255,255,0.6)';ctx.font='400 34px Arial,sans-serif';
      ctx.fillText('OFFICIAL PARTNER OF FORMULA 1',CH+40,CH*0.75);
    }
    function _bbLV(ctx){
      var g=ctx.createLinearGradient(0,0,CW,0);
      g.addColorStop(0,'#33241b');g.addColorStop(0.5,'#52392a');g.addColorStop(1,'#33241b');
      ctx.fillStyle=g;ctx.fillRect(0,0,CW,CH);
      ctx.strokeStyle='rgba(200,164,74,0.18)';ctx.lineWidth=2;
      for(var dg=-CH;dg<CW;dg+=72){ctx.beginPath();ctx.moveTo(dg,0);ctx.lineTo(dg+CH,CH);ctx.stroke();}
      ctx.fillStyle='#C8A44A';ctx.font='900 120px Georgia,serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('LV',CW*0.11,CH*0.48);
      ctx.font='bold 84px Georgia,serif';ctx.fillText('LOUIS VUITTON',CW*0.57,CH*0.40);
      ctx.fillStyle='rgba(200,164,74,0.62)';ctx.font='400 32px Georgia,serif';
      ctx.fillText('MALLETIER \u00B7 MAISON FONDEE EN 1854',CW*0.57,CH*0.76);
    }
    var adDrawers=[_bbOracle,_bbF1,_bbMcLaren,_bbPetronas,_bbPirelli,_bbAramco,_bbAmex,_bbLV];
    var adEmissive=[0x0a1830,0x500010,0x3a2000,0x003533,0x1a1400,0x002018,0x002a50,0x241409];
    var bbTextures=[],bbMats=[];
    adDrawers.forEach(function(fn,idx){
      var cv=document.createElement('canvas');cv.width=CW;cv.height=CH;
      fn(cv.getContext('2d'));
      var tex=new THREE.CanvasTexture(cv);tex.anisotropy=4;
      bbTextures.push(tex);
      bbMats.push(new THREE.MeshStandardMaterial({
        map:tex,emissiveMap:tex,
        emissive:new THREE.Color(adEmissive[idx]),
        emissiveIntensity:0.9,roughness:0.55,metalness:0.05,side:THREE.DoubleSide
      }));
    });
    var mPost=new THREE.MeshStandardMaterial({color:0x555555,roughness:0.5,metalness:0.6});
    var pGeo=new THREE.CylinderGeometry(0.18,0.22,9,7);
    var bOff=TW*0.5+CURB+BH+2.5;
    var _bbList=[];
    for(var bi=0;bi<N;bi+=20){
      var bwp=waypoints[bi],bp=wpPerp(bi),bd=wpDir(bi);
      var bAng=Math.atan2(bd.x,bd.z);
      var slot=Math.floor(bi/20)%adDrawers.length;
      var phase=Math.floor(bi/20)%8;
      [-1,1].forEach(function(bs){
        // sponsor boards only where no street wall landed (plaza, grandstand/tower gaps) —
        // a board in front of a facade would clip it and double-clutter the canyon
        if(walled[(bs>0)?0:1][bi]||STANDS.some(function(s){return s[1]===bs&&Math.abs(((bi-s[0]+N*1.5)%N)-N/2)*WPD<s[2]/2+8;}))return;
        var bO=bOff+wallAt(bi,bs)-TW*0.5-CURB,bx=bwp.x+bp.x*bs*bO,bz=bwp.z+bp.z*bs*bO;
        if(inPitRect(bx,bz)||!clearsTrack(bx,bz,BH+0.5))return;
        var post=new THREE.Mesh(pGeo,mPost);
        post.position.set(bx,bwp.y+4.5,bz);scene.add(post);
        var bMat=bbMats[slot].clone();bMat.userData.live=1;
        var board=new THREE.Mesh(new THREE.BoxGeometry(10,3,0.3),bMat);
        board.position.set(bx,bwp.y+7.5,bz);board.rotation.y=bAng;scene.add(board);
        _bbList.push({mat:bMat,slot:slot,phase:phase});
        slot=(slot+3)%adDrawers.length;
      });
    }
    var _bbTick=0;
    setInterval(function(){
      _bbTick++;
      _bbList.forEach(function(bb){
        if((_bbTick+bb.phase)%8===0){
          // swap to an already-uploaded texture + change a uniform: no material.needsUpdate
          // here on purpose — setting it forces a shader recompile every interval, which
          // stalls the main thread (and clicks the audio graph) ~twice a second.
          bb.slot=(bb.slot+1)%adDrawers.length;
          bb.mat.map=bbTextures[bb.slot];
          bb.mat.emissiveMap=bbTextures[bb.slot];
          bb.mat.emissive.set(adEmissive[bb.slot]);
        }
      });
    },1500);
  })();
  // Fan life: neon event tents in the plaza gaps and ~80 walking spectators rendered as
  // two InstancedMesh draws (body + head). Walkers ping-pong along the sidewalk strip near
  // the grandstands; a share of them mill in circles around the tents.
  (function(){
    var standDefs=STANDS,standW=STANDS.map(function(s){return s[2];});
    var sideOff=TW*0.5+CURB+BH+8;
    // Fan-village spots: try the plaza fringes flanking each grandstand first, then fill any
    // long facade-free stretch around the lap (corners, the pre-district S/F run) so most of
    // the circuit has somewhere alive. Min spacing keeps villages from merging.
    var tentSpots=[];
    function tryTentSpot(twI,sT){
      twI=((twI%N)+N)%N;
      var siT=(sT>0)?0:1;
      if(walled[siT][twI]||tentSpots.length>=8) return false;
      var wpT2=waypoints[twI],pT2=wpPerp(twI);
      var tx2=wpT2.x+pT2.x*sT*(sideOff+3),tz2=wpT2.z+pT2.z*sT*(sideOff+3);
      if(inPitRect(tx2,tz2)||!clearsTrack(tx2,tz2,BH)) return false;
      // The built cluster spans ~±16.5 along the row (tents+flags) and -7.5..+7 across it
      // (picnic tables out front, stalls behind) — clear the whole footprint, not just the
      // centre, or row ends land on the track on the inside of corners.
      var ryT=Math.atan2(pT2.x*sT,pT2.z*sT),caT=Math.cos(ryT),saT=Math.sin(ryT);
      for(var fa=-16.5;fa<=16.5;fa+=8.25)for(var fb=-7.5;fb<=7;fb+=14.5){
        if(!clearsTrack(tx2+fa*caT+fb*saT,tz2-fa*saT+fb*caT,1.2)) return false;
      }
      for(var ei=0;ei<tentSpots.length;ei++){
        var ddx=tentSpots[ei].x-tx2,ddz=tentSpots[ei].z-tz2;
        if(ddx*ddx+ddz*ddz<70*70) return false;
      }
      tentSpots.push({x:tx2,y:wpT2.y,z:tz2,ry:Math.atan2(pT2.x*sT,pT2.z*sT),hue:tentSpots.length});
      return true;
    }
    standDefs.forEach(function(sd,ti3){
      var halfWp=Math.ceil((standW[ti3]*0.5+4)/SEG_LEN);
      [halfWp+2,-(halfWp+2),halfWp+7,-(halfWp+7),25,-25].some(function(o){return tryTentSpot(sd[0]+o,sd[1]);});
    });
    [0,1].forEach(function(siT){
      var sT=siT===0?1:-1,runT=0;
      for(var twI=0;twI<N;twI++){
        if(!walled[siT][twI]&&!blocked[siT][twI]) runT++; else runT=0;
        if(runT>=14){ tryTentSpot(twI-7,sT); runT=0; }
      }
    });
    var tPos=[],tIdx2=[],tCol=[];
    function pushBox(cx,cy,cz,w,h,d,ry,r,g,b2){
      var hw2=w/2,hd=d/2,c5=Math.cos(ry),s5=Math.sin(ry),base=tPos.length/3;
      [[-hw2,0,-hd],[hw2,0,-hd],[hw2,0,hd],[-hw2,0,hd],[-hw2,h,-hd],[hw2,h,-hd],[hw2,h,hd],[-hw2,h,hd]].forEach(function(v){
        tPos.push(cx+v[0]*c5+v[2]*s5,cy+v[1],cz-v[0]*s5+v[2]*c5);tCol.push(r,g,b2);
      });
      [[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7],[4,5,6],[4,6,7]].forEach(function(f){
        tIdx2.push(base+f[0],base+f[1],base+f[2]);
      });
    }
    function pushRoof(cx,cy,cz,w,h,d,ry,r,g,b2){
      var hw2=w/2,hd=d/2,c5=Math.cos(ry),s5=Math.sin(ry),base=tPos.length/3;
      [[-hw2,0,-hd],[hw2,0,-hd],[hw2,0,hd],[-hw2,0,hd],[0,h,0]].forEach(function(v){
        tPos.push(cx+v[0]*c5+v[2]*s5,cy+v[1],cz-v[0]*s5+v[2]*c5);tCol.push(r,g,b2);
      });
      [[0,4,1],[1,4,2],[2,4,3],[3,4,0]].forEach(function(f){tIdx2.push(base+f[0],base+f[1],base+f[2]);});
    }
    var signNames=['FAN ZONE','TOKYO EATS','TEAM MERCH','PIT VIEW','GRID WALK'];
    var signMats=signNames.map(function(nm,si4){
      var cv=document.createElement('canvas');cv.width=512;cv.height=128;var g4=cv.getContext('2d');
      g4.fillStyle='#0a0a10';g4.fillRect(0,0,512,128);
      var nc=['#22d3ee','#ffb52e','#ff3b4e','#8b7bff','#3ee07a'][si4];
      g4.strokeStyle=nc;g4.lineWidth=5;g4.strokeRect(8,8,496,112);
      g4.fillStyle=nc;g4.font='900 56px '+JFONT;g4.textAlign='center';g4.textBaseline='middle';
      g4.fillText(nm,256,66);
      var tx3=new THREE.CanvasTexture(cv);
      return new THREE.MeshStandardMaterial({map:tx3,emissiveMap:tx3,emissive:0xffffff,emissiveIntensity:1.1,roughness:0.5});
    });
    // Fan villages: each surviving spot becomes a cluster — a row of neon tents, a food-stall
    // row behind, picnic tables in front, string lights between tent peaks (one Points + one
    // LineSegments draw for all zones) and a couple of waving team flags.
    var bulbPts=[],wirePts=[];
    var flagPoleGeo=new THREE.CylinderGeometry(0.05,0.07,4.2,5);
    var flagPoleMat=new THREE.MeshStandardMaterial({color:0x2a2c30,roughness:0.85,metalness:0.15});
    tentSpots.forEach(function(ts,ti4){
      var ca=Math.cos(ts.ry),sa=Math.sin(ts.ry);
      function vx(a,b){return ts.x+a*ca+b*sa;}
      function vz(a,b){return ts.z-a*sa+b*ca;}
      var nT=3+(ti4%3),half=(nT-1)*0.5;
      var peaks=[];
      for(var tk=0;tk<nT;tk++){
        var ta=(tk-half)*6.4;
        var hue=NEON_CYCLE[(ts.hue+tk)%NEON_CYCLE.length];
        var r=((hue>>16)&255)/255,g=((hue>>8)&255)/255,b2=(hue&255)/255;
        pushBox(vx(ta,0),ts.y,vz(ta,0),4.6,2.6,3.2,ts.ry,0.07,0.07,0.10);
        pushRoof(vx(ta,0),ts.y+2.6,vz(ta,0),5.4,1.6,4.0,ts.ry,r*0.55,g*0.55,b2*0.55);
        peaks.push({x:vx(ta,0),z:vz(ta,0)});
      }
      for(var sk=0;sk<3;sk++){
        var sa2=(sk-1)*4.4;
        pushBox(vx(sa2,5.6),ts.y,vz(sa2,5.6),2.0,1.2,1.2,ts.ry,0.10,0.10,0.13);
        pushRoof(vx(sa2,5.6),ts.y+1.2,vz(sa2,5.6),2.6,0.7,1.8,ts.ry,0.55,0.38,0.16);
      }
      for(var pk=0;pk<4;pk++){
        var pa=(pk-1.5)*3.6,pb=-4.6-(pk%2)*1.6;
        pushBox(vx(pa,pb),ts.y,vz(pa,pb),0.4,0.66,0.4,ts.ry,0.13,0.11,0.09);
        pushBox(vx(pa,pb),ts.y+0.66,vz(pa,pb),1.8,0.12,0.9,ts.ry,0.22,0.18,0.13);
      }
      for(var lk=0;lk<peaks.length-1;lk++){
        var pA=peaks[lk],pB=peaks[lk+1];
        for(var bk=0;bk<=4;bk++){
          var bt=bk/4,sag=0.55*4*bt*(1-bt);
          var bxp=pA.x+(pB.x-pA.x)*bt,bzp=pA.z+(pB.z-pA.z)*bt,byp=ts.y+4.25-sag;
          if(bk>0){
            var pt=(bk-1)/4,ps=0.55*4*pt*(1-pt);
            wirePts.push(pA.x+(pB.x-pA.x)*pt,ts.y+4.25-ps,pA.z+(pB.z-pA.z)*pt,bxp,byp,bzp);
          }
          bulbPts.push(bxp,byp,bzp);
        }
      }
      for(var fk=0;fk<2;fk++){
        var fa2=(fk===0?-1:1)*(half*6.4+3.4);
        var fxp=vx(fa2,-2.5),fzp=vz(fa2,-2.5);
        var fp=new THREE.Mesh(flagPoleGeo,flagPoleMat);
        fp.position.set(fxp,ts.y+2.1,fzp);scene.add(fp);
        var fhue=NEON_CYCLE[(ts.hue+fk*3+1)%NEON_CYCLE.length];
        var fl=new THREE.Mesh(new THREE.PlaneGeometry(1.5,0.9),
          new THREE.MeshStandardMaterial({color:fhue,emissive:fhue,emissiveIntensity:0.45,side:THREE.DoubleSide,roughness:0.6}));
        fl.position.set(fxp,ts.y+3.7,fzp);fl.rotation.y=ts.ry;
        scene.add(fl);fanFlags.push({flag:fl,ry:ts.ry,ph:Math.random()*6.28});
      }
      var sgn=new THREE.Mesh(new THREE.PlaneGeometry(3.6,0.9),signMats[ti4%signMats.length]);
      sgn.position.set(vx(0,-1.65),ts.y+2.25,vz(0,-1.65));
      sgn.rotation.y=ts.ry+Math.PI;scene.add(sgn);
    });
    if(bulbPts.length){
      var blGeo=new THREE.BufferGeometry();
      blGeo.setAttribute('position',new THREE.Float32BufferAttribute(bulbPts,3));
      scene.add(new THREE.Points(blGeo,new THREE.PointsMaterial({color:0xffe2b0,size:0.46,sizeAttenuation:true})));
      var wrGeo=new THREE.BufferGeometry();
      wrGeo.setAttribute('position',new THREE.Float32BufferAttribute(wirePts,3));
      scene.add(new THREE.LineSegments(wrGeo,new THREE.LineBasicMaterial({color:0x101014})));
    }
    if(tPos.length){
      var tGeo=new THREE.BufferGeometry();
      tGeo.setAttribute('position',new THREE.Float32BufferAttribute(tPos,3));
      tGeo.setAttribute('color',new THREE.Float32BufferAttribute(tCol,3));
      tGeo.setIndex(tIdx2);tGeo.computeVertexNormals();
      scene.add(new THREE.Mesh(tGeo,new THREE.MeshStandardMaterial({vertexColors:true,emissive:0x18181c,emissiveIntensity:0.4,roughness:0.8})));
    }
    // Walkers: sidewalk strips flanking each grandstand, plus millers circling the tents.
    standDefs.forEach(function(sd){
      for(var k=-2;k<=2;k++){
        var wI=((sd[0]+k*14)%N+N)%N,siW=(sd[1]>0)?0:1;
        var wpW=waypoints[wI],pW=wpPerp(wI),dW=wpDir(wI);
        var off2=sideOff+1.5+Math.random()*4;
        var wx2=wpW.x+pW.x*sd[1]*off2,wz2=wpW.z+pW.z*sd[1]*off2;
        if(inPitRect(wx2,wz2)||!clearsTrack(wx2,wz2,BH)) continue;
        if(walled[siW][wI]&&!blocked[siW][wI]) continue;
        fanWalk.push({kind:'walk',x0:wx2,y:wpW.y,z0:wz2,dx:dW.x,dz:dW.z,
          len:9+Math.random()*14,t:Math.random(),spd:(0.045+Math.random()*0.05),dir:1,ph:Math.random()*6.28});
      }
    });
    // circuit-wide strollers: open verge where no facade landed, otherwise the sidewalk strip
    // between the barrier zone and the storefronts (skipped where the alley is too narrow)
    var walkBase=TW*0.5+CURB+BH+1.0;
    for(var cwI=0;cwI<N;cwI+=10){
      var sC=((cwI/10)|0)%2===0?1:-1,siC=(sC>0)?0:1;
      var wpC=waypoints[cwI],pC=wpPerp(cwI),dC=wpDir(cwI);
      var offC;
      if(walled[siC][cwI]){
        var faceC=null;
        for(var dii=0;dii<DISTRICTS.length;dii++){if(cwI>=DISTRICTS[dii].a&&cwI<DISTRICTS[dii].b){faceC=DISTRICTS[dii].face;break;}}
        if(faceC===null||faceC-6.0<=walkBase) continue;
        offC=walkBase+Math.random()*(faceC-6.0-walkBase);
      } else if(blocked[siC][cwI]){
        continue;
      } else {
        offC=sideOff+1.0+Math.random()*4.5;
      }
      var cwx=wpC.x+pC.x*sC*offC,cwz=wpC.z+pC.z*sC*offC;
      if(inPitRect(cwx,cwz)||!clearsTrack(cwx,cwz,BH)) continue;
      fanWalk.push({kind:'walk',x0:cwx,y:wpC.y,z0:cwz,dx:dC.x,dz:dC.z,
        len:8+Math.random()*16,t:Math.random(),spd:0.04+Math.random()*0.055,dir:Math.random()<0.5?1:-1,ph:Math.random()*6.28});
    }
    tentSpots.forEach(function(ts){
      var caM=Math.cos(ts.ry),saM=Math.sin(ts.ry);
      for(var mi2=0;mi2<7;mi2++){
        fanWalk.push({kind:'mill',cx:ts.x+(Math.random()-0.5)*7,y:ts.y,cz:ts.z+(Math.random()-0.5)*5,
          r:1.6+Math.random()*2.2,a:Math.random()*6.28,va:(0.25+Math.random()*0.3)*(Math.random()<0.5?-1:1),ph:Math.random()*6.28});
      }
      for(var qi2=0;qi2<2;qi2++){
        var qa=(Math.random()-0.5)*8;
        fanWalk.push({kind:'mill',cx:ts.x+qa*caM+4.6*saM,y:ts.y,cz:ts.z-qa*saM+4.6*caM,
          r:0.8+Math.random()*0.9,a:Math.random()*6.28,va:(0.18+Math.random()*0.2)*(Math.random()<0.5?-1:1),ph:Math.random()*6.28});
      }
    });
    if(fanWalk.length){
      fanBody=new THREE.InstancedMesh(folkGeometry(true),folkMaterial(1),fanWalk.length);fanBody.castShadow=true;fanBody.frustumCulled=false;
      for(var fi2=0;fi2<fanWalk.length;fi2++) fanBody.setColorAt(fi2,kitColor());
      scene.add(fanBody);
    }
    // FIA staff & officials: hi-vis orange marshals at the corner posts, white officials and
    // yellow security at the gantries, grandstand entrances and pit entry/exit. Slightly
    // emissive bodies so the vests read under the floodlights; same two-draw-call pattern.
    var STAFF_ORANGE=0xff7a00,STAFF_WHITE=0xf2f2f5,STAFF_YELLOW=0xffd400;
    function faceTrack(pp,sde){return Math.atan2(-pp.x*sde,-pp.z*sde);}
    for(var mp2=70;mp2<N;mp2+=120){
      var sdM=((mp2/120)|0)%2?1:-1;
      var wpM=waypoints[mp2%N],ppM=wpPerp(mp2%N),ddM=wpDir(mp2%N);
      var offM=wallAt(mp2,sdM)+BH+0.8;
      for(var sm2=0;sm2<2;sm2++){
        var alM=(sm2===0?-1.3:1.3);
        var sxM=wpM.x+ppM.x*sdM*offM+ddM.x*alM,szM=wpM.z+ppM.z*sdM*offM+ddM.z*alM;
        if(inPitRect(sxM,szM)||!clearsTrack(sxM,szM,BH*0.5))continue;
        staffWalk.push({kind:'stand',x:sxM,y:wpM.y,z:szM,ry:faceTrack(ppM,sdM),ph:Math.random()*6.28,col:STAFF_ORANGE});
      }
    }
    GANTRY_WPS.forEach(function(gwp2){
      [1,-1].forEach(function(sG){
        var wpG2=waypoints[gwp2],ppG2=wpPerp(gwp2),ddG2=wpDir(gwp2);
        var gx2=wpG2.x+ppG2.x*sG*(sideOff-2),gz2=wpG2.z+ppG2.z*sG*(sideOff-2);
        if(inPitRect(gx2,gz2)||!clearsTrack(gx2,gz2,BH))return;
        staffWalk.push({kind:'stand',x:gx2,y:wpG2.y,z:gz2,ry:faceTrack(ppG2,sG),ph:Math.random()*6.28,col:STAFF_WHITE});
        staffWalk.push({kind:'walk',x0:gx2+ddG2.x*2,y:wpG2.y,z0:gz2+ddG2.z*2,dx:ddG2.x,dz:ddG2.z,
          len:6,t:Math.random(),spd:0.05,dir:1,ph:Math.random()*6.28,col:STAFF_YELLOW});
      });
    });
    standDefs.forEach(function(sd2){
      var wpS=waypoints[sd2[0]],ppS=wpPerp(sd2[0]),ddS=wpDir(sd2[0]);
      var bxS=wpS.x+ppS.x*sd2[1]*(sideOff-3),bzS=wpS.z+ppS.z*sd2[1]*(sideOff-3);
      if(inPitRect(bxS,bzS)||!clearsTrack(bxS,bzS,BH))return;
      [-8,8].forEach(function(alS){
        staffWalk.push({kind:'stand',x:bxS+ddS.x*alS,y:wpS.y,z:bzS+ddS.z*alS,ry:faceTrack(ppS,sd2[1])+Math.PI,ph:Math.random()*6.28,col:STAFF_YELLOW});
      });
      staffWalk.push({kind:'walk',x0:bxS-ddS.x*5,y:wpS.y,z0:bzS-ddS.z*5,dx:ddS.x,dz:ddS.z,
        len:10,t:Math.random(),spd:0.045,dir:1,ph:Math.random()*6.28,col:STAFF_WHITE});
    });
    // pit entry/exit marshals: first and last waypoint whose verge borders the pit complex
    var pitWps=[];
    for(var pwi=0;pwi<N;pwi++){
      var wpp2=waypoints[pwi],ppp2=wpPerp(pwi);
      [1,-1].forEach(function(sp2){
        if(inPitRect(wpp2.x+ppp2.x*sp2*14,wpp2.z+ppp2.z*sp2*14))pitWps.push({i:pwi,s:sp2});
      });
    }
    if(pitWps.length>1){
      [pitWps[0],pitWps[pitWps.length-1]].forEach(function(pe){
        var wpE=waypoints[pe.i],ppE=wpPerp(pe.i),ddE=wpDir(pe.i);
        var exE=wpE.x+ppE.x*pe.s*(TW*0.5+CURB+2.0),ezE=wpE.z+ppE.z*pe.s*(TW*0.5+CURB+2.0);
        staffWalk.push({kind:'stand',x:exE,y:wpE.y,z:ezE,ry:faceTrack(ppE,pe.s),ph:Math.random()*6.28,col:STAFF_ORANGE});
        staffWalk.push({kind:'stand',x:exE+ddE.x*1.4,y:wpE.y,z:ezE+ddE.z*1.4,ry:faceTrack(ppE,pe.s),ph:Math.random()*6.28,col:STAFF_ORANGE});
      });
    }
    if(staffWalk.length){
      staffBody=new THREE.InstancedMesh(folkGeometry(true),folkMaterial(2),staffWalk.length);staffBody.castShadow=true;staffBody.frustumCulled=false;
      for(var si5=0;si5<staffWalk.length;si5++) staffBody.setColorAt(si5,lc(staffWalk[si5].col));
      scene.add(staffBody);
    }
  })();
  (function(){
    var bmPole=new THREE.MeshStandardMaterial({color:0xbbbbbb,roughness:0.5,metalness:0.4});
    var bmPGeo=new THREE.CylinderGeometry(0.06,0.07,5,5);
    var bmDists=[{d:64,n:'150'},{d:43,n:'100'},{d:21,n:'50'}];
    var bmCorners=[],bmLast=-100;
    for(var bqi=0;bqi<N;bqi+=5){
      var bmDA=wpDir(bqi),bmDB=wpDir((bqi+10)%N);
      var bmCross=Math.abs(bmDA.x*bmDB.z-bmDA.z*bmDB.x);
      if(bmCross>0.42&&bqi-bmLast>60){bmCorners.push(bqi);bmLast=bqi;}
    }
    bmCorners.slice(0,10).forEach(function(bci){
      bmDists.forEach(function(bmd){
        var bmwi=(bci-bmd.d+N)%N;
        var bmwp=waypoints[bmwi],bmpp=wpPerp(bmwi),bmdir=wpDir(bmwi);
        var bmAng=Math.atan2(bmdir.x,bmdir.z);
        var bmOff=TW*0.5+CURB+BH+4.0;
        [1,-1].forEach(function(bms){
          var bO=bmOff+wallAt(bmwi,bms)-TW*0.5-CURB,bmpx=bmwp.x+bmpp.x*bms*bO,bmpz=bmwp.z+bmpp.z*bms*bO;
          if(inPitRect(bmpx,bmpz)) return;
          var bmPl=new THREE.Mesh(bmPGeo,bmPole);
          bmPl.position.set(bmpx,bmwp.y+2.5,bmpz);scene.add(bmPl);
          var bCV=document.createElement('canvas');bCV.width=128;bCV.height=192;
          var bCTX=bCV.getContext('2d');
          bCTX.fillStyle='#111111';bCTX.fillRect(0,0,128,192);
          bCTX.fillStyle='#ffffff';bCTX.font='bold 120px Arial';
          bCTX.textAlign='center';bCTX.textBaseline='middle';bCTX.fillText(bmd.n,64,100);
          var bTX=new THREE.CanvasTexture(bCV);
          var bmBd=new THREE.Mesh(new THREE.BoxGeometry(0.6,0.9,0.08),
            new THREE.MeshStandardMaterial({map:bTX,roughness:0.8}));
          bmBd.position.set(bmpx,bmwp.y+4.5,bmpz);bmBd.rotation.y=bmAng;scene.add(bmBd);
        });
      });
    });
  })();

  function buildMarshalPost(wpIdx,side){
    var wp=waypoints[wpIdx%N],pp=wpPerp(wpIdx%N);
    var off=wallAt(wpIdx,side)+1.6;
    var bx=wp.x+pp.x*side*off,bz=wp.z+pp.z*side*off;
    var faceAng=Math.atan2(-pp.x*side,-pp.z*side);
    var grp=new THREE.Group();grp.position.set(bx,wp.y,bz);grp.rotation.y=faceAng;
    var mSuit=new THREE.MeshStandardMaterial({color:0xe8e8ec,roughness:0.7});
    var mDark=new THREE.MeshStandardMaterial({color:0x20242b,roughness:0.85});
    var mSkin=new THREE.MeshStandardMaterial({color:0xd9b18c,roughness:0.85});
    function part(geo,mat,x,y,z,rx,rz){var m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);if(rx)m.rotation.x=rx;if(rz)m.rotation.z=rz;m.castShadow=true;grp.add(m);return m;}
    part(new THREE.CylinderGeometry(0.2,0.16,0.62,8),mSuit,0,1.14,0);
    part(new THREE.CylinderGeometry(0.07,0.07,0.52,6),mDark,-0.1,0.5,0);
    part(new THREE.CylinderGeometry(0.07,0.07,0.52,6),mDark,0.1,0.5,0);
    part(new THREE.SphereGeometry(0.13,10,8),mSkin,0,1.54,0);
    var hel=part(new THREE.SphereGeometry(0.16,12,9),mDark,0,1.57,0.01);hel.scale.set(1,0.85,1.05);
    part(new THREE.CylinderGeometry(0.05,0.05,0.5,6),mSuit,-0.24,1.1,0.16,0.7);
    var pole=new THREE.Mesh(new THREE.CylinderGeometry(0.028,0.028,1.5,6),mDark);
    pole.position.set(0.34,1.85,0.2);pole.rotation.z=-0.5;grp.add(pole);
    part(new THREE.CylinderGeometry(0.05,0.05,0.6,6),mSuit,0.2,1.34,0.16,0.8,0.5);
    var flagMat=new THREE.MeshStandardMaterial({color:0xffd400,side:THREE.DoubleSide,roughness:0.6,emissive:0x000000});
    var flag=new THREE.Mesh(new THREE.PlaneGeometry(0.95,0.6,1,1),flagMat);
    flag.position.set(0.95,2.25,0.2);flag.visible=false;grp.add(flag);
    scene.add(grp);
    marshals.push({flag:flag,mat:flagMat,pivotX:0.5,ph:Math.random()*6.28});
  }
  for(var _mp=70;_mp<N;_mp+=120) buildMarshalPost(_mp,((_mp/120)|0)%2?1:-1);

  CITY.build({std:std,lc:lc,srgbTex:srgbTex,steelD:steelD,conc:concMat,beacon:beaconMat});
  (function buildSky(){
    var cx=0,cz=0;for(var si=0;si<N;si++){cx+=waypoints[si].x;cz+=waypoints[si].z;}cx/=N;cz/=N;
    var mBody=new THREE.MeshStandardMaterial({color:0x1b1f26,roughness:0.5,metalness:0.3});
    var mGlass=new THREE.MeshStandardMaterial({color:0x223044,roughness:0.2,metalness:0.6,emissive:0x05101f});
    var mRot=new THREE.MeshStandardMaterial({color:0x111111,roughness:0.7});
    var heli=new THREE.Group();
    var body=new THREE.Mesh(new THREE.SphereGeometry(3.2,12,10),mBody);body.scale.set(1.6,1,1);heli.add(body);
    var nose=new THREE.Mesh(new THREE.SphereGeometry(2.2,12,10),mGlass);nose.scale.set(1.1,0.8,0.9);nose.position.set(4.2,-0.2,0);heli.add(nose);
    var boom=new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.3,8,8),mBody);boom.rotation.z=Math.PI/2;boom.position.set(-6,0.4,0);heli.add(boom);
    var fin=new THREE.Mesh(new THREE.BoxGeometry(1.2,2.2,0.3),mBody);fin.position.set(-9.4,1,0);heli.add(fin);
    var skid1=new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.18,7,6),mBody);skid1.rotation.z=Math.PI/2;skid1.position.set(0,-3,1.8);heli.add(skid1);
    var skid2=skid1.clone();skid2.position.z=-1.8;heli.add(skid2);
    var rotor=new THREE.Group();
    for(var ri=0;ri<2;ri++){var bl=new THREE.Mesh(new THREE.BoxGeometry(16,0.12,0.7),mRot);bl.rotation.y=ri*Math.PI/2;rotor.add(bl);}
    rotor.position.set(0,3.4,0);heli.add(rotor);
    heli.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2,0.2,1.4,6),mBody)).position.set(0,2.9,0);
    var trotor=new THREE.Group();var tbl=new THREE.Mesh(new THREE.BoxGeometry(0.1,3,0.4),mRot);trotor.add(tbl);var tbl2=tbl.clone();tbl2.rotation.x=Math.PI/2;trotor.add(tbl2);
    trotor.position.set(-9.4,1,0.6);heli.add(trotor);
    var navL=new THREE.Mesh(new THREE.SphereGeometry(0.3,6,6),new THREE.MeshBasicMaterial({color:0xff3030}));navL.position.set(0,-3.2,0);heli.add(navL);
    var hb=new THREE.Mesh(new THREE.ConeGeometry(26,150,24,1,true),beamMat(0.05));hb.position.set(0,-78,0);heli.add(hb);
    scene.add(heli);
    skyObjs.push({grp:heli,rotor:rotor,trotor:trotor,nav:navL,kind:'heli',cx:cx,cz:cz,ang:0,radius:340,height:175,speed:0.12});

    var mEnv=new THREE.MeshStandardMaterial({color:0xdadfe6,roughness:0.45,emissive:0x5a6a9a,emissiveIntensity:0.5});
    var blimp=new THREE.Group();
    var env=new THREE.Mesh(new THREE.SphereGeometry(14,16,12),mEnv);env.scale.set(2.2,1,1);blimp.add(env);
    var tailA=new THREE.Mesh(new THREE.BoxGeometry(5,7,0.5),mEnv);tailA.position.set(-27,0,0);blimp.add(tailA);
    var tailB=tailA.clone();tailB.rotation.x=Math.PI/2;blimp.add(tailB);
    var gond=new THREE.Mesh(new THREE.BoxGeometry(6,2.2,2.4),mBody);gond.position.set(2,-13,0);blimp.add(gond);
    blimp.position.set(-650,265,-520);scene.add(blimp);
    skyObjs.push({grp:blimp,kind:'blimp',vx:9,xmin:-650,xmax:650});
  })();
}
// Paint the night map: floodlight by distance from the road and pit lane, spill around shops, signs and stands.
function bakeNight(){
  var W=nightTex.image.width,H=nightTex.image.height,sx=W/NB[2],sz=H/NB[3],D=new Float32Array(W*H).fill(1e9),I=new Uint16Array(W*H),out=nightTex.image.data;
  function splat(x,z,w,k){var cx=(x-NB[0])*sx,cz=(z-NB[1])*sz,r=62*sx,a,b;
    for(b=Math.max(0,cz-r|0);b<Math.min(H,cz+r);b++)for(a=Math.max(0,cx-r|0);a<Math.min(W,cx+r);a++){var d=Math.hypot((a+0.5-cx)/sx,(b+0.5-cz)/sz)-w,j=b*W+a;if(d<D[j]){D[j]=d;I[j]=k;}}}
  for(var i=0;i<N;i++) splat(waypoints[i].x,waypoints[i].z,Math.max(wallAt(i,1),wallAt(i,-1))+1,i);
  for(i=0;i<=PIT_SEGS;i+=3) splat(pitPts[i].x,pitPts[i].z,13,65535);
  standAnchors.forEach(function(s){for(var k=-1;k<=1;k+=0.5) splat(s.x+s.dx*k*s.w,s.z+s.dz*k*s.w,2,65534);});
  var c=document.createElement('canvas');c.width=W;c.height=H;var g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,W,H);g.globalCompositeOperation='lighter';
  SPILL.forEach(function(q){var x=(q[0]-NB[0])*sx,z=(q[1]-NB[1])*sz,r=q[2]*sx,gr=g.createRadialGradient(x,z,0,x,z,r),f='rgba('+q[3].join(',')+',';
    gr.addColorStop(0,f+(0.55*q[4]).toFixed(3)+')');gr.addColorStop(0.4,f+(0.20*q[4]).toFixed(3)+')');gr.addColorStop(1,f+'0)');g.fillStyle=gr;g.fillRect(x-r,z-r,2*r,2*r);});
  var px=g.getImageData(0,0,W,H).data;
  for(i=0;i<W*H;i++){var d=Math.max(0,D[i]),f=I[i]<65534?0.86+0.20*Math.cos(6.2832*(I[i]-6)/LSTEP):I[i]===65534?0.62:1;
    f*=Math.exp(-d*d/420);out[i*4]=px[i*4];out[i*4+1]=px[i*4+1];out[i*4+2]=px[i*4+2];out[i*4+3]=Math.round(255*Math.min(1,0.94*f));}
  for(i=0;i<W*H;i++){var ex=i%W,ey=i/W|0;if(ex<2||ey<2||ex>W-3||ey>H-3) out[i*4]=out[i*4+1]=out[i*4+2]=out[i*4+3]=0;}
  nightTex.needsUpdate=true;
  W=lampTex.image.width;H=lampTex.image.height;c.width=W;c.height=H;g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,W,H);g.fillStyle='#fff';sx=W/NB[2];sz=H/NB[3];
  LAMPS.forEach(function(l){g.save();g.translate((l[0]-NB[0])*sx,(l[1]-NB[1])*sz);g.rotate(-l[2]);g.fillRect(-2.6*sx,-0.8*sz,5.2*sx,1.6*sz);g.restore();});
  lampTex.image.data.set(g.getImageData(0,0,W,H).data);lampTex.needsUpdate=true;
}
// Build the (heavy) 3D world lazily so it never blocks the dashboard's first paint. It is
// kicked off in the background just after load, and openGame() calls ensureWorld() as a
// guaranteed fallback before the first frame renders.
var _worldBuilt=false;
// The world's colours and canvases are authored in sRGB; convert them once into the linear
// working space (cars and anything tagged userData.cm already are) so the sRGB output pass
// shows true colour and contrast instead of a washed-out pastel cast.
function colorManage(root){
  function cm(m){if(!m||m.userData.cm)return;m.userData.cm=1;
    if(m.color&&!m.isShaderMaterial)m.color.convertSRGBToLinear();if(m.emissive)m.emissive.convertSRGBToLinear();
    ['map','emissiveMap'].forEach(function(k){var t=m[k];if(t&&t.encoding!==THREE.sRGBEncoding){t.encoding=THREE.sRGBEncoding;t.needsUpdate=true;}});
    m.needsUpdate=true;}
  (function walk(o){if(o===gameCam||(o.userData&&(o.userData.wheels||o.userData.cm)))return;
    if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(cm);
    if(o.isLight&&!o.userData.cm){o.userData.cm=1;o.color.convertSRGBToLinear();if(o.groundColor)o.groundColor.convertSRGBToLinear();}
    o.children.forEach(walk);})(root);
}
function setCrowdDensity(k){quality.crowd=k;crowdIMs.forEach(function(m){m.count=Math.round(m.userData.full*k);});}
// Wet asphalt streaks: last frame's glow image, mirrored at the horizon and smeared towards the camera.
var wetU={uWet:{value:0},uGl:{value:null},uRs:{value:new THREE.Vector2(1,1)},uHz:{value:0.5}};
function wetRoad(m){
  m.onBeforeCompile=function(s){for(var k in wetU)s.uniforms[k]=wetU[k];
    s.fragmentShader='uniform sampler2D uGl;uniform vec2 uRs;uniform float uWet,uHz;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',
      ['#include <emissivemap_fragment>','if(uWet>0.){vec2 q=gl_FragCoord.xy/uRs;float d=max(uHz-q.y,.004);vec3 a=vec3(0.);float jx=(texture2D(map,vUv*.21).g-.5)*.05;',
       'for(int i=0;i<7;i++){float f=float(i)/6.;a+=texture2D(uGl,vec2(q.x+jx*(.4+f),uHz+d*(.25+f*1.9)+.006)).rgb*(1.1-f*.75);}',
       'float pud=.55+.75*smoothstep(.35,.65,texture2D(map,vUv*.043).g);a=min(a,vec3(1.2));if(a.r>=0.&&a.g>=0.&&a.b>=0.)totalEmissiveRadiance+=a*min(uWet*pud,1.6)*smoothstep(.62,.05,d);}'].join('\n'));};
  m.customProgramCacheKey=function(){return 'road';};
}
function setRoadWet(k){wetU.uWet.value=k?1.5:0;[roadMat,pitRoadMat].forEach(function(m){if(!m) return;m.roughness=k?0.24:0.80;m.envMapIntensity=k?1.1:0.5;m.color.setScalar(k?0.40:1);m.normalScale.setScalar(k?0.28:0.55);});}
// Merge everything that never moves into one mesh per material and 240 m map cell: thousands of
// draw calls become a few hundred, and off-screen cells are still culled.
var nearOnly=[],_nearTick=0;
function cullNear(){
  if(++_nearTick%6) return;var c=gameCam.position;
  nearOnly.forEach(function(o){var dx=o.position.x-c.x,dz=o.position.z-c.z;o.visible=dx*dx+dz*dz<(o.userData.showCar?8100:14400);});
}
function batchStatic(){
  function dyn(o){if(o)o.userData.dyn=1;}
  idleFolk.forEach(function(f){dyn(f.head);dyn(f.grp);});skyObjs.forEach(function(s){dyn(s.grp);});
  for(var k in teamCrew) dyn(teamCrew[k].grp);
  marshals.forEach(function(m){dyn(m.flag);});fanFlags.forEach(function(m){dyn(m.flag);});
  scene.updateMatrixWorld(true);
  var same={},texId=function(t){return t?t.uuid+t.repeat.x+t.repeat.y:'';};
  scene.traverse(function(o){var m=o.material;if(!o.isMesh||!m||Array.isArray(m)||!m.isMeshStandardMaterial||m.isMeshPhysicalMaterial||m.userData.live||m.onBeforeCompile!==THREE.Material.prototype.onBeforeCompile) return;
    for(var q=o;q;q=q.parent) if(q.userData.dyn||q.userData.wheels) return;
    var k=[m.color.getHex(),m.emissive.getHex(),m.emissiveIntensity,m.roughness,m.metalness,m.side,m.transparent,m.opacity,m.vertexColors,m.depthWrite,m.polygonOffsetFactor,m.userData.env||0,texId(m.map),texId(m.emissiveMap),texId(m.normalMap),texId(m.roughnessMap)].join('_');
    if(same[k]) o.material=same[k];else same[k]=m;});
  var bins={},gone=[],v=new THREE.Vector3(),nm=new THREE.Matrix3();
  (function walk(o){
    if(o===gameCam||o.userData.dyn||o.userData.wheels||o===skyDome) return;
    if(o.isMesh&&!o.isInstancedMesh&&o.visible&&!Array.isArray(o.material)&&!o.material.isShaderMaterial&&!o.children.length&&!o.onBeforeRender.length&&o.geometry.attributes.normal&&o.geometry.attributes.position.count<9000&&o.renderOrder===0){
      var g=o.geometry;if(!g.boundingSphere)g.computeBoundingSphere();v.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
      if(g.boundingSphere.radius<140){var key=[o.material.uuid,o.castShadow?1:0,o.receiveShadow?1:0,Math.floor(v.x/240),Math.floor(v.z/240)].join('|');(bins[key]=bins[key]||[]).push(o);}
    }
    o.children.forEach(walk);
  })(scene);
  for(k in bins){
    var L=bins[k],m=L[0].material,nv=0,ni=0;if(L.length<2) continue;
    L.forEach(function(o){var g=o.geometry;nv+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count;});
    var P0=new Float32Array(nv*3),N0=new Float32Array(nv*3),U0=new Float32Array(nv*2),C0=m.vertexColors?new Float32Array(nv*3):null,I0=new Uint32Array(ni),a=0,b=0;
    L.forEach(function(o){
      var g=o.geometry,p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv,c=g.attributes.color,j,flip=o.matrixWorld.determinant()<0;nm.getNormalMatrix(o.matrixWorld);
      for(j=0;j<p.count;j++){
        v.fromBufferAttribute(p,j).applyMatrix4(o.matrixWorld);v.toArray(P0,(a+j)*3);
        v.fromBufferAttribute(n,j).applyMatrix3(nm).normalize();v.toArray(N0,(a+j)*3);
        if(u){U0[(a+j)*2]=u.getX(j);U0[(a+j)*2+1]=u.getY(j);}
        if(C0){C0[(a+j)*3]=c?c.getX(j):1;C0[(a+j)*3+1]=c?c.getY(j):1;C0[(a+j)*3+2]=c?c.getZ(j):1;}
      }
      var cnt=g.index?g.index.count:p.count;
      for(j=0;j<cnt;j++)I0[b+j]=a+(g.index?g.index.getX(j):j);
      if(flip)for(j=0;j<cnt;j+=3){var t=I0[b+j];I0[b+j]=I0[b+j+1];I0[b+j+1]=t;}
      a+=p.count;b+=cnt;gone.push(o);
    });
    var G=new THREE.BufferGeometry();
    G.setAttribute('position',new THREE.BufferAttribute(P0,3));G.setAttribute('normal',new THREE.BufferAttribute(N0,3));G.setAttribute('uv',new THREE.BufferAttribute(U0,2));
    if(C0)G.setAttribute('color',new THREE.BufferAttribute(C0,3));G.setIndex(new THREE.BufferAttribute(I0,1));
    var M=new THREE.Mesh(G,m);M.castShadow=L[0].castShadow;M.receiveShadow=L[0].receiveShadow;scene.add(M);
  }
  gone.forEach(function(o){o.parent.remove(o);});
  // small moving things only draw when the camera is near them
  scene.children.forEach(function(o){if(o.userData.dyn||o.userData.showCar) nearOnly.push(o);});
  nearOnly=nearOnly.filter(function(o){return !o.userData.keep&&!o.isInstancedMesh;});
  skyObjs.forEach(function(s){var i=nearOnly.indexOf(s.grp);if(i>=0) nearOnly.splice(i,1);});
  scene.traverse(function(o){if(!o.userData.dyn&&o.isMesh&&!o.parent.userData.dyn&&o.parent===scene&&!o.isInstancedMesh&&o!==skyDome){o.updateMatrix();o.matrixAutoUpdate=false;}});
}
function ensureWorld(){ if(_worldBuilt) return; buildWorld(); bakeNight(); colorManage(scene); batchStatic(); _worldBuilt=true; }
(window.requestIdleCallback||function(f){setTimeout(f,200);})(ensureWorld);

/* NB: never set scene.environment here: in r128 it zeroes direct lighting on every standard
   material. Reflections are assigned per material instead. The probe is a cube capture of the
   real circuit from the grid, so paint and visors mirror the actual sky, stands and road. */
var _gameEnv=null,_gameEnvRT=null,_skyEnvRT=null;
function gameEnvMap(){
  if(!_worldBuilt) return undefined;   // baked once the finished world exists
  if(!_gameEnv) bakeEnv();
  return _gameEnv||undefined;
}
function bakeEnv(){
  try{
    var rt=new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
    var wk=wetU.uWet.value;wetU.uWet.value=0;
    var cc=new THREE.CubeCamera(0.5,4200,rt),w=waypoints[N-6];cc.position.set(w.x,w.y+2.2,w.z);
    var hid=[playerGrp].concat(aiGrps).filter(function(g){return g&&g.visible;});hid.forEach(function(g){g.visible=false;});
    cc.updateMatrixWorld(true);cc.update(renderer,scene);wetU.uWet.value=wk;hid.forEach(function(g){g.visible=true;});
    var pm=new THREE.PMREMGenerator(renderer),old=_gameEnv,oldRT=_gameEnvRT;_gameEnvRT=pm.fromCubemap(rt.texture);_gameEnv=_gameEnvRT.texture;pm.dispose();rt.dispose();
    scene.traverse(function(o){(Array.isArray(o.material)?o.material:[o.material]).forEach(function(m){if(m&&(m.envMap===old&&old||m.userData.env)){if(!m.envMap) m.needsUpdate=true;m.envMap=_gameEnv;}});});
    if(oldRT) oldRT.dispose();
    var ss=new THREE.Scene(),par=skyDome.parent,pg=new THREE.PMREMGenerator(renderer),prev=_skyEnvRT,srt=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}),sc=new THREE.CubeCamera(1,4200,srt);
    ss.add(skyDome);skyDome.position.set(0,0,0);ss.updateMatrixWorld(true);sc.update(renderer,ss);par.add(skyDome);_skyEnvRT=pg.fromCubemap(srt.texture);pg.dispose();srt.dispose();if(prev) prev.dispose();
    [roadMat,pitRoadMat].forEach(function(m){if(m){m.envMap=_skyEnvRT.texture;m.needsUpdate=true;}});
  }catch(e){_gameEnv=null;}
}

var _csTex=null;
function contactShadowTex(){
  if(_csTex) return _csTex;
  var cc=document.createElement('canvas');cc.width=cc.height=128;var g=cc.getContext('2d');
  // blurred footprint: floor plus the four tyres (drawn off-canvas, only the soft shadow lands)
  g.shadowColor='rgba(0,0,0,0.9)';g.shadowOffsetX=300;g.fillStyle='#000';
  function fp(x,y,w,h,b){g.shadowBlur=b;g.fillRect(x-300,y,w,h);}
  fp(30,38,62,52,12);fp(88,50,28,28,10);fp(14,22,20,24,6);fp(14,82,20,24,6);fp(88,20,17,22,6);fp(88,86,17,22,6);
  _csTex=new THREE.CanvasTexture(cc);return _csTex;
}
function carbonTex(){return window.F1FX.carbon();}
function numTex(n,bgHex,fgHex){
  var key=n+bgHex+fgHex;if(_numTexCache[key]) return _numTexCache[key];
  var s=128,cv=document.createElement('canvas');cv.width=cv.height=s;var x=cv.getContext('2d');
  x.clearRect(0,0,s,s);
  x.fillStyle=bgHex;x.beginPath();x.arc(s/2,s/2,s*0.47,0,6.283);x.fill();
  x.lineWidth=s*0.05;x.strokeStyle=fgHex;x.stroke();
  x.fillStyle=fgHex;x.font='bold '+Math.round(s*0.6)+'px Arial,sans-serif';
  x.textAlign='center';x.textBaseline='middle';x.fillText(''+n,s/2,s*0.56);
  var t=new THREE.CanvasTexture(cv);_numTexCache[key]=t;return t;
}
function nameTex(text,colHex){
  var cw=512,ch=128,cv=document.createElement('canvas');cv.width=cw;cv.height=ch;var x=cv.getContext('2d');
  x.fillStyle='rgba(8,10,14,0.92)';x.fillRect(0,0,cw,ch);
  var r=(colHex>>16)&255,g=(colHex>>8)&255,b=colHex&255;
  x.fillStyle='rgb('+r+','+g+','+b+')';x.fillRect(0,ch-14,cw,14);
  x.fillStyle='#ffffff';x.font='bold 64px Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';
  x.fillText(''+text,cw/2,ch*0.46);
  return new THREE.CanvasTexture(cv);
}
function brakeGlowTex(){
  // 128px clean automotive LED ramp: a tight white-hot core falling off through saturated
  // red to nothing — no colored fringe, so the light reads as an LED, not signage glow.
  if(_bgTex) return _bgTex;
  var c=document.createElement('canvas');c.width=c.height=128;var g=c.getContext('2d');
  var rg=g.createRadialGradient(64,64,0,64,64,64);
  rg.addColorStop(0,'rgba(255,235,232,1)');rg.addColorStop(0.10,'rgba(255,70,60,0.92)');
  rg.addColorStop(0.34,'rgba(225,22,30,0.38)');rg.addColorStop(0.68,'rgba(170,12,22,0.10)');
  rg.addColorStop(1,'rgba(160,10,20,0)');
  g.fillStyle=rg;g.fillRect(0,0,128,128);_bgTex=new THREE.CanvasTexture(c);return _bgTex;
}
function buildCar(bodyColor,accentColor,carNum,envMap,detailed,tyreCol,accent2,team){
  // Thin wrapper over the shared F1FX.buildChassis: all the realistic bodywork lives there
  // (and is shared with the studio hero render). Here we only layer the game-only FX —
  // additive brake-glow sprites and a contact shadow tied to RIDE_H. The chassis already
  // ran the cast/receive-shadow traverse and exposes the userData contract the loop reads
  // (fw, rw, helmet, haloPost, tailMat, tailMat2, drsMat, bodyMat, decals, setTyre).
  var spec={bodyColor:bodyColor,accentColor:accentColor,accent2:accent2,carNum:carNum,envMap:envMap,env:1,detailed:!!detailed,tyreCol:tyreCol,team:team},g=window.F1FX.buildChassis(spec);
  // Brake glow sits on the actual lights (centre rain light + both endplate blades), not the
  // wheels: each light layers a tight hot core sprite under a modest soft halo. Entries are
  // {m,k,rain}: k scales the braking target per layer, rain marks the centre light so it can
  // blink FIA-style in the wet. Halo kept tight so the light stays a point, not a blob.
  var bgTex=brakeGlowTex();g.userData.brakeGlow=[];
  [[-2.09,-0.25,0,0.9,true],[-2.29,0.12,-0.482,0.7,false],[-2.29,0.12,0.482,0.7,false]].forEach(function(pt){
    [[0.50,1.0],[1.15,0.14]].forEach(function(ly){
      var bm=new THREE.SpriteMaterial({map:bgTex,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
      var bs=new THREE.Sprite(bm);bs.scale.set(ly[0]*pt[3],ly[0]*pt[3],1);bs.position.set(pt[0],pt[1],pt[2]);g.add(bs);
      g.userData.brakeGlow.push({m:bm,k:ly[1],rain:pt[4]});
    });
  });
  var cs=new THREE.Mesh(new THREE.PlaneGeometry(5.6,2.7),new THREE.MeshBasicMaterial({map:contactShadowTex(),transparent:true,depthWrite:false,opacity:1,fog:true}));
  cs.rotation.x=-Math.PI/2;cs.position.set(0.1,-RIDE_H+0.082,0);cs.renderOrder=2;g.add(cs);
  if(!detailed){g.userData.near=g.children.filter(function(o){return o!==cs;});g.userData.far=window.F1FX.farCar(spec);g.userData.far.visible=false;g.add(g.userData.far);}
  return g;
}

// Both Red Bulls, the garage show car and the driver's overalls wear the livery picked before the race.
var rbLivery='RBR',rbShow=null;
function rbCar(num,detailed,tyreCol){
  var lv=window.F1FX.LIVERIES[rbLivery];
  return buildCar(lv.body,lv.red,num,gameEnvMap(),detailed,tyreCol,lv.yel,rbLivery);
}
function setLivery(id){
  if(id===rbLivery) return;
  rbLivery=id;
  function swap(old,car){car.position.copy(old.position);car.rotation.copy(old.rotation);scene.remove(old);scene.add(car);return car;}
  playerGrp=swap(playerGrp,rbCar(1,true,COMPOUNDS[P.compound].col));
  AI_TEAMS.forEach(function(t,i){if(t==='RBR') aiGrps[i]=swap(aiGrps[i],rbCar(AI_NUMS[i],false,COMPOUNDS[AI[i].compound].col));});
  if(rbShow){var i=nearOnly.indexOf(rbShow);rbShow=swap(rbShow,rbCar(1,false,null));rbShow.userData.showCar=1;
    rbShow.traverse(function(o){o.castShadow=false;});if(i>=0) nearOnly[i]=rbShow;}
  dressDriver();
}
function dressDriver(){
  if(!cockpitWheel) return;
  var lv=window.F1FX.LIVERIES[rbLivery],k=cockpitWheel.userData.kit;
  k.suit.color.set(lv.suit).convertSRGBToLinear();k.glove.color.set(lv.glove).convertSRGBToLinear();k.cuff.color.set(lv.red).convertSRGBToLinear();
}

// Swap to the one-mesh car beyond 75 m (with hysteresis so it never flickers at the edge).
function carLod(g){
  var u=g.userData;if(!u.far) return;
  var d=g.position.distanceTo(gameCam.position)*gameCam.fov/62,m=u._hv&&u.dmg&&u.dmg.uHitN.value?2.2:1,far=u.far.visible?d>38*m:d>43*m;
  if(far!==u.far.visible){u.far.visible=far;u.near.forEach(function(o){o.visible=!far;});}
}
// Hull heave, pitch and roll on the springs, plus brake discs that heat up and cool down.
function carBody(g,c,dt,brk,ax,ay){
  var u=g.userData,h=u.hull;if(!h) return;
  var k=Math.min(1,dt*9),v=c.speed/MAX_SPD,rough=(c._kerb?0.010:0.0016)*Math.min(1,c.speed/30);
  u.pit=(u.pit||0)+(Math.max(-0.016,Math.min(0.024,-ax*0.00042))-(u.pit||0))*k;u.rol=(u.rol||0)+(Math.max(-0.022,Math.min(0.022,ay*0.00045))-(u.rol||0))*k;
  h.rotation.z=-u.pit+(Math.random()-0.5)*rough*0.5;h.rotation.x=u.rol+(Math.random()-0.5)*rough;h.position.y=-0.018*v*v+(Math.random()-0.5)*rough;
  u.heat=Math.max(0,Math.min(1,(u.heat||0)+(brk&&c.speed>12?dt*1.5*c.speed/MAX_SPD:-dt*0.55)));
  if(u.hotMats){u.hotMats[0].emissiveIntensity=u.heat*u.heat*2.6;u.hotMats[1].emissiveIntensity=u.heat*u.heat*2.2;}
}
// Roll the wheels with road speed (1/tyre radius = 1/0.34) and steer the fronts. Steering
// angle is recovered from the car's own heading rate (ackermann-ish: wheelbase * yaw rate /
// speed) so it works for player, AI and safety car alike; below walking pace the player's
// raw steer input turns the wheels so they react on the grid.
function wheelSync(grp,c,dt){
  var ud=grp&&grp.userData;if(!ud||!ud.wheels||dt<=0)return;
  var d=(c.speed||0)*dt*2.94;
  for(var i=0;i<ud.wheels.length;i++)ud.wheels[i].rotation.y-=d;
  if(ud.setWear&&Math.random()<0.02) ud.setWear(Math.max(0,Math.min(1,c===P?1-P.tireWear:(c._deg||0)*9)));
  if(ud.steerW&&ud.steerW.length){
    var h=c.heading||0,dh=(ud._phead===undefined)?0:h-ud._phead;ud._phead=h;
    if(dh>Math.PI)dh-=Math.PI*2;else if(dh<-Math.PI)dh+=Math.PI*2;
    var tg=(c.steerSm!=null)?c.steerSm*0.40*(1-0.6*Math.min(c.speed/MAX_SPD,1)):(c.speed>6)?(3.24*dh/(dt*Math.max(c.speed,8))):0;
    tg=Math.max(-0.42,Math.min(0.42,tg));
    ud._svis=(ud._svis||0)+(tg-(ud._svis||0))*Math.min(dt*8,1);
    for(var j=0;j<ud.steerW.length;j++)ud.steerW[j].rotation.y=ud._svis;
  }
}

function buildCockpitWheel(){
  if(cockpitWheel) return;
  var PI=Math.PI,env=gameEnvMap(),F=window.F1FX;
  function lin(h){return new THREE.Color(h).convertSRGBToLinear();}
  function M(geo,mat,x,y,z,rx,ry,rz){var m=new THREE.Mesh(geo,mat);m.position.set(x||0,y||0,z||0);m.rotation.set(rx||0,ry||0,rz||0);return m;}
  // 2022+ F1 wheel (~270 x 170 mm): one carbon body with moulded side grips, top LCD under a
  // 15-LED shift strip, anodised rotaries + buttons, carbon shift/clutch paddles behind, and the
  // driver's gloved hands on the grips. Everything that turns lives in `spin`; the forearms are
  // re-aimed every frame from the wrists to fixed elbows so they follow the wheel like real arms.
  function suedeTex(){var c=document.createElement('canvas');c.width=c.height=128;var g=c.getContext('2d');
    g.fillStyle='#0c0c0e';g.fillRect(0,0,128,128);
    for(var i=0;i<4200;i++){var v=18+((Math.random()*30)|0);g.fillStyle='rgba('+v+','+v+','+(v+3)+','+(0.45+Math.random()*0.5).toFixed(2)+')';g.fillRect((Math.random()*128)|0,(Math.random()*128)|0,1,1);}
    var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1,3);return t;}
  var sTex=suedeTex();
  var carbon=new THREE.MeshPhysicalMaterial({color:lin(0x55575e),map:carbonTex(),metalness:0.2,roughness:0.38,clearcoat:0.9,clearcoatRoughness:0.12});
  var grip=new THREE.MeshStandardMaterial({color:0xffffff,map:sTex,bumpMap:sTex,bumpScale:0.003,roughness:1.0,metalness:0.0});
  var titan=new THREE.MeshStandardMaterial({color:lin(0x9aa0a8),metalness:0.9,roughness:0.3});
  var dark=new THREE.MeshStandardMaterial({color:lin(0x0b0c0f),metalness:0.3,roughness:0.6});
  var glove=new THREE.MeshStandardMaterial({color:lin(0x1C2649),roughness:0.85,metalness:0.0});
  var gloveR=new THREE.MeshStandardMaterial({color:lin(0xD40F2B),roughness:0.8,metalness:0.0});
  var palm=new THREE.MeshStandardMaterial({color:lin(0x2a2c30),roughness:0.95,metalness:0.0});
  var suit=new THREE.MeshStandardMaterial({color:lin(0x19213F),roughness:0.9,metalness:0.0});
  var glass=new THREE.MeshStandardMaterial({color:0x05070a,metalness:0.1,roughness:0.06,transparent:true,opacity:0.18,depthWrite:false});
  if(env){[carbon,titan,dark,glass].forEach(function(m){m.envMap=env;m.envMapIntensity=0.7;});}
  function anod(c){return new THREE.MeshStandardMaterial({color:lin(c),metalness:0.6,roughness:0.3,emissive:lin(c),emissiveIntensity:0.25});}
  var wheel=new THREE.Group(),spin=new THREE.Group();

  // carbon body: flat top, shoulders rolling down into the grips, stepped bottom
  var sh=new THREE.Shape();
  sh.moveTo(-0.080,0.068);sh.lineTo(0.080,0.068);sh.quadraticCurveTo(0.112,0.068,0.122,0.048);
  sh.lineTo(0.128,-0.050);sh.quadraticCurveTo(0.128,-0.074,0.104,-0.074);sh.lineTo(0.052,-0.064);
  sh.quadraticCurveTo(0.040,-0.084,0.020,-0.086);sh.lineTo(-0.020,-0.086);sh.quadraticCurveTo(-0.040,-0.084,-0.052,-0.064);
  sh.lineTo(-0.104,-0.074);sh.quadraticCurveTo(-0.128,-0.074,-0.128,-0.050);sh.lineTo(-0.122,0.048);
  sh.quadraticCurveTo(-0.112,0.068,-0.080,0.068);
  var bodyGeo=new THREE.ExtrudeGeometry(sh,{depth:0.016,bevelEnabled:true,bevelThickness:0.005,bevelSize:0.004,bevelSegments:3,curveSegments:10});
  bodyGeo.translate(0,0,-0.008);
  spin.add(M(bodyGeo,carbon));

  // moulded grips: thick tapered suede handles proud behind the body, toed out at the top
  var gp=[];for(var i=0;i<=12;i++){var t=i/12,r=0.018+0.008*Math.sin(t*PI)-0.002*t;gp.push(new THREE.Vector2(Math.max(0.004,r*Math.min(1,Math.sin(t*PI)*3)),-0.064+t*0.128));}
  [-1,1].forEach(function(s){
    var gm=M(new THREE.LatheGeometry(gp,18),grip,s*0.122,-0.008,-0.010,0,0,-s*0.10);gm.scale.set(1.0,1,1.35);spin.add(gm);
  });

  // LCD under glass, raised clear of the body so it never z-fights
  spin.add(M(F.roundedBox(0.104,0.066,0.006,0.006),dark,0,0.020,0.012));
  var dcv=document.createElement('canvas');dcv.width=256;dcv.height=150;var dctx=dcv.getContext('2d');
  var dtex=new THREE.CanvasTexture(dcv);dtex.encoding=THREE.sRGBEncoding;
  var dmat=new THREE.MeshBasicMaterial({map:dtex,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  spin.add(M(new THREE.PlaneGeometry(0.096,0.0565),dmat,0,0.020,0.0156));
  spin.add(M(new THREE.PlaneGeometry(0.100,0.060),glass,0,0.020,0.0162));
  cwDisp={cv:dcv,ctx:dctx,tex:dtex};

  // shift lights: 15 LEDs green -> red -> blue across the top edge
  spin.add(M(F.roundedBox(0.150,0.010,0.005,0.003),dark,0,0.060,0.011));
  cwLeds=[];
  for(var li=0;li<15;li++){var f=li/14,lc=f<0.34?0x19ff52:f<0.67?0xff2a1a:0x3a66ff;
    var lm=new THREE.MeshStandardMaterial({color:0x07070a,emissive:lc,emissiveIntensity:0.10});
    spin.add(M(new THREE.BoxGeometry(0.0072,0.006,0.003),lm,(li-7)*0.0096,0.060,0.0143));cwLeds.push(lm);}

  // controls: buttons flank the screen, four rotaries along the bottom
  function btn(x,y,c,r){r=r||0.0062;spin.add(M(new THREE.CylinderGeometry(r*1.25,r*1.25,0.004,16),titan,x,y,0.0115,PI/2,0,0));
    spin.add(M(new THREE.CylinderGeometry(r,r,0.006,16),anod(c),x,y,0.0135,PI/2,0,0));}
  function rotary(x,y,c){spin.add(M(new THREE.CylinderGeometry(0.0115,0.0125,0.010,20),dark,x,y,0.014,PI/2,0,0));
    spin.add(M(new THREE.CylinderGeometry(0.0098,0.0098,0.012,20),titan,x,y,0.016,PI/2,0,0));
    spin.add(M(new THREE.BoxGeometry(0.0024,0.008,0.002),anod(c),x,y+0.0048,0.0225));}
  var lc2=[0xff3b30,0x0a84ff,0xffcc00],rc2=[0x34c759,0xf2f2f2,0xff9500];
  for(var b=0;b<3;b++){btn(-0.072,0.042-b*0.022,lc2[b]);btn(0.072,0.042-b*0.022,rc2[b]);}
  rotary(-0.084,-0.036,0xffcc00);rotary(-0.040,-0.040,0x0a84ff);rotary(0.040,-0.040,0xff3b30);rotary(0.084,-0.036,0x34c759);
  btn(0,-0.032,0xff2d55,0.0075);btn(-0.016,-0.062,0xf2f2f2,0.005);btn(0.016,-0.062,0x34c759,0.005);

  [-1,1].forEach(function(s){
    spin.add(M(F.roundedBox(0.058,0.072,0.006,0.008),carbon,s*0.098,0.010,-0.022,0,s*0.12,s*0.10));
    spin.add(M(F.roundedBox(0.044,0.030,0.005,0.008),dark,s*0.058,-0.050,-0.024,0,s*0.10,0));
  });
  spin.add(M(new THREE.CylinderGeometry(0.020,0.024,0.030,20),titan,0,-0.004,-0.026,PI/2,0,0));

  // gloved hands: back of hand outboard of each grip, four fingers wrapping round behind,
  // thumb resting on the face at the shoulder; red cuff at the wrist
  var wrists=[];
  [-1,1].forEach(function(s){
    var h=new THREE.Group();h.position.set(s*0.122,-0.004,-0.010);h.rotation.z=-s*0.10;
    var back=M(new THREE.SphereGeometry(1,18,14),glove,s*0.020,0.002,-0.004);back.scale.set(0.022,0.050,0.032);h.add(back);
    for(var k=0;k<4;k++){var fg=M(new THREE.TorusGeometry(0.023,0.0085,8,14,PI*1.05),palm,0,0.030-k*0.019,-0.004,-PI/2,0,0);h.add(fg);}
    var th=M(new THREE.CylinderGeometry(0.0085,0.0095,0.040,10),glove,-s*0.010,0.034,0.020,0.25,0,s*0.95);h.add(th);
    h.add(M(new THREE.SphereGeometry(0.0090,10,8),palm,-s*0.026,0.044,0.022));
    var cuff=M(new THREE.CylinderGeometry(0.026,0.026,0.022,16),gloveR,s*0.030,-0.050,-0.012,0,0,s*0.5);h.add(cuff);
    spin.add(h);wrists.push({s:s,p:new THREE.Vector3(s*0.150,-0.060,-0.020)});
  });

  wheel.add(spin);
  // forearms (race-suit sleeves) — static parents, aimed each frame in updateCockpitWheel
  var arms=[];
  wrists.forEach(function(w){var a=new THREE.Mesh(new THREE.CylinderGeometry(0.034,0.042,1,14),suit);a.frustumCulled=false;wheel.add(a);
    arms.push({m:a,w:w.p,elbow:new THREE.Vector3(w.s*0.30,-0.30,0.24)});});
  wheel.add(M(new THREE.CylinderGeometry(0.016,0.020,0.20,14),dark,0,-0.010,-0.130,PI/2,0,0));
  wheel.userData.arms=arms;wheel.userData.kit={suit:suit,glove:glove,cuff:gloveR};
  cockpitWheel=wheel;cwSpin=spin;
  wheel.position.set(0,-0.215,-0.50);wheel.rotation.x=-0.36;
  wheel.visible=false;
  wheel.traverse(function(o){if(o.isMesh){o.frustumCulled=false;o.castShadow=false;o.receiveShadow=false;}});
  gameCam.add(wheel);
}

var gameState='IDLE',paused=false,raceTime=0,animRunning=false;
var playerGrp=null,aiGrps=[],aiLabels=[];
var safetyCarGrp=null,recoverQueue=[];
var SC={state:'IDLE',target:-1,x:0,z:0,y:0,heading:0,speed:0,tIdx:0,edge:0,timer:0,rtimer:0};
var PIT_ENTRY_WP=wpNear(PIT_X0+20,31);
var RECOVER_MAX=16.0;
var camSmooth=new THREE.Vector3(),camVel=new THREE.Vector3();
var cockpitMode=false;

var P={x:0,z:0,y:0,heading:0,speed:0,yawRate:0,tIdx:0,lap:1,
  sector:0,sectorStart:0,lapStart:0,s1:0,s2:0,s3:0,
  bestS1:Infinity,bestS2:Infinity,bestS3:Infinity,bestLap:Infinity,
  rpmVal:0,gear:1,drs:false,_drsKey:false,
  tireWear:1.0,tireTempF:0.3,tireTempR:0.3,compound:1,_pitCompound:null,_lapGuard:false,
  team:'RBR',pitState:'NONE',pitS:0,pitTimer:0,pitLift:0,pitsDone:0,_pitArmed:false,_pitKey:false,_pitExitGrace:0,
  vx:0,vy:0,steerSm:0,thrSm:0,brkSm:0,_ax:0,_ay:0,slip:0,_pitRoad:false,
  damage:0,dm:null,hits:[],dnf:false};

var GRID_FRONT=-4,GRID_DY=7,PLAYER_GRID=9;
function gridSlot(p){
  var row=Math.floor(p/2),col=p%2;
  return {ti:((GRID_FRONT-row*GRID_DY-col*3)%N+N)%N,lat:(col===0?-1:1)*TW*0.22};
}
var AI=(function(){
  var a=[];
  // Lane fractions widened with the narrower TW so adjacent-lane separation (TW*0.20=3.36)
  // stays above the wheel-to-wheel minSep (2.9) used by the AI space-yield filter.
  var LANES=[-TW*0.40,-TW*0.20,0,TW*0.20,TW*0.40];
  for(var i=0;i<19;i++){
    var bl=LANES[i%5];
    var apxD=0.42+((i*3)%7)*0.090+Math.random()*0.03;
    var initSide=(i%2===0)?1:-1;
    a.push({team:AI_TEAMS[i],tIdx:0,_initTIdx:0,latOff:bl,_gridLat:bl,
            paceFac:1.0,skill:0.7,_aggr:1.0,_randFac:(Math.random()-0.5)*0.01,apexD:apxD,
            _mood:1.0,_moodPhase:0,_deg:0,_mistakeTimer:0,_mistakeKind:0,
            _ovSide:initSide,_initOvSide:initSide,_ovTgt:bl,_ovTimer:0.0,finishTime:Infinity,
            x:0,z:0,y:0,heading:0,speed:0,yawRate:0,lap:1,_inStart:false,_stuckTimer:0,
            _latTarget:bl,_baseLat:bl,_initLat:bl,
            pitState:'NONE',pitS:0,pitTimer:0,pitLift:0,pitsDone:0,pitLap:0,compound:1,_nextCompound:null,
            damage:0,dm:null,hits:[],dnf:false});
  }
  return a;
})();

var keys={};
document.addEventListener('keydown',function(e){
  keys[e.code]=true;
  if(e.code==='Escape'&&gameState!=='IDLE'){
    if(gameState==='FINISHED'){closeGame();return;}
    if(P.dnf&&!P._dnfDone){dnfToClassification();return;}
    paused=!paused;
    if(pauseOvl) pauseOvl.className=paused?'active':'';if(paused) _stopAudio();
  }
  if(e.code==='KeyQ'&&paused) closeGame();
  if(e.code==='KeyC') cockpitMode=!cockpitMode;
  if(e.code==='KeyM'&&gameState!=='IDLE'&&!e.repeat) toggleSound();
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].indexOf(e.code)>=0&&gameState!=='IDLE') e.preventDefault();
});
document.addEventListener('keyup',function(e){keys[e.code]=false;});

function spawnPos(ti,lat){
  var idx=((ti%N)+N)%N;
  var wp=waypoints[idx],p=wpPerp(idx),d=wpDir(idx);
  return {x:wp.x+p.x*lat,z:wp.z+p.z*lat,y:wp.y,heading:Math.atan2(d.x,d.z)};
}

function makeLabel(driverName,abbr,bodyHex){
  var cv=document.createElement('canvas');cv.width=256;cv.height=64;var x=cv.getContext('2d'),t=driverName.slice(0,3);
  x.font='800 38px Arial,sans-serif';x.textBaseline='middle';
  x.fillStyle='rgba(10,12,18,0.62)';x.fillRect(66,8,124,48);x.fillStyle='#'+('000000'+bodyHex.toString(16)).slice(-6);x.fillRect(66,8,9,48);
  x.fillStyle='#fff';x.textAlign='center';x.fillText(t,133,34);
  var tex=new THREE.CanvasTexture(cv);tex.encoding=THREE.sRGBEncoding;
  var spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,fog:false}));spr.renderOrder=6;
  return spr;
}
function placeLabel(l,c){
  l.position.set(c.x,c.y+RIDE_H+1.35,c.z);
  var d=l.position.distanceTo(gameCam.position),s=Math.max(1.5,d*0.052),o=Math.min(1,Math.max(0,(d-9)/8))*Math.min(1,Math.max(0,(120-d)/40));
  l.scale.set(s,s*0.25,1);l.material.opacity=o*0.9;l.visible=o>0.02&&!c.dnf;
}

function initRace(){
  if(playerGrp){scene.remove(playerGrp);playerGrp=null;}
  aiGrps.forEach(function(gr){scene.remove(gr);});aiGrps=[];
  aiLabels.forEach(function(sl){scene.remove(sl);});aiLabels=[];
  if(safetyCarGrp){scene.remove(safetyCarGrp);safetyCarGrp=null;}
  recoverQueue=[];SC.state='IDLE';SC.target=-1;SC.timer=0;SC.rtimer=0;DEBRIS.clear();

  PLAYER_GRID=8+Math.floor(Math.random()*5);
  weather=WEATHERS[Math.floor(Math.random()*WEATHERS.length)];
  applyWeatherVisuals(weather);WEATHER.set(weather);
  flagState='none';flagTimer=0;
  AI.forEach(function(ai){
    var noise=((Math.random()+Math.random())-1.0)*0.05;
    ai.paceFac=Math.max(0.94,Math.min(1.11,(TEAM_TIER[ai.team]||0.99)+noise));
    ai.skill=Math.max(0.34,Math.min(0.99,(ai.paceFac-0.92)*4.4+(Math.random()-0.5)*0.26));
    ai._aggr=0.85+Math.random()*0.55;
    ai._mood=1.0;ai._trf=99;ai._moodPhase=Math.random()*Math.PI*2;ai._deg=0;
    ai._mistakeTimer=0;ai._mistakeKind=0;
    ai.pitState='NONE';ai.pitS=0;ai.pitTimer=0;ai.pitLift=0;ai.pitsDone=0;ai._merge=false;
    ai.pitLap=weather.id==='WET'&&Math.random()<0.65?0:2+Math.floor(Math.random()*3);
    var rc=Math.random();
    ai.compound=rc<0.55?weather.best:(rc<0.8?Math.max(0,weather.best-1):(rc<0.95?Math.min(2,weather.best+1):(Math.random()*3|0)));
    ai._nextCompound=null;
  });
  var qOrder=AI.slice().sort(function(a,b){return b.paceFac-a.paceFac;}),gp=0;
  qOrder.forEach(function(ai){
    if(gp===PLAYER_GRID) gp++;
    var qslot=gridSlot(gp);
    ai._initTIdx=qslot.ti;ai._gridLat=qslot.lat;
    gp++;
  });

  playerGrp=rbCar(1,true,null);scene.add(playerGrp);
  buildCockpitWheel();
  var pslot=gridSlot(PLAYER_GRID),sp=spawnPos(pslot.ti,pslot.lat);
  P.x=sp.x;P.z=sp.z;P.y=sp.y;P.heading=sp.heading;
  P.speed=0;P.yawRate=0;P.tIdx=pslot.ti;P.lap=0;P.vx=P.vy=P._ax=P._ay=0;P._sp=0;P.slip=0;P.steerSm=P.thrSm=P.brkSm=0;P._pitRoad=false;P._s=pslot.ti;P._lat=pslot.lat;physAcc=0;P.rpmVal=0;P.gear=1;
  P.drs=false;P._drsKey=false;P.drsArmed=false;P.tireWear=1;P.tireTempF=0.3;P.tireTempR=0.3;
  P.compound=weather.best;P._pitCompound=null;P._boxWarned=false;
  playerGrp.userData.setTyre(COMPOUNDS[P.compound].col);
  P.sector=0;P.sectorStart=0;P.lapStart=0;P.s1=0;P.s2=0;P.s3=0;
  P.lastLap=0;[hudS1,hudS2,hudS3].forEach(function(e,i){if(e){e.className='hud-s'+(i+1);e.textContent='S'+(i+1);}});
  P.bestS1=Infinity;P.bestS2=Infinity;P.bestS3=Infinity;P.bestLap=Infinity;P._lapGuard=false;P.finishTime=Infinity;P._cd=P._cs=null;P._cdT=0;
  P.pitState='NONE';P.pitS=0;P.pitTimer=0;P.pitLift=0;P.pitsDone=0;P._pitArmed=false;P._merge=false;P._pitExitGrace=0;
  resetDamage(P);P._crash=false;P.dnf=false;P._retired=false;P.dnfReason=null;P._dnfRest=0;P._dnfDone=false;
  for(var _tk in teamCrew){teamCrew[_tk]._busy=false;}
  AI.forEach(function(ai,i){
    var tc=COMPOUNDS[ai.compound].col,ag=AI_TEAMS[i]==='RBR'?rbCar(AI_NUMS[i],false,tc):buildCar(AI_COLORS[i],AI_ACCENTS[i],AI_NUMS[i],gameEnvMap(),false,tc,null,AI_TEAMS[i]);scene.add(ag);aiGrps.push(ag);
    var lbl=makeLabel(AI_NAMES[i+1],AI_TEAMS[i],AI_COLORS[i],AI_ACCENTS[i]);scene.add(lbl);aiLabels.push(lbl);
    ai._name=AI_NAMES[i+1];
    ai.tIdx=ai._initTIdx;ai._latTarget=ai._gridLat;ai._baseLat=ai._initLat;
    ai._ovTimer=0;ai._stuckTimer=0;ai._ovSide=ai._initOvSide;ai._ovTgt=ai._initLat;
    var as=spawnPos(ai.tIdx,ai._gridLat);
    ai.x=as.x;ai.z=as.z;ai.y=as.y;ai.heading=as.heading;
    ai._stuck=ai._free=ai._acc=0;ai._atk=null;ai._atkCd=0;ai._rev=0;ai._revCar=null;ai._was=null;ai._defA=-1;ai.speed=0;ai.yawRate=0;ai.lap=0;ai._s=ai.tIdx;ai._latV=0;ai._line=(Math.random()-0.5)*0.9;ai._inStart=false;ai.finishTime=Infinity;
    resetDamage(ai);ai._crash=false;ai.dnf=false;ai.dnfReason=null;
    ai._idx=i;ai._awaitRecovery=false;ai._towed=false;ai._recovered=false;
    ag.position.set(ai.x,ai.y+RIDE_H,ai.z);ag.rotation.y=ai.heading-Math.PI/2;
    lbl.position.set(ai.x,ai.y+RIDE_H+3.2,ai.z);
  });
  safetyCarGrp=buildCar(0xEAEAEA,0x18c83c,0,gameEnvMap());
  (function(sc){
    var amber=new THREE.MeshStandardMaterial({color:0xffaa00,emissive:0xffaa00,emissiveIntensity:2.0,roughness:0.5});
    var blue=new THREE.MeshStandardMaterial({color:0x1466ff,emissive:0x1466ff,emissiveIntensity:0.2,roughness:0.5});
    var b1=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.22,0.5),amber);b1.position.set(0,1.35,0.42);
    var b2=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.22,0.5),blue);b2.position.set(0,1.35,-0.42);
    sc.add(b1);sc.add(b2);sc.userData.beacon=[amber,blue];
  })(safetyCarGrp);
  safetyCarGrp.visible=false;scene.add(safetyCarGrp);

  playerGrp.position.set(P.x,P.y+RIDE_H,P.z);playerGrp.rotation.y=P.heading-Math.PI/2;
  var d0=wpDir(P.tIdx);
  gameCam.position.set(P.x-d0.x*28,P.y+13,P.z-d0.z*28);
  camSmooth.copy(gameCam.position);camSmooth._px=undefined;camVel.set(0,0,0);
  gameCam.lookAt(new THREE.Vector3(P.x+d0.x*8,P.y+0.5,P.z+d0.z*8));
  gameCam.fov=80;gameCam.updateProjectionMatrix();
}

var lightEls=[
  document.getElementById('lb0'),document.getElementById('lb1'),
  document.getElementById('lb2'),document.getElementById('lb3'),
  document.getElementById('lb4')
];

function startCountdown(){
  gameState='COUNTDOWN';raceTime=0;
  if(lightsBarEl) lightsBarEl.className='active';
  if(gridMsgEl) gridMsgEl.className='active';
  lightEls.forEach(function(l){if(l) l.className='light-bulb';});
  for(var li=0;li<5;li++){
    (function(idx){
      setTimeout(function(){if(lightEls[idx]) lightEls[idx].className='light-bulb lit';if(startLamps[idx]) startLamps[idx].emissiveIntensity=1.6;},idx*750);
    })(li);
  }
  setTimeout(function(){
    startLamps.forEach(function(m){m.emissiveIntensity=0;});
    lightEls.forEach(function(l){if(l) l.className='light-bulb';});
    if(lightsBarEl) lightsBarEl.className='';
    if(gridMsgEl) gridMsgEl.className='';
    gameState='RACING';raceTime=0;P.lapStart=0;P.sectorStart=0;_lastPos=-1;
    setFlag('green',8);
    radio('Lights out and away we go — P'+(getPos()+1)+'. Send it!');
    if(goFlashEl){goFlashEl.style.display='block';setTimeout(function(){goFlashEl.style.display='none';},180);}
  },5*750+400);
}

var SMOKE=(function(){
  var POOL=150,parts=[],tex=null,idx=0;
  function mkTex(){
    var c=document.createElement('canvas');c.width=c.height=64;var g=c.getContext('2d');
    var rg=g.createRadialGradient(32,32,1,32,32,32);
    rg.addColorStop(0,'rgba(224,226,230,0.55)');rg.addColorStop(0.45,'rgba(204,208,214,0.24)');
    rg.addColorStop(1,'rgba(198,204,212,0)');
    g.fillStyle=rg;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);
  }
  function init(){
    if(tex) return;tex=mkTex();
    for(var i=0;i<POOL;i++){
      var m=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:0});
      var sp=new THREE.Sprite(m);sp.visible=false;scene.add(sp);
      parts.push({sp:sp,life:0,max:1,vx:0,vy:0,vz:0,s0:1,s1:3});
    }
  }
  function puff(x,y,z,vx,vy,vz,s0,s1,life){
    if(!tex) init();
    var p=parts[idx];idx=(idx+1)%POOL;
    p.life=life;p.max=life;p.vx=vx;p.vy=vy;p.vz=vz;p.s0=s0;p.s1=s1;
    p.sp.position.set(x,y,z);p.sp.scale.set(s0,s0,s0);p.sp.material.opacity=0;p.sp.visible=true;
  }
  function emit(car,axle,n,intensity){
    if(!tex) init();
    var fx=Math.sin(car.heading),fz=Math.cos(car.heading),sx=fz,sz=-fx;
    var fwd=axle>0?2.0:-1.9;
    for(var w=-1;w<=1;w+=2){
      var wx=car.x+fx*fwd+sx*w*1.0,wz=car.z+fz*fwd+sz*w*1.0,wy=(car.y||0)+0.25;
      for(var k=0;k<n;k++){
        var sp=(Math.random()-0.5);
        puff(wx,wy,wz,
          -fx*car.speed*0.035+sx*sp*1.1+(Math.random()-0.5)*0.4,
          0.6+Math.random()*1.1,
          -fz*car.speed*0.035+sz*sp*1.1+(Math.random()-0.5)*0.4,
          0.9,2.6+intensity*2.2,0.45+Math.random()*0.3);
      }
    }
  }
  function update(dt){
    if(!tex) return;
    for(var i=0;i<parts.length;i++){
      var p=parts[i];if(p.life<=0) continue;
      p.life-=dt;
      if(p.life<=0){p.sp.visible=false;p.sp.material.opacity=0;continue;}
      var t=1-p.life/p.max;
      p.sp.position.x+=p.vx*dt;p.sp.position.y+=p.vy*dt;p.sp.position.z+=p.vz*dt;
      p.vy*=(1-dt*0.6);p.vx*=(1-dt*1.5);p.vz*=(1-dt*1.5);
      var sc=p.s0+(p.s1-p.s0)*t;p.sp.scale.set(sc,sc,sc);
      p.sp.material.opacity=Math.max(0,1-t)*0.5*Math.max(0,Math.min(1,(p.sp.position.distanceTo(gameCam.position)-sc*0.6-2)/5));
    }
  }
  return {emit:emit,update:update,init:init,puff:puff};
})();

// Broken carbon: a small fixed pool of wing halves, wheels and shards that tumble, settle and fade out.
var DEBRIS=(function(){
  var pool=[],k=0,mat=null,shard=null,wing=null,MAX=36;
  function init(){
    if(mat) return;
    mat=new THREE.MeshStandardMaterial({map:F1FX.carbon(),color:0x8a8d94,roughness:0.5,metalness:0.1,side:THREE.DoubleSide});mat.userData.cm=1;
    shard=new THREE.BufferGeometry();shard.setAttribute('position',new THREE.Float32BufferAttribute([0.10,0,0.01,-0.07,0.006,0.035,-0.05,0,-0.030,0.10,0,0.01,-0.05,0,-0.030,0.05,0.012,-0.045],3));
    shard.setAttribute('uv',new THREE.Float32BufferAttribute([1,0,0,1,0,0,1,0,0,0,0.5,1],2));shard.computeVertexNormals();
    wing=[0,1,2].map(function(i){var g=new THREE.BoxGeometry(0.24-i*0.05,0.012,0.62-i*0.04);g.rotateZ(0.12+i*0.24);g.translate(-0.22*i,0.05*i,0);return g;});
    var ep=new THREE.BoxGeometry(0.62,0.20,0.014);ep.translate(-0.2,0.07,0.31);wing.push(ep);
  }
  function put(o,c,lx,ly,lz,out,up,life,r){
    var s=Math.sin(c.heading),q=Math.cos(c.heading),R=function(a){return (Math.random()-0.5)*a;};
    var p=pool[k];if(p) scene.remove(p.o);
    o.position.set(c.x+s*lx-q*lz,(c.y||0)+ly,c.z+q*lx+s*lz);o.rotation.set(R(3),R(6),R(3));scene.add(o);
    var v=c.speed*(0.45+Math.random()*0.35),sd=(lz>0?1:-1)*out*(0.5+Math.random());
    pool[k]={o:o,vx:s*v-q*sd+R(3),vz:q*v+s*sd+R(3),vy:up*(0.6+Math.random()*0.8),wx:R(14),wz:R(14),life:life,y:c.y||0,r:r};k=(k+1)%MAX;
  }
  function shards(c,n,lx,lz){init();for(var i=0;i<n;i++){var m=new THREE.Mesh(shard,mat);m.scale.set(0.5+Math.random()*1.4,1,0.6+Math.random());put(m,c,lx,0.3,lz,3,3.5,9,0.03);}}
  function part(c,kind,lx,lz){init();
    var g=new THREE.Group(),col=c===P||AI_TEAMS[c._idx]==='RBR'?F1FX.LIVERIES[rbLivery].body:AI_COLORS[c._idx],m=new THREE.MeshStandardMaterial({color:new THREE.Color(col).convertSRGBToLinear(),roughness:0.4});m.userData.cm=1;
    wing.forEach(function(w,i){var e=new THREE.Mesh(w,i===1||i===2?m:mat);e.castShadow=true;g.add(e);});if(kind==='rear') g.scale.set(0.8,1.4,0.8);put(g,c,lx,0.35,lz,2.5,3,14,0.10);}
  function wheel(c,i){init();var g=carGrp(c);if(!g||!g.userData.wheels) return;var w=g.userData.wheels[i].clone();
    var h=new THREE.Group();w.position.set(0,0,0);w.rotation.set(0,0,0);h.add(w);put(h,c,i<2?1.72:-1.52,0.5,i%2?0.9:-0.9,5,4.5,16,0.33);}
  function update(dt){
    for(var i=0;i<pool.length;i++){var p=pool[i];if(!p) continue;p.life-=dt;var o=p.o;
      if(p.life<=0){scene.remove(o);pool[i]=null;continue;}
      p.vy-=9.8*dt;o.position.x+=p.vx*dt;o.position.z+=p.vz*dt;o.position.y+=p.vy*dt;o.rotation.x+=p.wx*dt;o.rotation.z+=p.wz*dt;
      var fl=p.y+0.03+p.r;if(o.position.y<fl){o.position.y=fl;p.vy=p.vy<-1?-p.vy*0.32:0;var f=Math.max(0,1-dt*2.2);p.vx*=f;p.vz*=f;
        if(p.vy===0){p.wx=p.wz=0;var tz=p.r>0.3?Math.PI*0.5:0;o.rotation.x+=(0-o.rotation.x)*Math.min(1,dt*8);o.rotation.z+=(0-o.rotation.z)*Math.min(1,dt*8);}else{p.wx*=0.6;p.wz*=0.6;}}
      if(p.life<1) o.scale.multiplyScalar(Math.max(0.01,1-dt*2.5));}
  }
  function clear(){pool.forEach(function(p){if(p) scene.remove(p.o);});pool=[];k=0;}
  return {shards:shards,part:part,wheel:wheel,update:update,clear:clear};
})();

var SPARKS=(function(){
  var POOL=140,parts=[],tex=null,idx=0;
  function mkTex(){
    var c=document.createElement('canvas');c.width=c.height=16;var g=c.getContext('2d');
    var rg=g.createRadialGradient(8,8,0,8,8,8);
    rg.addColorStop(0,'rgba(255,250,235,1)');rg.addColorStop(0.4,'rgba(255,185,70,0.9)');
    rg.addColorStop(1,'rgba(255,120,0,0)');
    g.fillStyle=rg;g.fillRect(0,0,16,16);return new THREE.CanvasTexture(c);
  }
  function init(){
    if(tex) return;tex=mkTex();
    for(var i=0;i<POOL;i++){
      var m=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:0,blending:THREE.AdditiveBlending,fog:false});
      var sp=new THREE.Sprite(m);sp.visible=false;sp.scale.set(0.35,0.35,1);scene.add(sp);
      parts.push({sp:sp,life:0,max:1,vx:0,vy:0,vz:0});
    }
  }
  function emit(car,intensity,lx,lz){
    if(!tex) init();
    if(lx===undefined){lx=-1.7;lz=0;}
    var fx=Math.sin(car.heading),fz=Math.cos(car.heading),px=car.x+fx*lx-fz*lz,pz=car.z+fz*lx+fx*lz;
    var n=2+((Math.random()*intensity*4)|0);
    for(var k=0;k<n;k++){
      var p=parts[idx];idx=(idx+1)%POOL;
      p.life=p.max=0.16+Math.random()*0.20;
      p.vx=-fx*(6+Math.random()*11)+(Math.random()-0.5)*6;
      p.vy=1.2+Math.random()*3.2;
      p.vz=-fz*(6+Math.random()*11)+(Math.random()-0.5)*6;
      p.sp.position.set(px+(Math.random()-0.5)*0.9,(car.y||0)+0.15,pz+(Math.random()-0.5)*0.9);
      var s=0.22+Math.random()*0.30*intensity;p.sp.scale.set(s,s,s);
      p.sp.material.opacity=1;p.sp.visible=true;
    }
  }
  function update(dt){
    if(!tex) return;
    for(var i=0;i<parts.length;i++){
      var p=parts[i];if(p.life<=0) continue;
      p.life-=dt;
      if(p.life<=0){p.sp.visible=false;p.sp.material.opacity=0;continue;}
      p.vy-=dt*16;
      p.sp.position.x+=p.vx*dt;p.sp.position.y+=p.vy*dt;p.sp.position.z+=p.vz*dt;
      if(p.sp.position.y<0.05){p.sp.position.y=0.05;p.vy*=-0.3;p.vx*=0.6;p.vz*=0.6;}
      p.sp.material.opacity=Math.max(0,p.life/p.max);
    }
  }
  return {emit:emit,update:update,init:init};
})();

var FLASH=(function(){
  var POOL=18,fl=[],tex=null,idx=0,timer=0;
  function mkTex(){
    var c=document.createElement('canvas');c.width=c.height=32;var g=c.getContext('2d');
    var rg=g.createRadialGradient(16,16,0,16,16,16);
    rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(0.4,'rgba(255,255,235,0.6)');rg.addColorStop(1,'rgba(255,255,235,0)');
    g.fillStyle=rg;g.fillRect(0,0,32,32);return new THREE.CanvasTexture(c);
  }
  function init(){
    if(tex) return;tex=mkTex();
    for(var i=0;i<POOL;i++){
      var m=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:0,blending:THREE.AdditiveBlending,fog:false});
      var sp=new THREE.Sprite(m);sp.scale.set(2.4,2.4,1);sp.visible=false;scene.add(sp);fl.push({sp:sp,life:0});
    }
  }
  function update(dt){
    if(!standAnchors.length) return;
    if(!tex) init();
    if(gameState==='RACING'||gameState==='COUNTDOWN'){
      timer-=dt;
      if(timer<=0){timer=0.04+Math.random()*0.11;
        var a=standAnchors[(Math.random()*standAnchors.length)|0],f=fl[idx];idx=(idx+1)%POOL;
        f.life=0.11;
        f.sp.position.set(a.x+(Math.random()-0.5)*a.w*1.6,a.y+Math.random()*5,a.z+(Math.random()-0.5)*a.w*1.6);
        f.sp.visible=true;f.sp.material.opacity=1;
      }
    }
    for(var i=0;i<fl.length;i++){var f=fl[i];if(f.life<=0) continue;f.life-=dt;
      if(f.life<=0){f.sp.visible=false;f.sp.material.opacity=0;}else f.sp.material.opacity=f.life/0.11;}
  }
  return {update:update};
})();

var FIREWORKS=(function(){
  var POOL=260,parts=[],tex=null,idx=0,bursts=0,btimer=0;
  function mkTex(){
    var c=document.createElement('canvas');c.width=c.height=32;var g=c.getContext('2d');
    var rg=g.createRadialGradient(16,16,0,16,16,16);
    rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(0.35,'rgba(255,255,255,0.7)');rg.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=rg;g.fillRect(0,0,32,32);return new THREE.CanvasTexture(c);
  }
  function init(){
    if(tex) return;tex=mkTex();
    for(var i=0;i<POOL;i++){
      var m=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,opacity:0,blending:THREE.AdditiveBlending,fog:false});
      var sp=new THREE.Sprite(m);sp.scale.set(2.2,2.2,1);sp.visible=false;scene.add(sp);
      parts.push({sp:sp,life:0,max:1,vx:0,vy:0,vz:0});
    }
  }
  var PALETTE=[0xff3b30,0xffd400,0x1e90ff,0x18c83c,0xff7ae0,0xffffff,0xff9500];
  function burst(x,y,z,col){
    if(!tex) init();
    var c=new THREE.Color(col!==undefined?col:PALETTE[(Math.random()*PALETTE.length)|0]);
    var n=22+((Math.random()*12)|0);
    for(var i=0;i<n;i++){
      var p=parts[idx];idx=(idx+1)%POOL;
      var th=Math.random()*Math.PI*2,ph=Math.acos(2*Math.random()-1),spd=8+Math.random()*10;
      p.vx=Math.sin(ph)*Math.cos(th)*spd;p.vy=Math.cos(ph)*spd;p.vz=Math.sin(ph)*Math.sin(th)*spd;
      p.max=0.9+Math.random()*0.7;p.life=p.max;
      p.sp.position.set(x,y,z);p.sp.material.color=c;p.sp.visible=true;p.sp.material.opacity=1;
    }
  }
  function start(){bursts=standAnchors.length?14:6;btimer=0;}
  function update(dt){
    if(!tex) init();
    if(bursts>0){btimer-=dt;if(btimer<=0){btimer=0.18+Math.random()*0.34;bursts--;
      var a=standAnchors.length?standAnchors[(Math.random()*standAnchors.length)|0]:{x:0,y:40,z:0,w:30};
      burst(a.x+(Math.random()-0.5)*a.w*1.5,a.y+34+Math.random()*26,a.z+(Math.random()-0.5)*a.w*1.5);
    }}
    for(var i=0;i<parts.length;i++){var p=parts[i];if(p.life<=0) continue;
      p.life-=dt;if(p.life<=0){p.sp.visible=false;p.sp.material.opacity=0;continue;}
      p.vy-=9.0*dt;p.vx*=(1-dt*0.7);p.vz*=(1-dt*0.7);
      p.sp.position.x+=p.vx*dt;p.sp.position.y+=p.vy*dt;p.sp.position.z+=p.vz*dt;
      p.sp.material.opacity=Math.max(0,p.life/p.max);
    }
  }
  return {update:update,burst:burst,start:start};
})();
var crowdBoost=0;
function crowdSurge(){crowdBoost=1.0;}
function fireworks(){FIREWORKS.start();crowdSurge();}

var WEATHER=(function(){
  var rain=[],debris=[],rtex=null,dtex=null,mode='DRY',built=false;
  var RN=240,DN=14,BOX=70,TOP=42;
  function rainTex(){
    var c=document.createElement('canvas');c.width=8;c.height=64;var g=c.getContext('2d');
    var lg=g.createLinearGradient(0,0,0,64);
    lg.addColorStop(0,'rgba(190,210,255,0)');lg.addColorStop(0.5,'rgba(205,222,255,0.9)');lg.addColorStop(1,'rgba(190,210,255,0)');
    g.fillStyle=lg;g.fillRect(0,0,8,64);return new THREE.CanvasTexture(c);
  }
  function debrisTex(){
    var c=document.createElement('canvas');c.width=c.height=16;var g=c.getContext('2d');
    g.fillStyle='rgba(150,140,110,0.7)';g.beginPath();g.arc(8,8,5,0,6.283);g.fill();return new THREE.CanvasTexture(c);
  }
  function build(){
    if(built) return;built=true;rtex=rainTex();dtex=debrisTex();
    for(var i=0;i<RN;i++){
      var m=new THREE.SpriteMaterial({map:rtex,transparent:true,depthWrite:false,opacity:0,fog:false});
      var sp=new THREE.Sprite(m);sp.scale.set(0.07,1.5,1);sp.visible=false;scene.add(sp);rain.push({sp:sp,vy:0});
    }
    for(var j=0;j<DN;j++){
      var dm=new THREE.SpriteMaterial({map:dtex,transparent:true,depthWrite:false,opacity:0,fog:false});
      var ds=new THREE.Sprite(dm);ds.scale.set(0.5,0.5,1);ds.visible=false;scene.add(ds);debris.push({sp:ds,ang:Math.random()*6.28});
    }
  }
  function seed(p,cam){
    p.sp.position.set(cam.x+(Math.random()-0.5)*BOX*2,cam.y+TOP*Math.random(),cam.z+(Math.random()-0.5)*BOX*2);
    p.vy=46+Math.random()*26;p.sp.material.opacity=0.5+Math.random()*0.4;p.sp.visible=true;
  }
  function set(w){
    build();mode=w.id;
    for(var i=0;i<rain.length;i++){rain[i].sp.visible=false;rain[i].sp.material.opacity=0;}
    for(var j=0;j<debris.length;j++){debris[j].sp.visible=false;debris[j].sp.material.opacity=0;}
  }
  function update(dt,cam){
    if(!built) return;
    if(mode==='WET'){
      for(var i=0;i<rain.length;i++){var p=rain[i];
        if(!p.sp.visible){seed(p,cam);continue;}
        p.sp.position.y-=p.vy*dt;p.sp.position.x+=dt*4;
        if(p.sp.position.y<cam.y-18||Math.abs(p.sp.position.x-cam.x)>BOX||Math.abs(p.sp.position.z-cam.z)>BOX) seed(p,cam);
      }
    } else if(mode==='WINDY'){
      for(var j=0;j<debris.length;j++){var d=debris[j];d.ang+=dt*1.5;
        if(d.sp.material.opacity<=0){d.sp.position.set(cam.x+(Math.random()-0.5)*60,cam.y+2+Math.random()*10,cam.z+(Math.random()-0.5)*60);d.sp.material.opacity=0.6;d.sp.visible=true;}
        d.sp.position.x+=dt*(14+Math.sin(d.ang)*4);d.sp.position.y+=Math.sin(d.ang*2)*dt*3;d.sp.material.opacity-=dt*0.12;
        if(Math.abs(d.sp.position.x-cam.x)>50) d.sp.material.opacity=0;
      }
    }
  }
  return {set:set,update:update};
})();
// Four nights. Colours are linear radiance.
var LOOKS={
  DRY:  {zen:[0.0060,0.0105,0.0290],hor:[0.036,0.036,0.062],glow:[0.100,0.064,0.052],sun:[1.0,0.95,0.87],si:1.95,hemi:0.62,cloud:0.28,disc:1,fog:[0.050,0.043,0.062],den:0.00085,ex:0.98},
  HOT:  {zen:[0.0080,0.0100,0.0240],hor:[0.050,0.038,0.052],glow:[0.150,0.080,0.046],sun:[1.0,0.92,0.80],si:2.00,hemi:0.62,cloud:0.06,disc:1,fog:[0.070,0.050,0.052],den:0.00110,ex:0.98},
  WINDY:{zen:[0.0050,0.0095,0.0270],hor:[0.032,0.036,0.066],glow:[0.074,0.056,0.062],sun:[0.98,0.97,0.94],si:1.92,hemi:0.64,cloud:0.62,disc:1,fog:[0.044,0.042,0.064],den:0.00095,ex:0.98},
  WET:  {zen:[0.0150,0.0170,0.0260],hor:[0.058,0.055,0.074],glow:[0.110,0.074,0.066],sun:[0.94,0.97,1.00],si:1.60,hemi:0.85,cloud:1.00,disc:0,fog:[0.066,0.064,0.082],den:0.00180,ex:1.00}
};
function applyWeatherVisuals(w){
  var k=LOOKS[w.id]||LOOKS.DRY;
  skyU.zen.value.fromArray(k.zen);skyU.hor.value.fromArray(k.hor);skyU.glow.value.fromArray(k.glow);skyU.sunc.value.fromArray(k.sun);
  skyU.cloud.value=k.cloud;skyU.disc.value=k.disc;
  sun.color.setRGB(k.sun[0],k.sun[1],k.sun[2]);sun.intensity=k.si;hemi.intensity=k.hemi;
  scene.fog.color.setRGB(k.fog[0],k.fog[1],k.fog[2]);scene.fog.density=k.den;renderer.toneMappingExposure=k.ex;
  speedProfile(w.gripMul);bakeSky();setRoadWet(w.id==='WET'?1:0);
  if(_worldBuilt){followSun();bakeEnv();}
}

var DRS_ZONES=[{s:wpNear(-280,31),e:wpNear(262,32)},{s:wpNear(10,608),e:wpNear(-290,557)}];
function drsZoneIndex(ti){
  for(var i=0;i<DRS_ZONES.length;i++){
    var z=DRS_ZONES[i];
    if(z.s<=z.e){if(ti>=z.s&&ti<=z.e) return i;}
    else{if(ti>=z.s||ti<=z.e) return i;}
  }
  return -1;
}
function gapAheadSec(car){
  var best=1e9;
  for(var i=0;i<AI.length;i++){
    var o=AI[i];if(o===car) continue;
    var g=((o.tIdx-car.tIdx)+N)%N;if(g>0&&g<best) best=g;
  }
  if(car!==P){var gp=((P.tIdx-car.tIdx)+N)%N;if(gp>0&&gp<best) best=gp;}
  return best*WPD/Math.max(car.speed,1);
}

// Keyboard and gamepad feed the same smoothed pedals and steering rack. Keys ramp (so a tap is a
// nudge, a hold is full lock); sticks and triggers pass through directly.
function readInput(dt){
  var up=keys['ArrowUp']||keys['KeyW'],dn=keys['ArrowDown']||keys['KeyS'];
  var si=((keys['ArrowLeft']||keys['KeyA'])?1:0)-((keys['ArrowRight']||keys['KeyD'])?1:0);
  var gp=null,ps=navigator.getGamepads?navigator.getGamepads():[];
  for(var i=0;i<ps.length;i++)if(ps[i]&&ps[i].connected&&ps[i].buttons.length>7){gp=ps[i];break;}
  P.padDrs=false;
  if(gp){
    var ax=gp.axes[0]||0,gt=gp.buttons[7].value,gb=gp.buttons[6].value;
    ax=Math.abs(ax)<0.08?0:(ax-Math.sign(ax)*0.08)/0.92;
    if(ax||gt||gb) P._pad=true;else if(up||dn||si) P._pad=false;
    if(P._pad){
      P.steerIn=-ax*Math.abs(ax)*0.5-ax*0.5;P.steerSm+=(P.steerIn-P.steerSm)*Math.min(1,dt*14);
      P.thr=P.thrSm=gt;P.brk=P.brkSm=gb;P.padDrs=gp.buttons[0].pressed;
      if(gp.buttons[3].pressed&&!P._padCam) cockpitMode=!cockpitMode;P._padCam=gp.buttons[3].pressed;
      keys['KeyP']=gp.buttons[1].pressed;return;
    }
  }
  P.thr=up?1:0;P.brk=dn?1:0;P.steerIn=si;
  P.thrSm+=Math.max(-7*dt,Math.min(4*dt,P.thr-P.thrSm));P.brkSm+=Math.max(-10*dt,Math.min(7.5*dt,P.brk-P.brkSm));
  // The key turns the wheel, nothing else: a tap is a nudge, a hold winds on to all the grip there is.
  // It bites quickly to a part turn, then winds on the rest while held; both ease off with speed.
  var vq=Math.min(1,P.speed/MAX_SPD),as=Math.abs(P.steerSm),C=CAR;
  var sr=dt*(!si||si*P.steerSm<0?C.unwind:as<C.bite[0]+(C.bite[1]-C.bite[0])*vq?C.snap:C.wind[0]+(C.wind[1]-C.wind[0])*vq);
  P.steerSm+=Math.max(-sr,Math.min(sr,si-P.steerSm));
}

// Two-axle car: slip angles -> magic-formula side force on each axle, a friction circle shared
// with braking and drive, aero load growing with speed squared, and longitudinal load transfer.
// Assists: ABS and traction control keep each axle inside its circle, the rack never asks for more
// slip than the front can use, and a yaw moment gently pulls the car back to the steered path.
function carStep(dt,env){
  var C=CAR,L=C.a+C.b,vx=P.vx,vy=P.vy,r=P.yawRate,v2=vx*vx,v=Math.abs(vx);
  var df=C.down*env.aero*v2,mu=C.mu*env.grip,st=C.stab,tr=C.m*P._ax*C.hcg*0.5/L;
  var Fzf=Math.max(300,C.m*9.81*C.b/L+df*C.aeroF-tr),Fzr=Math.max(300,C.m*9.81*C.a/L+df*(1-C.aeroF)+tr);
  var ayMax=mu*(9.81+df/C.m);
  var lim=Math.min(C.steerMax,L*ayMax/Math.max(v2,40)+0.030);
  var dl=P.steerSm*lim,vs=Math.max(v,3);
  var af=dl-Math.atan2(vy+C.a*r,vs),ar=-Math.atan2(vy-C.b*r,vs);
  var Df=mu*Fzf*env.front,Dr=mu*Fzr*C.rearGrip*(env.rear||1);
  var Fyf=Df*Math.sin(C.C*Math.atan(C.B*af)),Fyr=Dr*Math.sin(C.C*Math.atan(C.B*ar));
  var rf=Math.sqrt(Math.max(Df*Df*0.10,Df*Df-Fyf*Fyf)),rr=Math.sqrt(Math.max(Dr*Dr*C.drift,Dr*Dr-Fyr*Fyr));
  var drv=P.thrSm*Math.min(C.pow*env.pow/Math.max(v,6),C.drive);P._tc=drv>rr;drv=Math.min(drv,rr*0.97);
  var br=P.brkSm*C.brake,bf=Math.min(br*0.56,rf*0.97*C.brkGrip),bb=Math.min(br*0.44,rr*0.97*C.brkGrip);P._abs=br*0.56>rf*C.brkGrip;
  var stop=v>0.3?1:v/0.3,Fx=drv-(bf+bb)*stop-C.drag*env.drag*v2-(v>0.2?90+(P.thrSm<0.05?C.m*1.6:0)+env.roll:0);
  var ax=(Fx-Fyf*Math.sin(dl))/C.m;
  var rRef=vx*dl/(L+0.0008*v2),beta=Math.atan2(vy,vs);
  var Mz=C.a*Fyf*Math.cos(dl)-C.b*Fyr-C.izz*(r-rRef)*3.2*st+C.izz*(Math.abs(beta)>0.05?(beta-Math.sign(beta)*0.05)*40*st:0);
  vx=Math.max(0,vx+(ax+r*vy)*dt);vy+=((Fyf*Math.cos(dl)+Fyr)/C.m-r*P.vx)*dt;r+=Mz/C.izz*dt;
  var w=Math.min(1,Math.max(0,(v-2)/5));          // below walking pace slip angles are undefined: roll kinematically
  r=r*w+(vx*Math.tan(P.steerSm*C.steerMax)/L)*(1-w);vy=vy*w+C.b*r*(1-w);
  P.vx=vx;P.vy=vy;P.yawRate=r;P._ax+=(ax-P._ax)*Math.min(1,dt*18);P._ay=vx*r;
  P.slip=Math.max(Math.abs(af),Math.abs(ar));
  P.heading+=r*dt;
  var s=Math.sin(P.heading),c=Math.cos(P.heading);
  P.x+=(s*vx+c*vy)*dt;P.z+=(c*vx-s*vy)*dt;
}
// Slide along a barrier: kill the velocity into it, scrub by how hard the hit was, and turn the
// nose to follow the wall. nx,nz is the inward normal, pen how far past the wall we are.
function hitWall(nx,nz,pen){
  P.x+=nx*pen;P.z+=nz*pen;
  var s=Math.sin(P.heading),c=Math.cos(P.heading),wx=s*P.vx+c*P.vy,wz=c*P.vx-s*P.vy,vn=wx*nx+wz*nz;
  if(vn>=0) return;
  var hit=-vn;wx-=nx*vn*1.18;wz-=nz*vn*1.18;
  var keep=Math.max(0.15,1-Math.max(0,hit-1.5)*0.036);wx*=keep;wz*=keep;
  var df=-(nx*s+nz*c),dr=nx*c-nz*s;   // the wall, seen from the car: forward and to the right
  var tx=-nz,tz=nx;if(tx*s+tz*c<0){tx=-tx;tz=-tz;}
  var dh=Math.atan2(tx+nx*0.05,tz+nz*0.05)-P.heading;dh=Math.atan2(Math.sin(dh),Math.cos(dh));
  P.heading+=dh*Math.min(0.5,0.10+hit*0.03);
  s=Math.sin(P.heading);c=Math.cos(P.heading);
  P.vx=Math.max(0,wx*s+wz*c);P.vy=(wx*c-wz*s)*0.4;P.yawRate*=0.3;P.speed=P._sp=Math.hypot(P.vx,P.vy);
  if(hit>1){P._shake=Math.max(P._shake||0,Math.min(1.3,0.12+hit*0.065));_fireThud(hit);
    impact(P,hit,df>0.04?2.7:df<-0.04?-2.0:0.2,df>0.85?dr*1.6:dr>0?0.92:-0.92);}
}
var physAcc=0;
// A retired car rolls to the edge of the road on its own side; after a crash it slides on, turning, and stops there.
function rollOut(c,dt){
  if(c._ro!==true){c._ro=true;var q0=trackProj(c.x,c.z,c.tIdx);c._roS=q0.s;c._roL=q0.lat;c._roE=(q0.lat>0?1:-1)*(c._crash?Math.max(Math.abs(q0.lat)-1,TW*0.40):TW*0.5+0.4);
    c._roH=c.heading-q0.t.h;c._roW=c._crash?(Math.random()<0.5?-1:1)*Math.min(3.2,c.speed*0.09):0;c._roV=c.speed;}
  c.speed=Math.max(0,c.speed-dt*(c._crash?17:7));
  c._roS+=c.speed*dt/WPD;c._roL+=(c._roE-c._roL)*Math.min(1,dt*0.9*Math.min(1,c.speed/6));
  c._roH=c._crash?c._roH+c._roW*dt*c.speed/Math.max(1,c._roV):c._roH*(1-Math.min(1,dt*3));
  var t=trackAt(c._roS);c.x=t.x+t.px*c._roL;c.z=t.z+t.pz*c._roL;c.y=t.y;c.heading=t.h+c._roH;c.tIdx=((Math.round(c._roS)%N)+N)%N;c._s=c._roS;c._lat=c._latTarget=c._roL;
}
// Eight gears, shifting near the top of each with a little hysteresis.
function shiftGears(){
  var GT=[0,17,26,36,46,57,68,79,92],g0=Math.max(1,P.gear);
  if(P.speed>GT[g0]*0.985&&g0<8) g0++;else if(g0>1&&P.speed<GT[g0-1]*0.90) g0--;
  P.gear=g0;P.rpmVal=Math.max(0.04,Math.min(1,(P.speed/GT[g0]-0.42)/0.56));
}
function updatePlayer(dt){
  if(P.dnf){
    P.thr=0;P.brk=0;P.drs=false;P.steerIn=0;P.steerSm=0;
    rollOut(P,dt);shiftGears();if(Math.random()<0.5) damageSmoke(P);
    if(P.speed<0.3){P._dnfRest=(P._dnfRest||0)+dt;if(P._dnfRest>2.5&&!P._dnfDone) dnfToClassification();}
    return;
  }
  readInput(dt);
  var thr=P.thr,brk=P.brk;
  var inZone=drsZoneIndex(P.tIdx)>=0;
  P.drsArmed=inZone&&gapAheadSec(P)<1.0;
  if((keys['ShiftLeft']||keys['ShiftRight']||P.padDrs)&&P.drsArmed) P.drs=true;
  if(brk>0||!inZone||!P.drsArmed) P.drs=false;
  if(gameState==='COUNTDOWN'){
    P.rpmVal=thr?Math.min(P.rpmVal+dt*3,1):Math.max(P.rpmVal-dt*4,0);
    return;
  }
  if(gameState==='FINISHED'){coolDown(dt);shiftGears();return;}
  if(gameState!=='RACING') return;
  if(keys['KeyP']&&!P._pitKey&&P.pitState==='NONE'){P._pitArmed=!P._pitArmed;if(P._pitArmed&&P._pitCompound==null)P._pitCompound=P.compound;radio(P._pitArmed?'Copy, box this lap — pick a compound (1/2/3), pit after the line.':'Stay out, box cancelled.',false);}
  P._pitKey=keys['KeyP'];
  if(P._pitArmed||P.pitState==='LANE'){if(keys['Digit1'])P._pitCompound=0;else if(keys['Digit2'])P._pitCompound=1;else if(keys['Digit3'])P._pitCompound=2;}
  if(P._pitArmed&&P.pitState==='NONE'&&((P.tIdx-PIT_ENTRY_TI+N)%N)<9){
    enterPitRoad(P);P._pitArmed=false;radio('Boxing — I\'ve got the wheel, crew is ready.',false);
  }
  // Steered in by hand: past the pit nose the entry road is a normal piece of road. The limiter only
  // takes over at the line, so clipping the final apex can never call a stop.
  if(P._pitRoad&&P.pitState==='NONE'){
    var _pq=pitProj(P.x,P.z);
    if(_pq.s>=PIT_S_IN-0.004){
      enterPitRoad(P);P._pitRoad=false;P._pitArmed=false;if(P._pitCompound==null)P._pitCompound=P.compound;
      radio('Limiter on — box, box. Crew is ready.',false);
    }
  }
  if(P.pitState!=='NONE'){pitMove(P,dt,true);shiftGears();playerCrossings();return;}
  var towBoost=1.0;
  var _tpp=wpPerp(P.tIdx),_tpw=waypoints[P.tIdx];
  var _myLatT=(P.x-_tpw.x)*_tpp.x+(P.z-_tpw.z)*_tpp.z;
  for(var _ti=0;_ti<AI.length;_ti++){
    var _oc=AI[_ti],_gg=((_oc.tIdx-P.tIdx)+N)%N;
    if(offRoad(_oc)||_oc.dnf) continue;
    if(_gg<1||_gg>25) continue;
    var _ocl=_oc._latTarget!==undefined?_oc._latTarget:0;
    if(Math.abs(_myLatT-_ocl)<TW*0.26){towBoost=Math.max(towBoost,1.0+0.04*(1-_gg/25));}
  }
  P._tow=towBoost;
  var tw=P.tireWear,wearG=(0.90+0.10*tw)*(tw<0.25?0.90+0.4*tw:1);
  var gF=COMPOUNDS[P.compound].grip*weather.gripMul*(0.80+0.20*tempGrip(P)/1.0)*wearG;
  if(P._sp===undefined||Math.abs(P.speed-P._sp)>0.01){var _k=P._sp>0.5?P.speed/P._sp:1;P.vx=P._sp>0.5?(P.vx||0)*_k:P.speed;P.vy=(P.vy||0)*_k;}
  var pj=trackProj(P.x,P.z,P.tIdx),al=Math.abs(pj.lat),kerb=al>TW*0.5-0.7&&al<TW*0.5+CURB,off=al>=TW*0.5+CURB&&!P._pitRoad;
  // Broken parts cost what that part does. A bent wheel only takes grip away: nothing here steers the car.
  var dm=P.dm,wF=P.steerSm>0?dm.w[0]:dm.w[1],env={grip:CAR.playerGrip*gF*(kerb?0.96:off?0.80:1),
    front:(1-0.15*(dm.fl+dm.fr))*(1-0.28*wF*Math.min(1,Math.abs(P.steerSm)*2)),rear:(1-0.10*dm.rw)*(1-0.08*(dm.w[2]+dm.w[3])),
    aero:1-0.10*(dm.fl+dm.fr)-0.22*dm.rw-0.14*(dm.sl+dm.sr),pow:1,
    drag:(P.drs?0.80:1)*(1-(towBoost-1)*5.5)*(1+P.damage*0.35),roll:(off?900:0)+1100*(dm.w[0]+dm.w[1]+dm.w[2]+dm.w[3])};
  physAcc=Math.min(physAcc+dt,0.06);
  while(physAcc>=1/120){carStep(1/120,env);physAcc-=1/120;}
  P.speed=P._sp=Math.hypot(P.vx,P.vy);
  P.gripLoss=P.slip>0.13&&P.speed>12;
  if(weather.id==='WINDY'&&P.speed>20) P.yawRate+=Math.sin(raceTime*1.7)*Math.sin(raceTime*0.61)*0.05*dt;
  P.tIdx=closestWP(P.x,P.z,P.tIdx);
  pj=trackProj(P.x,P.z,P.tIdx);P._latV=Math.max(-8,Math.min(8,(pj.lat-P._lat)/Math.max(dt,0.004)));P._s=pj.s;P._lat=pj.lat;P.y=pj.t.y;P._wide=2.6*Math.min(1,Math.abs(Math.sin(P.heading-pj.t.h))*1.6);   // a sideways car needs more road
  // Barriers. The pit nose is the only opening: right of the wall line there, the pit road's own
  // walls take over as the boundary.
  var side=pj.lat>0?1:-1,wl=wallAt(P.tIdx,side)-1.05,over=side*pj.lat-wl;
  var pq=(P._pitRoad||(side<0&&over>-1.5))?pitProj(P.x,P.z):null;
  var onPit=pq&&pq.i<PIT_NOSE_OUT&&pq.s<PIT_S_IN&&pq.i>2&&Math.abs(pq.lat)<PIT_W*0.5+1.2;
  if(onPit&&pq.i>=PIT_NOSE-6&&over>0) P._pitRoad=true;
  if(P._pitRoad&&over<-1.0) P._pitRoad=false;
  if(P._pitRoad&&pq){
    var pl=PIT_W*0.5-1.05,po=Math.abs(pq.lat)-pl;
    if(po>0){var ps=pq.lat>0?-1:1;hitWall(pq.uz*ps,-pq.ux*ps,po);}
  } else if(over>0&&!onPit){hitWall(-side*pj.t.px,-side*pj.t.pz,over);P.tIdx=closestWP(P.x,P.z,P.tIdx);}
  if(kerb&&P.speed>14){P._kerb=Math.min(1,P.speed/50);if(Math.random()<0.10) SPARKS.emit(P,0.35);} else P._kerb=0;
  shiftGears();
  var slp=Math.abs(P._ay);
  P.tireWear=Math.max(0.02,P.tireWear-(slp*0.00009+(P.gripLoss?0.0012:0)+P.brkSm*0.0006)*dt*COMPOUNDS[P.compound].wear*weather.wearMul);
  if(P.tireWear<0.25&&!P._boxWarned&&P.pitState==='NONE'&&P.lap<LAPS){P._boxWarned=true;radio('Tyres are gone — box this lap. Peel off right before the last corner, or press P.');}
  if(rollMechFailure(P,dt,0.00008)) return;
  P.tireTempF=Math.min(1,Math.max(0.05,P.tireTempF+(thr*0.3+slp*0.016)*dt*0.08-dt*0.02+weather.tempBias*dt*0.06));
  P.tireTempR=Math.min(1,Math.max(0.05,P.tireTempR+(thr*0.5+brk*0.3)*dt*0.08-dt*0.02+weather.tempBias*dt*0.06));
  if(P._abs&&P.speed>14&&Math.random()<0.10) SMOKE.emit(P,1,1,0.1);
  if(P.brkSm>0.6&&P.speed>66&&Math.random()<0.4) SPARKS.emit(P,0.7);
  if((P._tc&&P.speed<16&&P.speed>0.3)||P.gripLoss) SMOKE.emit(P,-1,1,P.gripLoss?1.0:0.6);
  playerCrossings();
}

// Sector/lap crossing checks for the player. Called from the normal drive path AND from the
// pit path (pitMove keeps tIdx tracking along the lane, which parallels the S/F straight), so
// a lap driven through the pits is still credited and the standings position holds.
function playerCrossings(){
  if(P.lap===0){if(P.tIdx<N/2){P.lap=1;P.sector=0;P.sectorStart=P.lapStart=raceTime;P._lapGuard=true;}return;}
  var s1i=Math.floor(N/3),s2i=Math.floor(2*N/3);
  if(P.sector===0&&P.tIdx>=s1i&&P.tIdx<s1i+60){
    P.s1=raceTime-P.sectorStart;P.sector=1;P.sectorStart=raceTime;
    setSec(hudS1,'hud-s1',P.s1,P.bestS1);if(P.s1<P.bestS1) P.bestS1=P.s1;
  }
  if(P.sector===1&&P.tIdx>=s2i&&P.tIdx<s2i+60){
    P.s2=raceTime-P.sectorStart;P.sector=2;P.sectorStart=raceTime;
    setSec(hudS2,'hud-s2',P.s2,P.bestS2);if(P.s2<P.bestS2) P.bestS2=P.s2;
  }
  if(P.sector===2&&P.tIdx<40&&!P._lapGuard){
    P._lapGuard=true;
    P.s3=raceTime-P.sectorStart;
    setSec(hudS3,'hud-s3',P.s3,P.bestS3);if(P.s3<P.bestS3) P.bestS3=P.s3;
    var lapT=P.s1+P.s2+P.s3;
    P.lastLap=lapT;
    if(lapT>0&&lapT<P.bestLap){if(P.bestLap<Infinity) radio('Fastest lap! &nbsp;'+fmt(lapT),true);P.bestLap=lapT;}
    P.lap++;P.sector=0;P.sectorStart=raceTime;P.lapStart=raceTime;
    if(P.lap>LAPS){P.lap=LAPS;P.finishTime=raceTime+stopPenalty(P);projectFinish();gameState='FINISHED';setFlag('chequered',999);fireworks();radio('Chequered flag! P'+(getPos()+1)+' — that\'s the race.'+(stopPenalty(P)?' 25 seconds added: no tyre stop.':''),true);showPodium();}
    else if(P.lap===LAPS) radio(stopPenalty(P)?'Last lap — box now or take the 25 second penalty!':'Last lap. Leave it all out there.');
    else if(P.lap===2&&P.pitsDone===0) radio(weather.id==='WET'?'Tyres will fade — press P to box for fresh rubber.':'One stop is mandatory. Press P, or take the pit road before the last corner.');
  }
  if(P.tIdx>=N/2&&P.tIdx<N-80) P._lapGuard=false;
}

function setSec(el,cls,t,best){
  if(!el) return;
  el.className=cls+(t>0&&t<best?' purple':' yellow');
  el.textContent=t>0?t.toFixed(3):cls.slice(4).toUpperCase();
}

// A dry race needs at least one tyre change; skipping it costs 25 s in the classification.
var STOP_PENALTY=25;
function stopPenalty(c){return weather.id!=='WET'&&!(c.pitsDone>0)?STOP_PENALTY:0;}
// When the player takes the flag, cars still on the road are placed on their projected finish.
function projectFinish(){
  AI.forEach(function(a){if(a.dnf||a.finishTime!==Infinity) return;
    var done=Math.max(1,(a.lap-1)*N+a.tIdx),left=(LAPS-a.lap+1)*N-a.tIdx;a.finishTime=raceTime+left*raceTime/done+stopPenalty(a);});
}
// AI S/F crossing — also run while in the pits so a lap driven through the lane is credited.
function aiCrossing(ai){
  if(ai.lap===0){if(ai.tIdx<N/2){ai.lap=1;ai._inStart=true;}return;}
  if(ai.tIdx<40&&!ai._inStart){
    ai._inStart=true;
    ai.lap++;if(ai.lap>LAPS){ai.lap=LAPS;if(ai.finishTime===Infinity)ai.finishTime=raceTime+stopPenalty(ai);}
  }
  if(ai.tIdx>=N/2&&ai.tIdx<N-80) ai._inStart=false;
}

// Slow-down lap: the player's car follows the line at a cruise once the race is over.
function coolDown(dt){
  if(P.dnf||inPit(P)) return;
  P.speed+=(42-P.speed)*Math.min(1,dt*0.6);var q=trackProj(P.x,P.z,P.tIdx);
  P._cd=(P._cd==null?q.lat:P._cd)+(lineLat(P.tIdx)-(P._cd==null?q.lat:P._cd))*Math.min(1,dt*0.8);
  P._cs=(P._cs==null?P.tIdx:P._cs)+P.speed*dt/WPD;var t=trackAt(P._cs);
  P.x+=(t.x+t.px*P._cd-P.x)*Math.min(1,dt*12);P.z+=(t.z+t.pz*P._cd-P.z)*Math.min(1,dt*12);
  var dh=t.h-P.heading;P.heading+=Math.atan2(Math.sin(dh),Math.cos(dh))*Math.min(1,dt*6);P.tIdx=((Math.floor(P._cs)%N)+N)%N;P.vx=P.speed;P.vy=0;P.brk=false;P._ax=P._ay=0;
}
function updateAI(ai,dt){
  if(gameState!=='RACING'&&gameState!=='FINISHED') return;
  if(inPit(ai)){pitMove(ai,dt,false);aiCrossing(ai);return;}
  if(ai.dnf){
    if(ai._recovered) return;
    if(ai._towed) return;
    rollOut(ai,dt);if(Math.random()<0.4) damageSmoke(ai);
    if(ai.speed<0.3&&!ai._awaitRecovery){ai._awaitRecovery=true;recoverQueue.push(ai._idx);}
    return;
  }

  ai._moodPhase+=dt*(0.5+ai._randFac);
  var moodAmp=0.03*(1.4-ai.skill);
  ai._mood=1.0+Math.sin(ai._moodPhase)*moodAmp+Math.sin(ai._moodPhase*2.3)*moodAmp*0.4;

  ai._deg+=dt*0.00022*(0.6+ai._aggr*0.7)*COMPOUNDS[ai.compound].wear*weather.wearMul;
  if(rollMechFailure(ai,dt,0.00026)) return;
  var pj=trackProj(ai.x,ai.z,ai.tIdx),sNow=pj.s,lat0=pj.lat;ai._s=sNow;ai._lat=lat0;ai._latTarget=lat0;
  // Pace is a few percent either side of the shared speed profile; tyres and damage take the rest.
  var pf=(1+(ai.paceFac-1.03)*0.50)*ai._mood*Math.max(0.95,1.0-ai._deg)*(1+(COMPOUNDS[ai.compound].grip-1)*0.22)*(1-Math.min(0.30,ai.damage*0.32));
  var maxSpd=MAX_SPD*(0.985+ai._randFac)*(1-ai.damage*0.16);
  var curvature=0,turnSign=0,kHere=0;
  for(var k=0;k<=34;k+=2){
    var kq=LINE_K[(ai.tIdx+k)%N],ak=Math.abs(kq);
    if(ak>curvature) curvature=ak;
    if(k<=6) kHere=Math.max(kHere,ak);
    if(!turnSign&&ak>0.006) turnSign=kq>0?1:-1;
  }
  curvature=Math.min(1,curvature*45);kHere=Math.min(1,kHere*45);

  if(ai._mistakeTimer<=0&&raceTime>3.0&&Math.random()<0.012*(1.0-ai.skill)*dt*(1.0+curvature*2.0)){
    ai._mistakeKind=Math.random()<0.55?1:2;
    ai._mistakeTimer=ai._mistakeKind===1?0.7+Math.random()*0.6:0.9+Math.random()*0.8;
    var _ddp=ai.x-P.x,_ddpz=ai.z-P.z;
    if(ai._name&&_ddp*_ddp+_ddpz*_ddpz<6400&&Math.random()<0.7) radio(ai._name+(ai._mistakeKind===1?' has locked up!':' has gone wide!'));
  }

  var lv=AI_V[(ai.tIdx+1+Math.round(ai.speed*0.02))%N];
  var targetSpd=lv*pf*(1-0.010*Math.min(6,Math.abs(lat0-lineLat(sNow)))*kHere);
  var launching=raceTime<0.2;

  var bp0=wpPerp(ai.tIdx),bw0=waypoints[ai.tIdx];
  var myLat=lat0;
  var allCars=[P].concat(AI);
  var fwdCar=null,fwdGap=999,traffic=99;
  if(!launching){
    for(var j=0;j<allCars.length;j++){
      var oth=allCars[j];if(oth===ai||offRoad(oth)||oth._recovered) continue;
      var g=((oth._s-sNow)%N+N)%N;
      if(g>45||(oth.dnf&&oth.speed<12)) continue;   // stopped cars are steered round, not queued behind
      var othLat=oth._latTarget!==undefined?oth._latTarget:((oth.x-bw0.x)*bp0.x+(oth.z-bw0.z)*bp0.z);
      if(Math.abs(myLat-othLat)<2.7+(oth===P?P._wide||0:0)&&g<fwdGap){fwdGap=g;fwdCar=oth;}
    }
    if(fwdCar){
      // Follow at a time gap: match the car ahead in proportion, and brake hard only when the closing
      // speed really needs it. Anything stronger multiplies down the queue until the last car stops.
      var clear=Math.max(0.3,fwdGap*WPD-5.7),dv=ai.speed-fwdCar.speed;
      var hunt=ai._atk===fwdCar||ai._rev>0||ai.paceFac>(fwdCar.paceFac||1.03);
      var wish=1.5+ai.speed*(ai._atk?0.07:0.06+(hunt?0.10:0.24)*Math.min(1,raceTime/25));
      traffic=Math.max(-2.5,Math.min(8,0.6*(clear-wish)))-1.3*dv*Math.min(1,1.5*wish/clear);
      if(raceTime<9) traffic+=Math.max(0,(fwdCar===P?P._ax:fwdCar._acc)||0);   // off the grid everyone goes together
      if(dv>0) traffic=Math.min(traffic,3-dv*dv/(2*Math.max(0.4,clear-1.2)));
    }
    if(fwdCar&&fwdGap<40) ai._stuckTimer+=dt;
    else ai._stuckTimer=Math.max(0,ai._stuckTimer-dt*1.4);
  }
  var behindCar=null,behindGap=999,behindLat=0;
  if(!launching){
    for(var jb=0;jb<allCars.length;jb++){
      var ob=allCars[jb];if(ob===ai||offRoad(ob)||ob.dnf) continue;
      var gb=((sNow-ob._s)%N+N)%N;
      if(gb<1||gb>14) continue;
      if(ob.speed<=ai.speed-0.5) continue;
      if(gb<behindGap){behindGap=gb;behindCar=ob;
        behindLat=ob._latTarget!==undefined?ob._latTarget:((ob.x-bw0.x)*bp0.x+(ob.z-bw0.z)*bp0.z);}
    }
  }
  // Wheel-to-wheel awareness: nearest car longitudinally overlapping this one (within ~half a
  // car length fore/aft). Uses the actual projected lateral position, not _latTarget — the
  // player has no _latTarget, and a mid-move AI can be far from its target lane.
  var alongCar=null,alongLat=0,alongDist=999;
  if(!launching){
    for(var ja=0;ja<allCars.length;ja++){
      var oa=allCars[ja];if(oa===ai||offRoad(oa)||oa.dnf) continue;
      var ga=((oa._s-sNow)%N+N)%N;if(ga>2.6&&ga<N-2.6) continue;
      var oaLat=oa._lat;
      var oaD=Math.abs(myLat-oaLat);
      if(oaD<4.2&&oaD<alongDist){alongDist=oaD;alongCar=oa;alongLat=oaLat;}
    }
  }
  if(ai._mistakeTimer>0&&ai._mistakeKind===1){
    targetSpd*=0.86;
    if(ai._braking&&Math.random()<0.4){SMOKE.emit(ai,1,1,0.9);SPARKS.emit(ai,0.9);}
  }

  // Tow and DRS cut drag, so they matter exactly where they should: at the end of the straights.
  var tow=0;
  if(!launching)for(var js=0;js<allCars.length;js++){
    var oS=allCars[js];if(oS===ai||offRoad(oS)||oS.dnf) continue;
    var gS=((oS._s-sNow)%N+N)%N;if(gS>28) continue;
    if(Math.abs(myLat-oS._lat)<2.6) tow=Math.max(tow,1-gS/28);
  }
  var aiDrs=drsZoneIndex(ai.tIdx)>=0&&gapAheadSec(ai)<1.0&&ai.lap>0&&kHere<0.3;ai.drs=aiDrs;
  // Racing for position: spend battery on the straights, and brake a little deeper with a car to beat.
  var apex=NEXT_APEX[ai.tIdx],toApex=((apex-ai.tIdx+N)%N)*WPD,inSide=LINE_K[apex]>0?1:-1;
  var push=ai._atk?1:ai._rev>0?0.9:0;if(push) targetSpd*=1+push*(0.020+0.020*ai.skill);
  var gm=weather.gripMul,sp=Math.max(ai.speed,6),go=Math.max(0,Math.min(1,(9-raceTime)/3));   // off the line rivals launch as hard as the player can
  var acc=Math.min(CAR.pow*(AI_POW+(ai.paceFac-1)*0.25+push*0.07+go*0.14)/sp/CAR.m,CAR.drive/CAR.m,CAR.mu*gm*(0.60*9.81+0.55*CAR.down*sp*sp/CAR.m)*(1-0.55*kHere)*(1+go*(0.10+0.06*ai.skill)))-CAR.drag*(1-tow*0.20)*(aiDrs?0.80:1)*sp*sp/CAR.m;
  var want=Math.min(targetSpd,maxSpd*(aiDrs?1.06:1)*(1+tow*0.03));
  var dem=want<ai.speed?Math.max((want-ai.speed)/dt,-Math.min(CAR.brake/CAR.m,CAR.mu*1.05*CAR.brkGrip*gm*(9.81+CAR.down*sp*sp/CAR.m))):Math.min((want-ai.speed)/dt,acc);
  ai._trf=traffic>50?99:ai._trf>50?Math.min(acc,traffic):ai._trf+(traffic-ai._trf)*Math.min(1,dt*8);
  dem=Math.min(dem,ai._trf);
  ai._braking=dem<-6;
  // Wedged against a wreck: let it slip past instead of parking there for the rest of the race.
  ai._stuck=ai.speed<3&&raceTime>5?(ai._stuck||0)+dt:0;if(ai._stuck>2) ai._free=4;ai._free=Math.max(0,(ai._free||0)-dt);
  ai._acc=dem;ai.speed=Math.max(0,ai.speed+dem*dt);
  if(ai._braking&&ai.speed>40&&Math.random()<0.05) SPARKS.emit(ai,0.6);

  var halfTW=TW*0.44;
  var lineT=lineLat(sNow+4+ai.speed*0.10)+ai._line,mix=Math.max(0,Math.min(1,(raceTime-7)/12));   // two by two into turn 1, single file later
  ai._baseLat=ai._gridLat+(lineT-ai._gridLat)*mix;
  var desiredLat=ai._baseLat;

  if(raceTime<2.5){
    desiredLat=ai._baseLat;ai._ovTimer=0;

  } else {
    // Metres this car is ahead of another (negative = behind), and whether a lane is free around us.
    var ahead=function(o){var q=((sNow-o._s)%N+N)%N;return (q>N/2?q-N:q)*WPD;};
    var laneFree=function(lat,but){
      for(var q=0;q<allCars.length;q++){var o=allCars[q];if(o===ai||o===but||offRoad(o)) continue;
        var g=-ahead(o);if(g<-7||g>7+ai.speed*0.22) continue;
        if(Math.abs(lat-o._lat)<2.7) return false;}
      return Math.abs(lat)<=halfTW;
    };
    // Lost a place: remember to whom, and go after it for a while.
    if(ai._was&&ai._was!==fwdCar&&ahead(ai._was)<-4&&ahead(ai._was)>-40&&!inPit(ai._was)&&!ai._was.dnf&&raceTime>12){ai._rev=15;ai._revCar=ai._was;ai._was=null;ai._atkCd=Math.min(ai._atkCd,1.2);}
    if(behindCar&&behindGap*WPD<16) ai._was=behindCar;
    else if(ai._was&&(ahead(ai._was)>45||ahead(ai._was)<-60||ai._was.dnf||inPit(ai._was))) ai._was=null;
    if(ai._rev>0){ai._rev-=dt;var rg=ahead(ai._revCar);if(rg>6||rg<-70||ai._revCar.dnf||inPit(ai._revCar)) ai._rev=0;}
    ai._atkCd=Math.max(0,ai._atkCd-dt);

    // Attack: down the inside before the braking point if that lane is open, round the outside if not.
    var t=ai._atk;
    if(!t&&fwdCar&&raceTime>9&&ai._atkCd<=0&&ai._mistakeTimer<=0&&toApex>30&&kHere<0.75){
      var gapM=fwdGap*WPD-5.1,near=4+ai.speed*(ai._rev>0||ai._aggr>1.1?0.34:0.24);
      if(gapM<near&&(ai.speed>fwdCar.speed-1.5)&&(ai._rev>0||tow>0.35||ai.paceFac>(fwdCar.paceFac||0)||ai.speed>fwdCar.speed+2)){
        [inSide,-inSide].some(function(sd){
          if(!laneFree(fwdCar._lat+sd*3.1,fwdCar)) return false;
          if(sd!==inSide&&toApex<70) return false;
          t=ai._atk=fwdCar;ai._atkSd=sd;ai._ovTimer=6;return true;});
        if(!t) ai._atkCd=0.4;
      }
    }
    if(t){
      ai._ovTimer-=dt;
      var lead=ahead(t),lane=t._lat+ai._atkSd*3.1;
      // On the inside the kerb is ours; hold it through the corner and leave the other car its width.
      if(ai._atkSd===inSide&&toApex<70) lane=inSide*Math.max(inSide*lane,Math.min(halfTW,inSide*lineLat(sNow)+1.0));
      lane=Math.max(-halfTW,Math.min(halfTW,lane));
      var beside=Math.abs(lead)<5.6,done=lead>7,lost=lead<-40||t.dnf||offRoad(t);
      if(!beside&&!done&&(ai._ovTimer<=0||(toApex<ai.speed*0.35&&lead<-6)||!laneFree(lane,t))) lost=true;
      if(done||lost){ai._atk=null;ai._ovTimer=0;ai._atkCd=done?1.0:1.6;}
      else desiredLat=lane;
    } else if(behindCar&&!alongCar&&ai._rev<=0&&raceTime>12){
      // Defend: one move to the inside per corner, made early or not at all.
      var bg=behindGap*WPD;
      if(ai._defA!==apex&&bg>8&&bg<24&&toApex>60&&toApex<230&&kHere<0.3&&ai.skill*ai._aggr>0.45){ai._defA=apex;ai._defLat=inSide*TW*0.20;}
      if(ai._defA===apex&&toApex>45) desiredLat=Math.max(-halfTW,Math.min(halfTW,ai._defLat));
    }
  }
  var hazLat=null,hazGap=999,HAZ=3.4;
  for(var jh=0;jh<allCars.length;jh++){
    var oh=allCars[jh];
    if(oh===ai||offRoad(oh)||!oh.dnf||oh._recovered||oh._towed) continue;
    var gh=((oh.tIdx-ai.tIdx)+N)%N;
    if(gh>34) continue;
    var ohLat=(oh.x-bw0.x)*bp0.x+(oh.z-bw0.z)*bp0.z;
    if(Math.abs(desiredLat-ohLat)<HAZ&&gh<hazGap){hazGap=gh;hazLat=ohLat;}
  }
  if(hazLat!==null) desiredLat=hazLat+(hazLat>0?-HAZ:HAZ);
  if(ai._mistakeTimer>0&&ai._mistakeKind===2){
    desiredLat=turnSign?turnSign*halfTW:Math.sign(ai._latTarget||1)*halfTW*0.8;
    ai.speed*=Math.max(0,1-dt*0.20);
  }
  if(ai._mistakeTimer>0) ai._mistakeTimer-=dt;

  // Hard space-yield: whatever the steering decision above (apex line, overtake, defend,
  // even a gone-wide mistake), never aim within a car-width-plus-margin of a car alongside.
  if(alongCar){
    var minSep=2.9,sep=desiredLat-alongLat;
    if(Math.abs(sep)<minSep){
      var sgnY=sep!==0?Math.sign(sep):(myLat>=alongLat?1:-1);
      desiredLat=alongLat+sgnY*minSep;
    }
  }

  desiredLat=Math.max(-halfTW,Math.min(halfTW,desiredLat));
  // Motion in the track frame: a critically damped lateral move with a believable slide rate, so
  // cars flow along the line without weaving. The nose follows the resulting path.
  var om=2.6,la=(desiredLat-lat0)*om*om-ai._latV*2*om,vm=Math.max(hazLat!==null?2.5:0,Math.min(6.5,ai.speed*0.16));
  ai._latV=Math.max(-vm,Math.min(vm,ai._latV+Math.max(-22,Math.min(22,la))*dt));
  // Never close on a car that is already alongside: match its sideways speed instead of leaning on it.
  for(var jn=0;jn<allCars.length;jn++){var on=allCars[jn];if(on===ai||offRoad(on)||(on.dnf&&ai._free>0)) continue;
    var gn=((on._s-sNow)%N+N)%N;if(gn>3&&gn<N-3) continue;
    var dn=lat0-on._lat,sn=dn>=0?1:-1,ov=on===P?P._latV||0:on._latV||0,room=Math.abs(dn)-2.35;
    if(room<1.2) ai._latV=sn*Math.max(sn*ai._latV,sn*ov-room*4);}
  ai._latV=Math.max(-vm,Math.min(vm,ai._latV));
  var lat1=lat0+ai._latV*dt,wl=wallAt(ai.tIdx,lat1)-1.1;
  if(Math.abs(lat1)>wl){lat1=Math.sign(lat1)*wl;var hv=Math.abs(ai._latV)+ai.speed*0.03;ai._latV=0;ai.speed*=1-Math.min(0.5,dt*2);if(hv>3.5) impact(ai,hv,2.4,-Math.sign(lat1)*0.9);}
  var kc=LINE_K[ai.tIdx],s1=sNow+ai.speed*dt/WPD/Math.max(0.6,1+kc*lat1),t1=trackAt(s1);
  ai.x=t1.x+t1.px*lat1;ai.z=t1.z+t1.pz*lat1;ai.y=t1.y;ai._s=s1;ai._lat=ai._latTarget=lat1;
  ai.tIdx=((Math.round(s1)%N)+N)%N;
  var hw=t1.h+Math.atan2(ai._latV,Math.max(ai.speed,5))*0.9,dh=Math.atan2(Math.sin(hw-ai.heading),Math.cos(hw-ai.heading));
  var hr=dh*Math.min(1,dt*12);ai._ay=(ai._ay||0)+(hr/dt*ai.speed-(ai._ay||0))*Math.min(1,dt*6);ai.heading+=hr;

  aiCrossing(ai);
  if(ai.damage>0.22&&ai.lap>0&&ai.lap<LAPS) ai.pitLap=ai.lap;   // broken: box at the next chance
  if(ai.pitState==='NONE'&&ai.pitLap&&ai.lap===ai.pitLap&&((ai.tIdx-PIT_ENTRY_TI+N)%N)<9){
    enterPitRoad(ai);ai.pitLap=0;
    var remain=LAPS-ai.lap;
    var nc=weather.best+(remain>=3?1:0)-(remain<=1?1:0)+(Math.random()<0.25?(Math.random()<0.5?-1:1):0);
    ai._nextCompound=Math.max(0,Math.min(2,nc));
  }
}

var CAR_HL=2.55,CAR_HW=1.05;
// Damage follows the hit: v is the speed into the object (m/s), lx/lz where on the car it landed
// (forward / right of centre). It lands on that corner's parts and stays there until a pit stop.
var CRASH_V=21,PART_NAMES={fl:'front wing, left side',fr:'front wing, right side',rw:'rear wing',sl:'left sidepod and floor',sr:'right sidepod and floor',w0:'front-left suspension',w1:'front-right suspension',w2:'rear-left suspension',w3:'rear-right suspension'};
function resetDamage(c){c.damage=0;c.dm={fl:0,fr:0,rw:0,sl:0,sr:0,w:[0,0,0,0]};c.hits=[];c._hv=(c._hv||0)+1;c._ro=false;c._hitT=-9;c._hitV=0;}
function impact(c,v,lx,lz){
  if(c.dnf||v<1) return;
  var h=c.hits,m=null,sv=Math.min(1,v/14);h.forEach(function(q){if(Math.hypot(q.x-lx,q.z-lz)<0.7) m=q;});
  if(m) m.s=Math.min(1,Math.max(m.s,sv)+(v>3?0.1:0));
  else {if(h.length>5) h.sort(function(a,b){return b.s-a.s;}).pop();h.push({x:lx,z:lz,s:Math.max(0.10,sv)});}
  c._hv++;
  if(v>1.5) SPARKS.emit(c,Math.min(1.6,0.4+v*0.08),lx,lz);
  if(raceTime-c._hitT<0.4&&v<=c._hitV*1.3) return;   // still the same contact
  if(v<2.8) return;
  c._hitT=raceTime;c._hitV=v;
  var a=(v-2.8)/18,aw=Math.max(0,(v-6)/15),dm=c.dm,old=c.damage,big=v>=CRASH_V,said=null,wi=(lx>0?0:2)+(lz>0?1:0),lost=false;
  function add(k,x){if(x<=0.01) return;var b=k[0]==='w'?dm.w[+k[1]]:dm[k],n=Math.min(1,b+x);if(k[0]==='w') dm.w[+k[1]]=n;else dm[k]=n;
    if(b<0.75&&n>=0.75){said=k;if(k[0]==='f'||k==='rw') DEBRIS.part(c,k==='rw'?'rear':'wing',lx,lz);}else if(!said&&n>0.2&&b<=0.2) said=k;}
  if(lx>1.9){var r=Math.max(0,Math.min(1,0.5+lz*0.7));add('fr',a*2.5*r);add('fl',a*2.5*(1-r));if(Math.abs(lz)>0.6) add('w'+wi,Math.min(0.8,aw*0.9));}
  else if(lx<-1.7){add('rw',a*2.0);if(Math.abs(lz)>0.5) add('w'+wi,Math.min(0.8,aw*0.8));}
  else {add(lz>0?'sr':'sl',a*1.8);if(Math.abs(Math.abs(lx-0.1)-1.62)<0.75) add('w'+wi,Math.min(0.8,aw*1.1));}
  if(dm.w[wi]>=1){if(v>8) lost=true;else dm.w[wi]=0.95;}
  if(big){dm.w[wi]=1;lost=true;c.dm[lx>0?(lz>0?'fr':'fl'):'rw']=1;}
  if(v>5) DEBRIS.shards(c,Math.min(7,2+v*0.35|0),lx,lz);
  var w=dm.w[0]+dm.w[1]+dm.w[2]+dm.w[3];
  c.damage=Math.min(0.95,0.22*(dm.fl+dm.fr)+0.30*dm.rw+0.18*(dm.sl+dm.sr)+0.30*w);
  if(lost){c._crash=true;DEBRIS.wheel(c,wi);retire(c,big?'heavy crash':'broken suspension');return;}
  if(c===P&&said&&c.damage>old+0.01){var hv=(said[0]==='w'?dm.w[+said[1]]:dm[said])>=0.75;
    radio((hv?'We\'ve lost the ':'Contact — damage to the ')+PART_NAMES[said]+(hv&&said[0]!=='w'?'. Box for repairs.':'. '+(c.damage>0.22?'Box when you can.':'Keep going.')),hv);}
}
var MECH_FAILS=['engine failure','gearbox stuck in gear','hydraulics failure',
  'brake-by-wire failure','power-unit shutdown','oil pressure — engine let go'];
function rollMechFailure(c,dt,baseRate){
  if(c.dnf||gameState!=='RACING'||c.lap<2) return false;
  var r=baseRate;
  if(c.tireWear!==undefined&&c.tireWear<0.12) r*=1.8;
  if(Math.random()<r*dt){
    var reason=(c.tireWear!==undefined&&c.tireWear<0.18&&Math.random()<0.55)
      ?'puncture — tyre let go':MECH_FAILS[Math.floor(Math.random()*MECH_FAILS.length)];
    retire(c,reason);return true;
  }
  return false;
}
function retire(c,reason){
  if(c.dnf) return;
  c.dnf=true;c.dnfReason=reason||'mechanical failure';
  raiseYellow(c);
  if(c===P) retirePlayer(c.dnfReason);
  else { radio(c._name+' is out — '+c.dnfReason+'. Into retirement.',false); }
}
function retirePlayer(reason){
  if(P._retired) return; P._retired=true; P.dnf=true;
  P.dnfReason=reason||'mechanical failure';
  radio('That\'s our race done — '+P.dnfReason+'. Bring it to a stop, mate.',true);
  showDnf(P.dnfReason);
}
function damageSmoke(c){
  var h=c.hits.reduce(function(a,b){return b.s>a.s?b:a;},{x:-1.5,z:0,s:0}),s=Math.sin(c.heading),k=Math.cos(c.heading);
  SMOKE.puff(c.x+s*h.x-k*h.z,(c.y||0)+0.5,c.z+k*h.x+s*h.z,-s*c.speed*0.1,1.2,-k*c.speed*0.1,0.5,2.6,0.7+Math.random()*0.4);
}
function scDrive(dt,spd,edge){
  SC.speed+=(spd-SC.speed)*Math.min(dt*2,1);
  var dd=wpDir(SC.tIdx);SC.heading=Math.atan2(dd.x,dd.z);
  SC.x+=Math.sin(SC.heading)*SC.speed*dt;SC.z+=Math.cos(SC.heading)*SC.speed*dt;
  SC.tIdx=closestWP(SC.x,SC.z,SC.tIdx);
  var pp=wpPerp(SC.tIdx),wp=waypoints[SC.tIdx];
  SC.x+=((wp.x+pp.x*edge)-SC.x)*Math.min(dt*1.5,1);
  SC.z+=((wp.z+pp.z*edge)-SC.z)*Math.min(dt*1.5,1);
  SC.y=wp.y;
  if(safetyCarGrp){safetyCarGrp.position.set(SC.x,SC.y+RIDE_H,SC.z);safetyCarGrp.rotation.y=SC.heading-Math.PI/2;wheelSync(safetyCarGrp,SC,dt);}
}
function scRecover(ai){
  ai._recovered=true;ai._towed=false;
  if(aiGrps[ai._idx]) aiGrps[ai._idx].visible=false;
  if(aiLabels[ai._idx]) aiLabels[ai._idx].visible=false;
  if(recoverQueue[0]===ai._idx) recoverQueue.shift();
  SC.target=-1;SC.state='RETURN';SC.rtimer=0;
}
function updateSafetyCar(dt){
  if(gameState!=='RACING'){if(safetyCarGrp) safetyCarGrp.visible=false;return;}
  if(!safetyCarGrp) return;
  if(safetyCarGrp.visible&&safetyCarGrp.userData.beacon){
    var on=Math.sin(raceTime*12)>0;
    safetyCarGrp.userData.beacon[0].emissiveIntensity=on?2.2:0.15;
    safetyCarGrp.userData.beacon[1].emissiveIntensity=on?0.15:2.2;
  }
  if(SC.state==='IDLE'){
    while(recoverQueue.length){var q=recoverQueue[0],t=AI[q];if(t&&t.dnf&&!t._recovered) break;recoverQueue.shift();}
    if(!recoverQueue.length) return;
    SC.target=recoverQueue[0];var tgt=AI[SC.target];
    var tp=wpPerp(tgt.tIdx),twp=waypoints[tgt.tIdx];
    SC.edge=(tgt.x-twp.x)*tp.x+(tgt.z-twp.z)*tp.z;
    SC.tIdx=((tgt.tIdx-16)+N)%N;
    var sp=wpPerp(SC.tIdx),swp=waypoints[SC.tIdx],sd=wpDir(SC.tIdx);
    SC.x=swp.x+sp.x*SC.edge;SC.z=swp.z+sp.z*SC.edge;SC.y=swp.y;SC.speed=0;
    SC.heading=Math.atan2(sd.x,sd.z);SC.timer=0;
    safetyCarGrp.position.set(SC.x,SC.y+RIDE_H,SC.z);safetyCarGrp.rotation.y=SC.heading-Math.PI/2;
    safetyCarGrp.visible=true;raiseYellow();SC.state='DISPATCH';
    return;
  }
  if(SC.state==='DISPATCH'){
    var tgt=AI[SC.target];
    if(!tgt||!tgt.dnf||tgt._recovered){SC.state='RETURN';SC.rtimer=0;return;}
    SC.timer+=dt;raiseYellow();
    scDrive(dt,30,SC.edge);
    var gap=((tgt.tIdx-SC.tIdx)+N)%N,dx=tgt.x-SC.x,dz=tgt.z-SC.z;
    if(gap<=3||gap>N-3||(dx*dx+dz*dz)<36){tgt._towed=true;SC.state='TOW';}
    else if(SC.timer>RECOVER_MAX){scRecover(tgt);}
    return;
  }
  if(SC.state==='TOW'){
    var tgt=AI[SC.target];
    if(!tgt){SC.state='RETURN';SC.rtimer=0;return;}
    SC.timer+=dt;raiseYellow();
    scDrive(dt,26,SC.edge);
    var bwp=((SC.tIdx-7)+N)%N,pp=wpPerp(bwp),wp=waypoints[bwp],dd=wpDir(bwp);
    tgt.tIdx=bwp;tgt.x=wp.x+pp.x*SC.edge;tgt.z=wp.z+pp.z*SC.edge;tgt.y=wp.y;
    tgt.heading=Math.atan2(dd.x,dd.z);tgt.speed=SC.speed;
    if(Math.random()<0.25) SMOKE.emit(tgt,-1,1,0.8);
    var fwd=((PIT_ENTRY_WP-tgt.tIdx)+N)%N;
    if(fwd<=4||fwd>N-4||SC.timer>RECOVER_MAX) scRecover(tgt);
    return;
  }
  if(SC.state==='RETURN'){
    SC.rtimer+=dt;scDrive(dt,30,SC.edge);
    var fwd=((PIT_ENTRY_WP-SC.tIdx)+N)%N;
    if(fwd<=4||fwd>N-4||SC.rtimer>4){
      safetyCarGrp.visible=false;SC.state='IDLE';
      if(flagState==='yellow') flagState='none';
    }
    return;
  }
}
// Show each recorded hit where it landed: dents and bare carbon there, wing halves snapped, wheels leaning.
function applyDamageVisual(grp,c){
  var u=grp&&grp.userData,d=u&&u.dmg;if(!d) return;
  if(u._hv!==c._hv){u._hv=c._hv;
    d.uHitN.value=c.hits.length;
    c.hits.forEach(function(h,i){var fr=h.x>1.9,rr=h.x<-1.7;d.uHit.value[i].set(h.x,fr?-0.30:rr?-0.05:-0.20,h.z*(fr?0.8:0.62),0.28+h.s*0.50);d.uHitS.value[i]=h.s;});
    d.uCut.value.set(c.dm.fl>=0.75?0.24:9,c.dm.fr>=0.75?0.24:9);
    var rl=c.hits.reduce(function(a,h){return h.x<-1.5?a+h.z*h.s:a;},0),gone=c.dm.rw>=0.75;d.uCutR.value.set(gone&&rl<=0?0.30:9,gone&&rl>0?0.30:9);
    u.rw.rotation.x=(rl>0?1:-1)*c.dm.rw*0.13;u.rw.rotation.z=c.dm.rw*0.10;
    u.fw.rotation.x=(c.dm.fr>=0.75?0:c.dm.fr*0.06)-(c.dm.fl>=0.75?0:c.dm.fl*0.06);u.fw.rotation.z=-Math.max(c.dm.fl,c.dm.fr)*0.03;
  }
  for(var i=0;i<4;i++){var w=c.dm.w[i],g=u.corners[i],sd=i%2?1:-1;g.visible=!(w>=1&&c.dnf);g.rotation.x=-sd*w*0.30;if(w>0||g._bent){g.rotation.y=(i<2?u._svis||0:0)+sd*w*0.16;g._bent=w>0;}}
}
// Contact: oriented boxes, resolved as one momentum exchange along the contact normal. Damage comes
// from the closing speed of the hit, so a door-to-door rub costs almost nothing and a real shunt hurts.
function carVel(c){
  var s=Math.sin(c.heading),k=Math.cos(c.heading);
  if(c===P) return [s*P.vx+k*P.vy,k*P.vx-s*P.vy];
  return [s*c.speed,k*c.speed];
}
function pushVel(c,dx,dz){
  if(c.dnf) return;
  var s=Math.sin(c.heading),k=Math.cos(c.heading),f=dx*s+dz*k,l=dx*k-dz*s;
  if(c===P){P.vx=Math.max(0,P.vx+f);P.vy+=l*0.6;P.yawRate+=l*0.02;P.speed=P._sp=Math.hypot(P.vx,P.vy);}
  else {c.speed=Math.max(0,c.speed+f);c._latV=(c._latV||0)+l;}
}
function resolveCollisions(){
  var cars=[P].concat(AI);
  for(var i=0;i<cars.length;i++)for(var j=i+1;j<cars.length;j++){
    var a=cars[i],b=cars[j];
    if(inPit(a)||inPit(b)||(a.dnf&&b.dnf)||a._recovered||b._recovered||a._towed||b._towed||(a.dnf&&b._free>0)||(b.dnf&&a._free>0)) continue;
    var dx=b.x-a.x,dz=b.z-a.z;
    if(dx*dx+dz*dz>30) continue;
    var fx=Math.sin(a.heading),fz=Math.cos(a.heading),lx=fz,lz=-fx;
    var pL=dx*fx+dz*fz,pS=dx*lx+dz*lz,ovL=CAR_HL*2-Math.abs(pL),ovS=CAR_HW*2-Math.abs(pS);
    if(ovL<0||ovS<0) continue;
    var va=carVel(a),vb=carVel(b),along=ovL<ovS,sg,nx,nz,pen;
    if(along){sg=pL>0?1:-1;nx=fx*sg;nz=fz*sg;pen=ovL*0.5;}
    else {sg=pS>0?1:-1;nx=lx*sg;nz=lz*sg;pen=ovS*0.5;}
    var vn=(va[0]-vb[0])*nx+(va[1]-vb[1])*nz;
    if(vn>0){
      var q=vn*(a.dnf||b.dnf?0.9:0.56);pushVel(a,-nx*q,-nz*q);pushVel(b,nx*q,nz*q);
      if(vn>1){
        // Both cars feel the same blow, each at the spot the other one touched.
        [[a,b,1],[b,a,-1]].forEach(function(q){var c=q[0],o=q[1],s=Math.sin(c.heading),k=Math.cos(c.heading),mx=(o.x-c.x)*0.5,mz=(o.z-c.z)*0.5,f=mx*s+mz*k,r=-mx*k+mz*s;
          if(along) f=f>0?2.6:-2.2;else r=r>0?0.92:-0.92;
          var lap1=c!==P&&o!==P?(raceTime<60?0.45:0.75):1;impact(c,vn*(along?(f>0?0.80:0.55):0.55)*lap1,Math.max(-2.2,Math.min(2.7,f)),r);});
        if(a===P||b===P){P._shake=Math.max(P._shake||0,Math.min(1.1,vn*0.08));_fireThud(vn);}
      }
    }
    pen=Math.min(pen,0.35);if(!a.dnf){a.x-=nx*pen;a.z-=nz*pen;}if(!b.dnf){b.x+=nx*pen;b.z+=nz*pen;}
  }
}

// Sound
// A 90-degree V6 turbo with one exhaust. Its six firings per cycle are unevenly spaced (150 and 90
// degrees of crank), which gives the growl half an octave below the firing note: 300 under 600 Hz at
// 12,000 rpm. Whole engine cycles are rendered into short loops at several speeds, on and off the
// throttle, then blended and pitched to the live revs.
var _AC=null,_masterComp=null,_out=null,_eng=null,_rv=[],_amb=null,_noiseBuffer=null,_muted=false;
var _prevTickT=0,_prevGear=0,_rpm=5000,_load=0,_boost=0,_blip=0,_cut=0,_popT=0,_popN=0;
var ENG_ON=[5000,6500,8000,9500,11000,12500],ENG_OFF=[5500,8000,10500];
var FIRE=[0,150,240,390,480,630],GEARS=[0,17,26,36,46,57,68,79,92];

function engineLoop(rpm,on){
  var sr=_AC.sampleRate,cyc=sr*120/rpm,nc=Math.max(24,Math.round(0.75*sr/cyc)),n=Math.round(nc*cyc),x=new Float32Array(n),i,k,c;
  for(c=0;c<nc;c++)for(k=0;k<6;k++){
    var bank=k%2,t0=(c+FIRE[k]/720)*n/nc,amp=(1+(Math.random()-0.5)*(on?0.14:0.55))*(bank?0.86:1),len=sr*(on?0.0032:0.0040);
    if(!on&&Math.random()<0.16) amp*=0.25;
    for(i=0;i<len*3;i++){var u=i/len,j=(Math.floor(t0)+i)%n,f=u<0.10?u/0.10:Math.exp(-(u-0.10)*(on?3.6:2.6));   // blowdown: near-instant rise, ringing decay
      x[j]+=amp*f*(Math.cos(u*5.2)+(Math.random()*2-1)*(on?0.34:0.20));}}
  // pipe and body resonances stay put while the revs move; two passes so the loop joins up
  var y=new Float32Array(n);
  (on?[[330,1.6,0.9],[760,2.2,1.0],[1480,2.4,0.95],[2700,2.2,0.62],[4600,1.6,0.34]]:[[240,1.8,1.0],[560,2.0,0.75],[1150,2.2,0.38],[2300,2.0,0.14]]).forEach(function(r){
    var w=6.2832*r[0]/sr,al=Math.sin(w)/(2*r[1]),a0=1+al,b0=al/a0,a1=-2*Math.cos(w)/a0,a2=(1-al)/a0,x1=0,x2=0,y1=0,y2=0;
    for(var p=0;p<2;p++)for(i=0;i<n;i++){var v=b0*x[i]-b0*x2-a1*y1-a2*y2;x2=x1;x1=x[i];y2=y1;y1=v;if(p) y[i]+=v*r[2];}});
  var pk=0,m=0;for(i=0;i<n;i++)m+=y[i];m/=n;for(i=0;i<n;i++){y[i]-=m;pk+=y[i]*y[i];}pk=Math.sqrt(pk/n);
  var b=_AC.createBuffer(1,n,sr),d=b.getChannelData(0),dr=on?1.25:0.7;for(i=0;i<n;i++)d[i]=Math.tanh(y[i]/pk*dr)*(on?0.42:0.34);
  return b;
}
function _node(t,o,to){var n=_AC['create'+t]();for(var k in o||{}){if(n[k]&&n[k].setValueAtTime&&typeof o[k]==='number') n[k].value=o[k];else n[k]=o[k];}if(to) n.connect(to);return n;}
function _loop(buf,to,at){var g=_node('Gain',{gain:0},to),s=_node('BufferSource',{buffer:buf,loop:true},g);s.start(0,Math.random()*(at||0));return {s:s,g:g};}
function _to(param,v,tc){param.setTargetAtTime(v,_AC.currentTime,tc||0.03);}
var _loops=null;
function buildVoice(lv,off,to){
  return {on:lv.map(function(r){var o=_loop(_loops.on[r],to,0.5);o.r=r;return o;}),off:off.map(function(r){var o=_loop(_loops.off[r],to,0.5);o.r=r;return o;})};}
// Blend the two loops either side of the current revs, equal power, and pitch both to match.
function setVoice(v,rpm,load,dop,tc){
  [[v.on,Math.sqrt(load)],[v.off,Math.sqrt(1-load)]].forEach(function(p){var L=p[0],n=L.length,k=0;while(k<n-2&&rpm>L[k+1].r) k++;
    var f=n>1?Math.max(0,Math.min(1,(rpm-L[k].r)/(L[k+1].r-L[k].r))):0;
    L.forEach(function(o,i){_to(o.s.playbackRate,rpm/o.r*dop,tc);_to(o.g.gain,p[1]*(i===k?Math.cos(f*1.5708):i===k+1?Math.sin(f*1.5708):0),tc);});});}
function _gear(c){var g=Math.max(1,c._sg||1);if(c.speed>GEARS[g]*0.985&&g<8) g++;else if(g>1&&c.speed<GEARS[g-1]*0.90) g--;return c._sg=g;}

function _initAudio(ctx){
  if(_AC) return;
  _AC=ctx||new(window.AudioContext||window.webkitAudioContext)();
  var sr=_AC.sampleRate,i,k;
  _out=_node('Gain',{gain:_muted?0:0.8},_AC.destination);
  _masterComp=_node('DynamicsCompressor',{threshold:-14,knee:10,ratio:5,attack:0.004,release:0.16},_out);
  _noiseBuffer=_AC.createBuffer(1,sr*2,sr);var nd=_noiseBuffer.getChannelData(0);for(i=0;i<nd.length;i++) nd[i]=Math.random()*2-1;
  _loops={on:{},off:{}};ENG_ON.forEach(function(r){_loops.on[r]=engineLoop(r,true);});ENG_OFF.forEach(function(r){_loops.off[r]=engineLoop(r,false);});
  // street echo: sound coming back off walls and buildings
  var ir=_AC.createBuffer(2,sr*0.7|0,sr);for(k=0;k<2;k++){var d=ir.getChannelData(k),lp=0;for(i=0;i<d.length;i++){var t=i/sr;lp+=(Math.random()*2-1-lp)*0.35;d[i]=lp*Math.exp(-t*7.5)*(t<0.018?0:1);}
    [[0.031,0.5],[0.052,0.35],[0.083,0.28]].forEach(function(e){d[((e[0]+k*0.007)*sr)|0]+=e[1];});}
  var echo=_node('Convolver',{buffer:ir},_masterComp),send=_node('Gain',{gain:0.10},echo);
  var tone=_node('BiquadFilter',{type:'lowpass',frequency:9000,Q:0.4},_masterComp),gain=_node('Gain',{gain:0},tone);gain.connect(send);
  _eng=buildVoice(ENG_ON,ENG_OFF,gain);_eng.gain=gain;_eng.tone=tone;_eng.send=send;
  // hybrid layers: turbo whistle, electric motor whine, air release on lift
  function osc(type,f){var g=_node('Gain',{gain:0},_masterComp),o=_node('Oscillator',{type:type,frequency:f},g);o.start();return {o:o,g:g};}
  _eng.tb=osc('sine',2600);_eng.tb2=osc('sine',3900);_eng.mg=osc('triangle',900);
  // rivals: four full voices for the nearest cars, one distant pack for the rest
  _rv=[];for(k=0;k<4;k++){var pan=_AC.createStereoPanner?_node('StereoPanner',{},_masterComp):_node('Gain',{},_masterComp),f=_node('BiquadFilter',{type:'lowpass',frequency:5000,Q:0.3},pan),rg=_node('Gain',{gain:0},f),v=buildVoice([6500,9500,12500],[8000],rg);
    v.pan=pan;v.f=f;v.gain=rg;v.car=null;v.dop=1;_rv.push(v);}
  function band(type,f,q){var fl=_node('BiquadFilter',{type:type,frequency:f,Q:q},_masterComp),l=_loop(_noiseBuffer,fl,1.5);l.f=fl;return l;}
  _amb={wind:band('bandpass',500,0.5),tyre:band('bandpass',210,0.8),scrub:band('bandpass',900,3.5),crowd:band('bandpass',820,0.9),crowd2:band('bandpass',1700,1.6),kerb:osc('sawtooth',40),pack:_loop(_loops.on[9500],_node('BiquadFilter',{type:'lowpass',frequency:700,Q:0.4},_masterComp),0.5)};
}
// Unburnt fuel in the exhaust: short cracks with a low thump, always slightly different.
function _pop(t,a){
  [['bandpass',900+Math.random()*1500,1.1,a,0.045],['lowpass',210,0.7,a*1.3,0.06]].forEach(function(q){
    var n=_AC.createBufferSource(),f=_AC.createBiquadFilter(),g=_AC.createGain();n.buffer=_noiseBuffer;f.type=q[0];f.frequency.value=q[1];f.Q.value=q[2];
    g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(q[3],t+0.0018);g.gain.exponentialRampToValueAtTime(0.0008,t+q[4]);
    n.connect(f);f.connect(g);g.connect(_masterComp);if(_eng) g.connect(_eng.send);n.start(t,Math.random()*1.5);n.stop(t+q[4]+0.02);});
}
function _air(a){   // turbo pressure released when the throttle shuts
  var t=_AC.currentTime,n=_AC.createBufferSource(),f=_AC.createBiquadFilter(),g=_AC.createGain();n.buffer=_noiseBuffer;f.type='bandpass';f.Q.value=1.4;
  f.frequency.setValueAtTime(4200,t);f.frequency.exponentialRampToValueAtTime(1500,t+0.22);g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(a,t+0.012);g.gain.exponentialRampToValueAtTime(0.0008,t+0.25);
  n.connect(f);f.connect(g);g.connect(_masterComp);n.start(t,Math.random());n.stop(t+0.28);
}
function _fireWheelGun(){
  if(!_AC||!_noiseBuffer) return;
  var now=_AC.currentTime;
  for(var i=0;i<4;i++){
    var t=now+i*0.028;
    var ns=_AC.createBufferSource();ns.buffer=_noiseBuffer;
    var bpf=_AC.createBiquadFilter();bpf.type='bandpass';
    bpf.frequency.value=1800+Math.random()*900;bpf.Q.value=3.0;
    var env=_AC.createGain();
    env.gain.setValueAtTime(0,t);env.gain.setValueAtTime(0.5,t+0.001);
    env.gain.exponentialRampToValueAtTime(0.001,t+0.022);
    ns.connect(bpf);bpf.connect(env);env.connect(_masterComp);
    ns.start(t);ns.stop(t+0.03);
  }
}

// Impact: a low body thump under a short crunch of broken carbon.
var _lastThud=0;
function _fireThud(v){
  if(!_AC||!_noiseBuffer||v<1.2) return;var t=_AC.currentTime;if(t-_lastThud<0.12) return;_lastThud=t;
  var a=Math.min(1,0.15+v*0.06);
  [[90,0.9,0.28,'lowpass'],[1900,0.35,0.16+Math.min(0.3,v*0.015),'bandpass']].forEach(function(q){
    var n=_AC.createBufferSource(),f=_AC.createBiquadFilter(),g=_AC.createGain();n.buffer=_noiseBuffer;f.type=q[3];f.frequency.value=q[0]*(1+v*0.02);f.Q.value=0.8;
    g.gain.setValueAtTime(a*q[1]*(q[3]==='lowpass'?2.2:1),t);g.gain.exponentialRampToValueAtTime(0.001,t+q[2]);n.connect(f);f.connect(g);g.connect(_masterComp);n.start(t);n.stop(t+q[2]+0.02);});
}
function _tickAudio(){
  if(!_AC||!_eng) return;
  if(_AC.state==='suspended'&&_AC.baseLatency!==undefined) _AC.resume();
  var now=_AC.currentTime,dt=now-_prevTickT;if(dt<=0||dt>0.2) dt=0.016;_prevTickT=now;
  var run=gameState==='RACING'||gameState==='COUNTDOWN',alive=run&&!P.dnf,v=P.speed,thr=P.thrSm>0?P.thrSm:(P.thr||0),i,k;
  var box=P.pitState==='BOX';if(gameState==='COUNTDOWN') thr=P.thr||0;if(box) thr=0;
  // gear changes: a 45 ms ignition cut and a crack going up; a rev flare and overrun pops going down
  if(alive&&_prevGear&&P.gear!==_prevGear&&!box){
    if(P.gear>_prevGear){_cut=0.045;if(thr>0.3)_pop(now+0.012,0.26);}
    else {_blip=0.09;_popN=2+(Math.random()*3|0);_popT=0.03;}
  }
  _prevGear=P.gear;_cut=Math.max(0,_cut-dt);_blip*=Math.exp(-dt*11);
  var tgt=box?4300:engRpm(P.rpmVal);
  _rpm+=(tgt-_rpm)*(1-Math.exp(-dt*(gameState==='COUNTDOWN'?9:26)));
  var rpm=_rpm*(1+_blip)*(1+0.004*Math.sin(now*37)*(1-_load)),was=_load;
  _load+=((_cut>0?0:thr)-_load)*(1-Math.exp(-dt*(thr>_load?30:22)));
  if(gameState==='COUNTDOWN'&&P.rpmVal>0.97) _load*=Math.floor(now*17)%2?1:0.35;   // bouncing off the launch limiter
  if(alive&&was>0.55&&thr<0.15&&_boost>0.55){_air(0.05+0.07*_boost);_boost*=0.45;if(_rpm>8500){_popN=1+(Math.random()*3|0);_popT=0.10;}}
  _boost+=((thr*Math.min(1,_rpm/9000))-_boost)*(1-Math.exp(-dt*(thr>_boost?3.2:5)));
  _popT-=dt;if(_popN>0&&_popT<=0&&alive){_pop(now,0.10+Math.random()*0.16);_popN--;_popT=0.045+Math.random()*0.09;}
  var rf=(_rpm-5000)/7000,ck=cockpitMode;
  setVoice(_eng,rpm,_load,1,0.012);
  _to(_eng.gain.gain,alive?(_cut>0?0.16:0.30+0.30*_load+0.16*rf)*(ck?0.92:1):0,_cut>0?0.006:0.03);
  _to(_eng.tone.frequency,(ck?3300:5200)+(ck?1500:5200)*_load,0.05);
  var wd=run?Math.min(wallAt(P.tIdx,1)-P._lat,wallAt(P.tIdx,-1)+P._lat):9;_to(_eng.send.gain,ck?0.05:0.07+0.12*Math.max(0,1-wd/9),0.15);
  _to(_eng.tb.o.frequency,2100+4300*_boost*(0.5+0.5*rf),0.05);_to(_eng.tb2.o.frequency,3170+6400*_boost*(0.5+0.5*rf),0.05);
  _to(_eng.tb.g.gain,alive?0.020*_boost*(ck?1.5:1):0,0.06);_to(_eng.tb2.g.gain,alive?0.009*_boost:0,0.06);
  _to(_eng.mg.o.frequency,380+v*30,0.04);_to(_eng.mg.g.gain,alive?Math.min(1,v/25)*(0.007+0.017*P.brkSm)*(ck?1.6:1):0,0.06);
  // air, tyres, kerbs, crowd
  var s=v/85,off=Math.abs(P._lat),kerb=alive&&v>6&&off>TW/2-0.7&&off<TW/2+CURB+0.6;
  _to(_amb.wind.g.gain,run?s*s*(ck?0.34:0.20):0,0.08);_to(_amb.wind.f.frequency,320+900*s,0.1);
  _to(_amb.tyre.g.gain,run?Math.min(1,s*1.5)*0.16:0,0.08);
  var b=P.brkSm>0.3&&v>8?(P._abs?0.20:0.08)*P.brkSm:0,c=P.gripLoss?0.17:0;
  _to(_amb.scrub.g.gain,run&&!P.dnf&&!inPit(P)?Math.max(b,c):0,0.04);_to(_amb.scrub.f.frequency,620+v*7,0.06);
  _to(_amb.kerb.o.frequency,18+v*1.1,0.02);_to(_amb.kerb.g.gain,kerb?0.13:0,0.02);
  var near=0;standAnchors.forEach(function(a){var d=Math.hypot(a.x-P.x,a.z-P.z);near=Math.max(near,Math.exp(-d/75));});
  var cr=gameState==='IDLE'||gameState==='SELECT'?0:(0.05+0.24*near*(0.8+0.2*Math.sin(now*0.7)*Math.sin(now*1.9)))*(1+1.4*crowdBoost)*(ck?0.5:1);
  _to(_amb.crowd.g.gain,cr,0.25);_to(_amb.crowd2.g.gain,cr*0.45,0.25);
  // rivals: the four nearest get a voice each, placed left or right, falling in pitch as they go by
  var L=[],hum=0,fx=Math.sin(P.heading),fz=Math.cos(P.heading);
  if(run)for(i=0;i<AI.length;i++){var a=AI[i];if(a._recovered||a.dnf) continue;var d2=Math.hypot(a.x-P.x,a.z-P.z);if(d2<170){L.push([d2,a]);hum+=1-d2/170;}}
  L.sort(function(p,q){return p[0]-q[0];});var top=L.slice(0,4).map(function(q){return q[1];});
  _rv.forEach(function(r){if(r.car&&top.indexOf(r.car)<0) r.car=null;});
  top.forEach(function(a){if(_rv.some(function(r){return r.car===a;})) return;var r=_rv.find(function(q){return !q.car&&q.gain.gain.value<0.02;});if(r){r.car=a;r.dop=1;r.rpm=0;}});
  _rv.forEach(function(r){var a=r.car;if(!a){_to(r.gain.gain,0,0.03);return;}
    var dx=a.x-P.x,dz=a.z-P.z,d=Math.max(1,Math.hypot(dx,dz)),ux=dx/d,uz=dz/d,g=_gear(a),q=engRpm(gameState==='COUNTDOWN'?0.25+0.2*Math.sin(now*2.3+a._idx*2):(a.speed/GEARS[g]-0.42)/0.56);
    var vs=-(Math.sin(a.heading)*ux+Math.cos(a.heading)*uz)*a.speed,vl=(fx*ux+fz*uz)*v,dop=Math.max(0.6,Math.min(1.6,(343+vl)/(343-vs)));
    r.dop+=(dop-r.dop)*(1-Math.exp(-dt*12));r.rpm=r.rpm?r.rpm+(q-r.rpm)*(1-Math.exp(-dt*22)):q;
    setVoice(r,r.rpm,a._braking?0.08:0.9,r.dop,0.02);
    _to(r.gain.gain,0.46*Math.pow(6/(6+d),1.05)*(ck?0.75:1),0.05);_to(r.f.frequency,900+9000*Math.exp(-d/38),0.08);
    if(r.pan.pan) _to(r.pan.pan,Math.max(-0.85,Math.min(0.85,-(dx*fz-dz*fx)/(d+3))),0.04);});
  _to(_amb.pack.g.gain,Math.min(0.10,Math.max(0,hum-2)*0.02),0.2);_to(_amb.pack.s.playbackRate,0.75+0.35*s,0.2);
}

function _stopAudio(){
  if(!_AC||!_eng) return;
  [_eng.gain,_eng.tb.g,_eng.tb2.g,_eng.mg.g,_amb.wind.g,_amb.tyre.g,_amb.scrub.g,_amb.crowd.g,_amb.crowd2.g,_amb.kerb.g,_amb.pack.g].concat(_rv.map(function(r){return r.gain;})).forEach(function(g){_to(g.gain,0,0.06);});
  _prevGear=0;_popN=0;
}
function toggleSound(){
  _muted=!_muted;if(_AC) _to(_out.gain,_muted?0:0.8,0.03);
  var l=document.getElementById('snd-lbl');if(l) l.textContent=_muted?'sound off':'sound on';
}
function drawWheelDisp(d){
  var x=d.ctx,W=256,H=150;
  x.fillStyle='#0B0A08';x.fillRect(0,0,W,H);
  x.lineWidth=4;x.strokeStyle=P.drs?'#1E41FF':'#2A2E30';x.strokeRect(3,3,W-6,H-6);
  var segs=16,bw=(W-28)/segs,lit=Math.round(P.rpmVal*segs);
  for(var s=0;s<segs;s++){var t=s/(segs-1);
    x.fillStyle=s<lit?(t<0.55?'#9DA3A8':t<0.82?'#1E41FF':'#D6203F'):'#16140F';
    x.fillRect(14+s*bw+1,12,bw-2,10);}
  var cmp=COMPOUNDS[P.compound]||COMPOUNDS[1];
  x.fillStyle='#'+('000000'+cmp.col.toString(16)).slice(-6);
  x.beginPath();x.arc(24,42,11,0,Math.PI*2);x.fill();
  x.fillStyle='#0B0A08';x.font='bold 13px monospace';x.textAlign='center';x.fillText(cmp.id,24,47);
  x.textAlign='right';x.fillStyle='#7E858B';x.font='bold 15px monospace';x.fillText('L'+Math.max(1,Math.min(P.lap,LAPS))+'/'+LAPS,W-12,46);
  x.textAlign='center';x.fillStyle=P.drs?'#1E41FF':'#ECE5D5';x.font='900 84px monospace';
  x.fillText(P.speed<0.5?'N':(''+P.gear),W/2,116);
  x.font='bold 18px monospace';x.textAlign='left';x.fillStyle='#1E41FF';x.fillText(((P.speed*3.6)|0)+' KMH',12,H-12);
  if(P.drs){x.textAlign='center';x.fillStyle='#1E41FF';x.font='bold 14px monospace';x.fillText('DRS',W/2,H-12);}
  x.textAlign='right';x.fillStyle='#D6203F';x.font='bold 18px monospace';x.fillText('P'+(getPos()+1),W-12,H-12);
  d.tex.needsUpdate=true;
}
function updateCockpitWheel(dt){
  if(!cockpitWheel) return;
  // Wheel angle = steering rack position x lock. Lock shrinks with speed like a real F1 car
  // (~100deg at a hairpin, ~35deg flat out). +z spins counter-clockwise as the driver sees it,
  // which is a LEFT turn (steerIn > 0).
  var lock=1.75*(1-0.65*Math.min(P.speed/MAX_SPD,1));
  cwSteer+=((P.steerSm||0)*lock-cwSteer)*Math.min(dt*14,1);
  if(cwSpin) cwSpin.rotation.z=cwSteer;
  if(!cockpitMode) return;
  var arms=cockpitWheel.userData.arms;
  if(arms){var c=Math.cos(cwSteer),sn=Math.sin(cwSteer),up=new THREE.Vector3(0,1,0);
    arms.forEach(function(a){var wx=a.w.x*c-a.w.y*sn,wy=a.w.x*sn+a.w.y*c;
      var d=new THREE.Vector3(a.elbow.x-wx,a.elbow.y-wy,a.elbow.z-a.w.z),L=d.length();
      a.m.position.set((wx+a.elbow.x)/2,(wy+a.elbow.y)/2,(a.w.z+a.elbow.z)/2);a.m.scale.set(1,L,1);
      a.m.quaternion.setFromUnitVectors(up,d.normalize());});}
  if(cwLeds){
    // Sequential shift-light rev bar driven by a smoothed engine-rev (self-contained so it works
    // with audio off): fills green->red->violet as revs rise, drains as they fall, dips/refills on
    // upshift. At the redline it just sits fully lit and STEADY (no blink). OFF leds keep a dim base
    // glow so the strip stays readable. (No strobe: auto-gears hold max revs on straights.)
    var tgt=P.rpmVal||0;
    if(cwPrevGear&&P.gear>cwPrevGear) cwRev=Math.max(0,cwRev-0.40);  // upshift reset
    cwPrevGear=P.gear;
    var rate=(tgt>cwRev?3.0:4.5)*dt;
    cwRev+=Math.max(-rate,Math.min(rate,tgt-cwRev));
    var lit=Math.floor(cwRev*cwLeds.length+0.0001);
    for(var i=0;i<cwLeds.length;i++)
      cwLeds[i].emissiveIntensity=i<lit?3.0:0.10;}
  if(cwDisp) drawWheelDisp(cwDisp);
}

var camPitch=0,camHead=0;
function updateCamera(dt){
  var spd=P.speed;
  if(gameState==='COUNTDOWN'){
    P._cdT=(P._cdT||0)+dt;
    var k=Math.min(1,P._cdT/3.9),e=k*k*(3-2*k),hx=Math.sin(P.heading),hz=Math.cos(P.heading),r=6.7+3.6*(1-e),a0=(1-e)*2.35*((P._lat||0)>0?1:-1),sx=hx*Math.cos(a0)+hz*Math.sin(a0),sz=hz*Math.cos(a0)-hx*Math.sin(a0);
    gameCam.position.set(P.x-sx*r,P.y+RIDE_H+1.62-0.8*Math.sin(e*3.14)+2.4*(1-e),P.z-sz*r);
    gameCam.lookAt(P.x+hx*14*e,P.y+RIDE_H+0.35*e,P.z+hz*14*e);
    gameCam.fov=48+14*e;gameCam.updateProjectionMatrix();
    camSmooth.copy(gameCam.position);camSmooth._px=P.x;camSmooth._py=P.y;camSmooth._pz=P.z;camVel.set(0,0,0);return;
  }
  if(gameState!=='RACING'&&gameState!=='FINISHED') return;
  if(!cockpitMode&&(P.pitState==='ENTER'||P.pitState==='BOX'||P.pitState==='LEAVE')){
    // Broadcast pit cam: low on the pit-wall side, just ahead of the box, tracking the car in.
    var pbx=boxXOf(P),pcam=new THREE.Vector3(pbx+9.5,P.y+5.2,PIT_Z-4.0);
    camSmooth.lerp(pcam,Math.min(dt*2.2,1));camVel.set(0,0,0);camSmooth._px=P.x;camSmooth._py=P.y;camSmooth._pz=P.z;
    gameCam.position.copy(camSmooth);gameCam.lookAt(P.x-0.6,P.y+RIDE_H-0.2,P.z+1.2);
    gameCam.fov+=(36-gameCam.fov)*Math.min(dt*3,1);gameCam.updateProjectionMatrix();return;
  }
  if(cockpitMode){
    var fx=Math.sin(P.heading),fz=Math.cos(P.heading);
    var lx=fz,lz=-fx,lean=(P.steerSm||0)*0.02;
    var dip=-0.015*P.brkSm;
    var ex=P.x+fx*0.30+lx*lean,ey=P.y+RIDE_H+0.215+dip,ez=P.z+fz*0.30+lz*lean;
    gameCam.position.set(ex,ey,ez);
    var pitch=-0.10*P.brkSm+0.05*P.thrSm;
    gameCam.lookAt(new THREE.Vector3(ex+fx*30,ey-1.2+pitch,ez+fz*30));
    gameCam.fov=74;gameCam.updateProjectionMatrix();return;
  }
  // Chase cam ~7-9 m back: the spring only absorbs heading/height changes because the camera
  // is first carried along with the car's own motion (otherwise it lags ~20 m at speed).
  // Position and aim share one eased heading, so the car turns first and the view swings after it.
  var dist=6.7+(spd/MAX_SPD)*1.0,ht=1.62+(spd/MAX_SPD)*0.22;
  var hd=P.dnf?trackAt(P._s).h:P.heading,dh=hd-camHead;dh=Math.atan2(Math.sin(dh),Math.cos(dh));
  camHead=camSmooth._px===undefined||(Math.abs(dh)>1.2&&!P.dnf)?hd:camHead+dh*(1-Math.exp(-dt*7));
  var fx=Math.sin(camHead),fz=Math.cos(camHead);
  if(camSmooth._px!==undefined){camSmooth.x+=P.x-camSmooth._px;camSmooth.y+=P.y-camSmooth._py;camSmooth.z+=P.z-camSmooth._pz;}
  camSmooth._px=P.x;camSmooth._py=P.y;camSmooth._pz=P.z;
  var tgt=new THREE.Vector3(P.x-fx*dist,P.y+RIDE_H+ht,P.z-fz*dist);
  var om=9,ze=0.88,c2=2*ze*om,kk=om*om;
  camVel.x+=(tgt.x-camSmooth.x)*kk*dt-camVel.x*c2*dt;
  camVel.y+=(tgt.y-camSmooth.y)*kk*dt-camVel.y*c2*dt;
  camVel.z+=(tgt.z-camSmooth.z)*kk*dt-camVel.z*c2*dt;
  camSmooth.x+=camVel.x*dt;camSmooth.y+=camVel.y*dt;camSmooth.z+=camVel.z*dt;
  gameCam.position.copy(camSmooth);
  var shk=P._shake||0;
  if(shk>0.01){
    gameCam.position.x+=(Math.random()-0.5)*shk*0.25;
    gameCam.position.y+=(Math.random()-0.5)*shk*0.18;
    gameCam.position.z+=(Math.random()-0.5)*shk*0.25;
  }
  P._shake=Math.max(0,shk-dt*3.5);
  camPitch+=(Math.max(-0.5,Math.min(0.3,(P._ax||0)*0.012))-camPitch)*Math.min(1,dt*4);
  gameCam.lookAt(new THREE.Vector3(P.x+fx*14,P.y+RIDE_H+0.55+camPitch*0.5,P.z+fz*14));
  gameCam.fov+=((P.drs?66:62)+Math.min(spd/MAX_SPD,1.1)*9-gameCam.fov)*Math.min(1,dt*5);gameCam.updateProjectionMatrix();
}

function fmt(t){
  var m=Math.floor(t/60),s=Math.floor(t%60),ms=Math.floor((t%1)*1000);
  return m+':'+(s<10?'0':'')+s+'.'+(ms<100?(ms<10?'00':'0'):'')+ms;
}

var _radioEl=null,_radioT=0;
function radio(msg,big){
  if(!_radioEl){
    _radioEl=document.createElement('div');_radioEl.className='h-toast';_radioEl.style.cssText='top:24px;opacity:0;transition:opacity .18s';
    var host=(gameCanvas&&gameCanvas.parentNode)?gameCanvas.parentNode:document.body;
    host.appendChild(_radioEl);
  }
  _radioEl.innerHTML='<em style="color:'+(big?'#8FA5FF':'#FF5A70')+'">Radio</em>'+msg;
  _radioT=big?3.6:3.0;
}
function updateRadio(dt){
  if(!_radioEl) return;
  _radioT=Math.max(0,_radioT-dt);
  _radioEl.style.opacity=_radioT>0?Math.min(1,_radioT*2.2):0;
}

function classifyCmp(a,b){
  if(a.dnf&&!b.dnf) return 1;
  if(b.dnf&&!a.dnf) return -1;
  if(a.dnf&&b.dnf) return b.lap!==a.lap?b.lap-a.lap:b.ti-a.ti;
  if(a.ft<Infinity&&b.ft<Infinity) return a.ft-b.ft;
  if(a.ft<Infinity) return -1;
  if(b.ft<Infinity) return 1;
  return b.lap!==a.lap?b.lap-a.lap:b.ti-a.ti;
}

function getPos(){
  var all=[{n:'P',lap:P.lap,ti:P.tIdx,ft:P.finishTime,dnf:P.dnf}];
  AI.forEach(function(ai,i){all.push({n:'A'+i,lap:ai.lap,ti:ai.tIdx,ft:ai.finishTime,dnf:ai.dnf});});
  all.sort(classifyCmp);
  var pp=0;all.forEach(function(e,i){if(e.n==='P') pp=i;});return pp;
}

var _stLast=0;
// Text only touches the page when it changes.
function put(el,v){if(el&&el._v!==v){el._v=v;el.textContent=v;}}
function hex6(c){return '#'+('000000'+(c||0xAAAAAA).toString(16)).slice(-6);}
var _rows=[];
function updateStandings(){
  if(!hudStandings) return;
  var now=Date.now();if(now-_stLast<250&&now>=_stLast) return;_stLast=now;
  var arr=[{isP:true,name:AI_NAMES[0],color:'#1E41FF',lap:P.lap,ti:P.tIdx,sp:P.speed,ft:P.finishTime,pit:inPit(P),dnf:P.dnf}],i,k;
  for(i=0;i<AI.length;i++) arr.push({isP:false,name:AI_NAMES[i+1],color:hex6(AI_COLORS[i]),lap:AI[i].lap,ti:AI[i].tIdx,sp:AI[i].speed,ft:AI[i].finishTime,pit:inPit(AI[i]),dnf:AI[i].dnf});
  arr.sort(classifyCmp);
  function gap(a,b){   // b behind a
    if(!a||!b||a.dnf||b.dnf) return '';
    var d=(a.lap-b.lap)*N+a.ti-b.ti;return d>N?'+'+Math.floor(d/N)+' lap':(Math.max(0,d)*WPD/Math.max(b.sp,12)).toFixed(1);}
  var me=arr.findIndex(function(e){return e.isP;}),show=[0,1,2];
  for(k=me-2;show.length<9&&k<arr.length;k++) if(k>2) show.push(k);
  for(k=show[3]-1;show.length<9&&k>2;k--) show.splice(3,0,k);
  put(gapA,me>0?gap(arr[me-1],arr[me])||'–':'–');put(gapB,gap(arr[me],arr[me+1])||'–');
  show.forEach(function(j,q){
    var r=_rows[q],e=arr[j];
    if(!r){r=_rows[q]={el:document.createElement('div')};['pos','chip','name','gap'].forEach(function(c){r[c]=document.createElement('span');r[c].className='st-'+c;r.el.appendChild(r[c]);});hudStandings.appendChild(r.el);}
    var cls='st-row'+(e.isP?' me':'')+(q===3&&j>3?' cut':'');if(r.el.className!==cls) r.el.className=cls;
    put(r.pos,j+1);put(r.name,e.name.charAt(0)+e.name.slice(1).toLowerCase());if(r.col!==e.color){r.col=e.color;r.chip.style.background=e.color;}
    var g=e.dnf?'OUT':e.pit?'PIT':j===0?'Leader':gap(arr[j-1],e);put(r.gap,g&&j&&!e.dnf&&!e.pit?(g[0]==='+'?g:'+'+g):g);
    var gc='st-gap'+(e.dnf?' st-dnf':e.pit?' st-pit':'');if(r.gap.className!==gc) r.gap.className=gc;
  });
}

// Rev counter: engine speed follows road speed and gear, shared with the sound.
function engRpm(rv){return 5000+7000*Math.max(0,Math.min(1,rv));}
var dialBg=null,dialRpm=5000;
function drawDial(){
  if(!dialCtx) return;
  var x=dialCtx,C=264,R=214,A0=2.36,A1=6.60,RM=13,k,a;   // sweep from lower left round to the right
  function ang(r){return A0+(A1-A0)*Math.max(0,r-3)/(RM-3);}
  if(!dialBg){dialBg=document.createElement('canvas');dialBg.width=dialBg.height=528;var b=dialBg.getContext('2d');
    var g=b.createRadialGradient(C,C,40,C,C,250);g.addColorStop(0,'rgba(9,10,16,0.80)');g.addColorStop(0.82,'rgba(9,10,16,0.62)');g.addColorStop(1,'rgba(9,10,16,0)');b.fillStyle=g;b.beginPath();b.arc(C,C,250,0,7);b.fill();
    b.lineCap='butt';b.strokeStyle='rgba(255,255,255,0.16)';b.lineWidth=20;b.beginPath();b.arc(C,C,R,A0,ang(11.6));b.stroke();
    b.strokeStyle='rgba(214,32,63,0.55)';b.beginPath();b.arc(C,C,R,ang(11.6)+0.01,A1);b.stroke();
    b.textAlign='center';b.textBaseline='middle';
    for(k=3;k<=RM;k+=0.5){a=ang(k);var big=k%1===0,r0=R-14,r1=R-(big?34:24);b.strokeStyle=k>=11.6?'#FF5A70':'rgba(242,238,230,'+(big?0.95:0.45)+')';b.lineWidth=big?5:3;b.beginPath();b.moveTo(C+Math.cos(a)*r0,C+Math.sin(a)*r0);b.lineTo(C+Math.cos(a)*r1,C+Math.sin(a)*r1);b.stroke();
      if(big&&k%2===1){b.fillStyle=k>=11.6?'#FF5A70':'#F2EEE6';b.font='italic 800 27px -apple-system,"SF Pro Display","Helvetica Neue",Arial,sans-serif';b.fillText(k,C+Math.cos(a)*(R-56),C+Math.sin(a)*(R-56));}}}
  dialRpm+=(engRpm(P.rpmVal)-dialRpm)*0.45;var rp=dialRpm/1000,ae=ang(rp);
  x.clearRect(0,0,528,528);x.drawImage(dialBg,0,0);
  x.lineCap='butt';x.lineWidth=20;x.strokeStyle=rp>=11.6?'#FF3352':'#F2EEE6';x.beginPath();x.arc(C,C,R,A0,ae);x.stroke();
  x.strokeStyle='#FF3352';x.lineWidth=7;x.beginPath();x.moveTo(C+Math.cos(ae)*(R-44),C+Math.sin(ae)*(R-44));x.lineTo(C+Math.cos(ae)*(R+16),C+Math.sin(ae)*(R+16));x.stroke();
  // pedals: brake on the left, throttle on the right, filling upwards
  [[P.brkSm,'#FF3352',-1],[P.thrSm,'#6F8CFF',1]].forEach(function(p){x.lineWidth=11;x.strokeStyle='rgba(255,255,255,0.16)';
    var s=p[2]<0?2.62:0.52,e=p[2]<0?3.86:-0.72;x.beginPath();x.arc(C,C,122,s,e,p[2]>0);x.stroke();if(p[0]>0.02){x.strokeStyle=p[1];x.beginPath();x.arc(C,C,122,s,s+(e-s)*Math.min(1,p[0]),p[2]>0);x.stroke();}});
  var F='-apple-system,"SF Pro Display","Helvetica Neue",Arial,sans-serif';x.textAlign='center';x.textBaseline='alphabetic';x.fillStyle='#F2EEE6';
  x.font='italic 800 150px '+F;x.fillText(P.speed<0.5?'N':P.gear,C-6,C+38);
  x.font='italic 800 66px '+F;x.fillText(Math.round(P.speed*3.6),C,C+122);x.font='700 21px '+F;x.fillStyle='#B9BEC8';x.fillText('km/h',C,C+150);
  // DRS lamp: outline when available, solid when open
  var on=P.drs,arm=P.drsArmed;x.font='italic 800 24px '+F;x.beginPath();x.roundRect?x.roundRect(C-38,C+168,76,36,9):x.rect(C-38,C+168,76,36);
  if(on){x.fillStyle='#4C6BFF';x.fill();}else{x.lineWidth=3;x.strokeStyle=arm?'#7C97FF':'rgba(255,255,255,0.18)';x.stroke();}
  x.fillStyle=on?'#fff':arm?'#A9BAFF':'rgba(255,255,255,0.32)';x.fillText('DRS',C-1,C+195);
}
// Four wheels in the car panel: height shows tread left, colour shows temperature, outline shows damage.
var _wheelEls=null;
function drawTyres(){
  if(!wheelsG) return;var i;
  if(!_wheelEls){_wheelEls=[];[[3,15],[48,15],[2,57],[48,57]].forEach(function(p){var o={};['bg','f'].forEach(function(k){o[k]=document.createElementNS('http://www.w3.org/2000/svg','rect');o[k].setAttribute('x',p[0]);o[k].setAttribute('width',k==='bg'?10:10);o[k].setAttribute('y',p[1]);o[k].setAttribute('height',17);o[k].setAttribute('rx',2.5);wheelsG.appendChild(o[k]);});
    o.y=p[1];o.bg.style.fill='#1A1D25';_wheelEls.push(o);});}
  var w=Math.round(P.tireWear*50)/50;
  for(i=0;i<4;i++){var o=_wheelEls[i],t=i<2?P.tireTempF:P.tireTempR,c=t>0.86?'#FF3352':t>0.62?'#F2A03D':t<0.22?'#7C97FF':'#E4E6EA',d=P.dm?P.dm.w[i]:0,key=w+c+(d>0.02?d.toFixed(1):'');
    if(o.k===key) continue;o.k=key;var h=17*Math.max(0.04,w);o.f.setAttribute('height',h);o.f.setAttribute('y',o.y+17-h);o.f.style.fill=w<0.2?'#FF3352':c;
    o.bg.style.stroke=d>0.02?'#FF3352':'none';o.bg.style.strokeWidth=d>0.02?1.5+d*2:0;}
}

var _lastPos=-1,_posFlashUntil=0;
function updateHUD(){
  var _curPos=getPos();
  if(gameState==='RACING'&&_lastPos>=0&&_curPos!==_lastPos&&!P.dnf&&_radioT<0.8){
    if(_curPos<_lastPos){radio('P'+(_curPos+1)+' now, great move. Keep pushing!');if(hudPos)hudPos.style.color='#8FA5FF';}
    else{radio('Lost a place, we are P'+(_curPos+1)+'. Heads down.');if(hudPos)hudPos.style.color='#FF5A70';}
    _posFlashUntil=Date.now()+1000;
  }
  _lastPos=_curPos;
  if(hudPos&&Date.now()>_posFlashUntil) hudPos.style.color='';
  put(hudPos,_curPos+1);
  put(hudLap,Math.max(1,Math.min(P.lap,LAPS))+'/'+LAPS);
  if(hudTimer) hudTimer.textContent=fmt(gameState==='RACING'?raceTime-P.lapStart:0);
  put(lapLast,P.lastLap>0?fmt(P.lastLap):'-:--.---');put(lapBest,P.bestLap<Infinity?fmt(P.bestLap):'-:--.---');
  if(hudEl){var hc=cockpitMode?'cockpit':'';if(hudEl.className!==hc) hudEl.className=hc;}
  if(hudKeys){var ko=gameState==='COUNTDOWN'||gameState==='RACING'&&raceTime<9?'1':'0';if(hudKeys.style.opacity!==ko) hudKeys.style.opacity=ko;}
  if(!cockpitMode) drawDial();
  drawTyres();
  var tw=P.tireWear,cmp=COMPOUNDS[P.compound],dmg=P.damage;
  if(tireCmp&&tireCmp._v!==cmp.id){put(tireCmp,cmp.id);tireCmp.style.background=hex6(cmp.col);}
  put(tirePct,(tw*100|0)+'%');if(tirePct){var tcl=tw<0.25?'#FF5A70':'';if(tirePct._c!==tcl){tirePct._c=tcl;tirePct.style.color=tcl;}}
  if(dmgCar&&dmgCar._hv!==P._hv){dmgCar._hv=P._hv;var dv=P.dm;
    [dv.fl,dv.fr,dv.rw,dv.sl,dv.sr].forEach(function(x,i){var e=dmgCar.querySelector('[data-p="'+i+'"]');if(e) e.style.fill=x<0.02?'':'rgb('+Math.round(190+65*x)+','+Math.round(120-70*x)+','+Math.round(90-10*x)+')';});}
  if(hudBox){var bc='hud-box'+((tw<0.25||dmg>0.22)&&P.pitState==='NONE'&&P.lap<LAPS?' advise':'');if(hudBox.className!==bc) hudBox.className=bc;}
  var pe=document.getElementById('pit-ind');
  if(!pe&&overlay){pe=document.createElement('div');pe.id='pit-ind';pe.className='h-toast';pe.style.cssText='top:74px;display:none';overlay.appendChild(pe);}
  if(pe){
    var pt=P.dnf||gameState==='FINISHED'?'':P.pitState==='EXIT'&&P.pitS>=PIT_S_OUT?'Rejoining \u00B7 get ready to drive':P.pitState!=='NONE'?'Pit limiter on':P._pitArmed?'Pitting this lap for '+COMPOUNDS[P._pitCompound==null?P.compound:P._pitCompound].name.toLowerCase()+' tyres.  Change: 1 soft, 2 medium, 3 hard':'';
    put(pe,pt);var pd=pt?'block':'none';if(pe.style.display!==pd) pe.style.display=pd;
  }
  drawMinimap();
  updateStandings();
}

var mmB=null,mmBg=null;
function drawMinimap(){
  if(!minimapCtx) return;
  var W=500,H=380,x=minimapCtx,i;
  if(!mmB){
    var a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
    waypoints.forEach(function(w){a=Math.min(a,w.x);b=Math.max(b,w.x);c=Math.min(c,w.z);d=Math.max(d,w.z);});
    var s=Math.min((W-56)/(b-a),(H-56)/(d-c));mmB={s:s,ox:(W-(b-a)*s)/2-a*s,oz:(H-(d-c)*s)/2-c*s};
    mmBg=document.createElement('canvas');mmBg.width=W;mmBg.height=H;var g=mmBg.getContext('2d');g.lineJoin=g.lineCap='round';
    var path=function(pts,close){g.beginPath();pts.forEach(function(p,i){g[i?'lineTo':'moveTo'](p.x*mmB.s+mmB.ox,p.z*mmB.s+mmB.oz);});if(close)g.closePath();};
    path(pitPts);g.strokeStyle='rgba(8,9,14,0.55)';g.lineWidth=10;g.stroke();g.strokeStyle='rgba(200,206,220,0.75)';g.lineWidth=4;g.stroke();
    path(waypoints,true);g.strokeStyle='rgba(8,9,14,0.62)';g.lineWidth=24;g.stroke();g.strokeStyle='#F2EEE6';g.lineWidth=10;g.stroke();
    var t=trackAt(0),X=t.x*mmB.s+mmB.ox,Z=t.z*mmB.s+mmB.oz;g.strokeStyle='#FF3352';g.lineWidth=6;g.beginPath();g.moveTo(X-t.px*15,Z-t.pz*15);g.lineTo(X+t.px*15,Z+t.pz*15);g.stroke();
  }
  function px(v){return v*mmB.s+mmB.ox;}function pz(v){return v*mmB.s+mmB.oz;}
  x.clearRect(0,0,W,H);x.drawImage(mmBg,0,0);
  for(i=AI.length-1;i>=0;i--){var q=AI[i];if(q._recovered) continue;x.fillStyle=q.dnf?'#6A6F7A':hex6(AI_COLORS[i]);x.strokeStyle='#0A0B11';x.lineWidth=3;x.beginPath();x.arc(px(q.x),pz(q.z),8.5,0,6.3);x.fill();x.stroke();}
  x.save();x.translate(px(P.x),pz(P.z));x.rotate(Math.atan2(Math.cos(P.heading),Math.sin(P.heading)));
  x.beginPath();x.moveTo(19,0);x.lineTo(-13,12);x.lineTo(-7,0);x.lineTo(-13,-12);x.closePath();x.fillStyle='#FF3352';x.strokeStyle='#fff';x.lineWidth=3.5;x.lineJoin='round';x.fill();x.stroke();x.restore();
}
function showDnf(reason){
  if(dnfReasonEl) dnfReasonEl.textContent=reason||'mechanical failure';
  if(dnfOvl) dnfOvl.className='active';
}
function dnfToClassification(){
  if(P._dnfDone) return;
  P._dnfDone=true;
  if(dnfOvl) dnfOvl.className='';
  gameState='FINISHED';
  showPodium();
}
function showPodium(){
  var all=[{n:AI_NAMES[0],lap:P.lap,ti:P.tIdx,ft:P.finishTime,dnf:P.dnf,reason:P.dnfReason}];
  AI.forEach(function(ai,i){all.push({n:AI_NAMES[i+1],lap:ai.lap,ti:ai.tIdx,ft:ai.finishTime,dnf:ai.dnf,reason:ai.dnfReason});});
  all.sort(classifyCmp);
  var rows='',medals=['1ST','2ND','3RD','4TH','5TH','6TH','7TH','8TH','9TH','10TH',
    '11TH','12TH','13TH','14TH','15TH','16TH','17TH','18TH','19TH','20TH'];
  all.forEach(function(e,i){
    if(i>=10) return;
    var status=e.dnf
      ?'<span style="color:#D6203F;font-weight:700">DNF</span>'+(e.reason?' <span style="color:#6A7176;font-size:.72em">'+e.reason+'</span>':'')
      :e.ft<Infinity?(i===0?fmt(e.ft):'+'+(e.ft-all[0].ft).toFixed(1)+'s'):'LAP '+e.lap;
    var pos=e.dnf?'—':medals[i];
    rows+='<tr'+(i===0&&!e.dnf?' class="podium-p1"':'')+'><td>'+pos+'</td><td>'+e.n+'</td><td>'+status+'</td></tr>';
  });
  if(podiumTable) podiumTable.innerHTML=rows;
  if(podiumOvl) podiumOvl.className='active';
}

// Circuit selection — shown before tire select. Tokyo is the only built circuit; San
// Francisco and Monaco are presented as locked placeholders for future maps.
var GAME_MAPS=[
  {name:'TOKYO',sub:'JAPAN \u00B7 NIGHT STREET CIRCUIT',glyph:'\u6771\u4EAC',locked:false,tag:'AVAILABLE'},
  {name:'SAN FRANCISCO',sub:'USA \u00B7 COMING SOON',glyph:'SF',locked:true,tag:'&#128274; LOCKED'},
  {name:'MONACO',sub:'MONTE CARLO \u00B7 COMING SOON',glyph:'MC',locked:true,tag:'&#128274; LOCKED'}
];
function showMapSelect(onPick){
  var ov=document.getElementById('map-select'),cards=document.getElementById('ms-cards');
  if(!ov||!cards){onPick();return;}
  cards.innerHTML='';
  function choose(){
    ov.className='';document.removeEventListener('keydown',keyPick,true);
    onPick();
  }
  function keyPick(e){
    if(e.code==='Digit1'||e.code==='Enter'||e.code==='NumpadEnter'){e.preventDefault();e.stopPropagation();choose();}
  }
  GAME_MAPS.forEach(function(mp){
    var card=document.createElement('div');
    card.className='map-card'+(mp.locked?' locked':' sel');
    card.innerHTML=(mp.locked?'':'<span class="mc-key">[1]</span>')+
      '<div class="mc-thumb">'+mp.glyph+'</div>'+
      '<div class="mc-name">'+mp.name+'</div>'+
      '<div class="mc-sub">'+mp.sub+'</div>'+
      '<div class="mc-tag">'+mp.tag+'</div>';
    if(!mp.locked) card.addEventListener('click',choose);
    cards.appendChild(card);
  });
  gameState='SELECT';
  document.addEventListener('keydown',keyPick,true);
  ov.className='active';
}

function showLiverySelect(onPick){
  var ov=document.getElementById('livery-select'),cards=document.getElementById('lv-cards'),all=window.F1FX.LIVERIES,ids=Object.keys(all);
  if(!ov||!cards){onPick();return;}
  function choose(id){
    setLivery(id);
    ov.className='';document.removeEventListener('keydown',keyPick,true);
    onPick();
  }
  function keyPick(e){
    var id=e.code==='Enter'||e.code==='NumpadEnter'?rbLivery:ids[['Digit1','Digit2'].indexOf(e.code)];
    if(id){e.preventDefault();e.stopPropagation();choose(id);}
  }
  if(!cards.children.length) ids.forEach(function(id,i){
    var card=document.createElement('div');card.dataset.id=id;
    card.innerHTML='<span class="mc-key">['+(i+1)+']</span><div class="mc-thumb"></div>'+
      '<div class="mc-name">'+all[id].name+'</div><div class="mc-sub">'+all[id].sub+'</div>';
    if(window._f1Showcase) card.querySelector('.mc-thumb').appendChild(window._f1Showcase.still(id,636,340));
    cards.appendChild(card);
  });
  [].forEach.call(cards.children,function(card){
    card.className='map-card'+(card.dataset.id===rbLivery?' sel':'');
    card.onclick=function(){choose(card.dataset.id);};
  });
  gameState='SELECT';
  document.addEventListener('keydown',keyPick,true);
  ov.className='active';
}

function showTireSelect(onPick){
  var ov=document.getElementById('tire-select'),cards=document.getElementById('ts-cards');
  var wl=document.getElementById('ts-wlabel'),wn=document.getElementById('ts-wnote');
  if(!ov||!cards){onPick();return;}
  if(wl) wl.textContent=weather.label;
  if(wn) wn.textContent=weather.note;
  cards.innerHTML='';
  function choose(i){
    P.compound=i;P._pitCompound=null;
    if(playerGrp&&playerGrp.userData.setTyre)playerGrp.userData.setTyre(COMPOUNDS[i].col);
    ov.className='';document.removeEventListener('keydown',keyPick,true);
    onPick();
  }
  function keyPick(e){
    var i=e.code==='Digit1'?0:e.code==='Digit2'?1:e.code==='Digit3'?2:-1;
    if(i>=0){e.preventDefault();e.stopPropagation();choose(i);}
  }
  COMPOUNDS.forEach(function(c,i){
    var hex='#'+c.col.toString(16).padStart(6,'0');
    var card=document.createElement('div');card.className='tire-card'+(i===weather.best?' rec':'');
    card.innerHTML='<span class="tc-key">['+(i+1)+']</span>'+
      '<div class="tc-disc" style="border-color:'+hex+';color:'+(i===2?'#222':'#0a0a0a')+';background:'+hex+'">'+c.id+'</div>'+
      '<div class="tc-name" style="color:'+hex+'">'+c.name+'</div>'+
      '<div class="tc-desc">'+c.desc+'</div>'+
      '<div class="tc-rec">RECOMMENDED</div>';
    card.addEventListener('click',function(){choose(i);});
    cards.appendChild(card);
  });
  gameState='SELECT';
  document.addEventListener('keydown',keyPick,true);
  ov.className='active';
}

function openGame(){
  if(!overlay) return;
  ensureWorld();
  overlay.className='active';
  gameCanvas.focus();requestAnimationFrame(resizeCam);
  _initAudio();
  initRace();
  if(!animRunning){animRunning=true;requestAnimationFrame(loop);}
  showMapSelect(function(){showLiverySelect(function(){showTireSelect(startCountdown);});});
}

function closeGame(){
  overlay.className='';
  if(podiumOvl) podiumOvl.className='';
  if(dnfOvl) dnfOvl.className='';
  if(pauseOvl) pauseOvl.className='';
  var tsOv=document.getElementById('tire-select');if(tsOv) tsOv.className='';
  var msOv=document.getElementById('map-select');if(msOv) msOv.className='';
  var lvOv=document.getElementById('livery-select');if(lvOv) lvOv.className='';
  if(lightsBarEl) lightsBarEl.className='';
  if(gridMsgEl) gridMsgEl.className='';
  _stopAudio();
  _radioT=0;if(_radioEl) _radioEl.style.opacity=0;
  gameState='IDLE';paused=false;animRunning=false;
}

(function(){
  var sc=document.getElementById('f1car');
  if(sc){
    sc.style.cursor='pointer';
    sc.addEventListener('click',function(){if(gameState==='IDLE') openGame();});
  }
  var v=document.querySelector('.car-viewer');
  if(v){
    v.style.position='relative';
    var hint=document.createElement('button');
    hint.className='race-cta';
    hint.innerHTML='<span class="tri"></span>START RACE';
    hint.addEventListener('click',function(){if(gameState==='IDLE') openGame();});
    v.appendChild(hint);
    var note=document.createElement('div');note.className='race-note';note.textContent='Game mode is desktop only';v.appendChild(note);
  }
})();

if(podiumClose) podiumClose.addEventListener('click',closeGame);
if(hudClose) hudClose.addEventListener('click',closeGame);
if(dnfClassify) dnfClassify.addEventListener('click',dnfToClassification);

var prevTs=0;
function loop(ts){
  if(!animRunning) return;
  requestAnimationFrame(loop);
  if(paused) return;
  var rawMs=ts-prevTs,dt=Math.min(rawMs/1000,0.05);prevTs=ts;
  if(dt<=0) return;
  if(gameState==='RACING') raceTime+=dt;
  // Shared light timing: FIA rain-light blink in the wet + a subtle neon hum on brake glow.
  var tNow=ts*0.001;
  // Brake lights are steady when lit (like the real cars); only the centre rain light
  // blinks, FIA-style, in the wet. No global flicker — it read as a strobe.
  var rainBlink=(weather.id==='WET')&&(Math.sin(tNow*22)>0.2);
  updatePlayer(dt);
  AI.forEach(function(ai){updateAI(ai,dt);});
  resolveCollisions();
  updatePits(dt);
  updateSafetyCar(dt);
  if(playerGrp){
    playerGrp.visible=true;
    if(playerGrp.userData.helmet) playerGrp.userData.helmet.visible=!cockpitMode;
    if(playerGrp.userData.halo) playerGrp.userData.halo.visible=!cockpitMode;
    if(cockpitWheel) cockpitWheel.visible=cockpitMode;
    playerGrp.position.set(P.x,P.y+RIDE_H+(P.pitLift||0),P.z);playerGrp.rotation.y=P.heading-Math.PI/2;
    wheelSync(playerGrp,P,dt);carBody(playerGrp,P,dt,P.brk,P._ax,P._ay);
    applyDamageVisual(playerGrp,P);
    if(P.damage>0.5&&!P.dnf&&Math.random()<0.35) damageSmoke(P);DEBRIS.update(dt);
    if(playerGrp.userData.tailMat){var _tm=playerGrp.userData.tailMat,_tt=P.brk?3.4:(rainBlink?3.0:0.7);_tm.emissiveIntensity+=(_tt-_tm.emissiveIntensity)*0.45;}
    if(playerGrp.userData.tailMat2){var _tm2=playerGrp.userData.tailMat2,_tt2=P.brk?3.1:0.7;_tm2.emissiveIntensity+=(_tt2-_tm2.emissiveIntensity)*0.45;}
    if(playerGrp.userData.drsMat) playerGrp.userData.drsMat.emissiveIntensity=P.drs?2.2:0.0;
    if(playerGrp.userData.brakeGlow){var pbg=(P.brk&&P.speed>6)?Math.min(1.0,0.55+0.45*P.speed/MAX_SPD):0;
      playerGrp.userData.brakeGlow.forEach(function(o){var tg=pbg*o.k;if(!pbg&&o.rain&&rainBlink)tg=0.5*o.k;o.m.opacity+=(tg-o.m.opacity)*0.4;});}
  }
  AI.forEach(function(ai,i){
    if(ai._recovered) return;
    if(aiGrps[i]){aiGrps[i].position.set(ai.x,ai.y+RIDE_H+(ai.pitLift||0),ai.z);aiGrps[i].rotation.y=ai.heading-Math.PI/2;
      wheelSync(aiGrps[i],ai,dt);carLod(aiGrps[i]);
      var _aax=(ai.speed-(ai._pv==null?ai.speed:ai._pv))/dt;ai._pv=ai.speed;carBody(aiGrps[i],ai,dt,ai._braking,_aax,(aiGrps[i].userData._svis||0)*ai.speed*ai.speed/3.24);
      applyDamageVisual(aiGrps[i],ai);
      var _dc=aiGrps[i].userData.decals;if(_dc){var _ddx=ai.x-gameCam.position.x,_ddz=ai.z-gameCam.position.z;_dc.visible=(_ddx*_ddx+_ddz*_ddz)<3600;}
      if(ai.damage>0.5&&!ai.dnf&&Math.random()<0.3) damageSmoke(ai);
      if(aiGrps[i].userData.tailMat){var _am=aiGrps[i].userData.tailMat,_at=ai._braking?3.4:(rainBlink?3.0:0.7);_am.emissiveIntensity+=(_at-_am.emissiveIntensity)*0.45;}
      if(aiGrps[i].userData.tailMat2){var _am2=aiGrps[i].userData.tailMat2,_at2=ai._braking?3.1:0.7;_am2.emissiveIntensity+=(_at2-_am2.emissiveIntensity)*0.45;}
      if(aiGrps[i].userData.brakeGlow){var abg=(ai._braking&&ai.speed>6)?0.95:0;
        aiGrps[i].userData.brakeGlow.forEach(function(o){var tg=abg*o.k;if(!abg&&o.rain&&rainBlink)tg=0.5*o.k;o.m.opacity+=(tg-o.m.opacity)*0.35;});}}
    if(aiLabels[i]){placeLabel(aiLabels[i],ai);}
  });
  SMOKE.update(dt);
  SPARKS.update(dt);
  FLASH.update(dt);
  FIREWORKS.update(dt);
  WEATHER.update(dt,gameCam.position);
  var _t=(typeof performance!=='undefined'&&performance.now)?performance.now()*0.001:Date.now()*0.001;
  crowdBoost=Math.max(0,crowdBoost-dt*0.4);
  folkU.uT.value=_t%3600;folkU.uX.value=crowdBoost;folkU.uP.value.set(P.x,0,P.z);
  if(fanBody) _updateFolk(fanWalk,fanBody,_t,dt);
  if(staffBody) _updateFolk(staffWalk,staffBody,_t,dt);
  for(var _ff=0;_ff<fanFlags.length;_ff++){var _g=fanFlags[_ff];
    _g.flag.rotation.z=Math.sin(_t*3.2+_g.ph)*0.3;
    _g.flag.rotation.y=_g.ry+Math.sin(_t*2.1+_g.ph)*0.25;}
  flagTimer=Math.max(0,flagTimer-dt);
  if(flagTimer<=0&&(flagState==='green'||flagState==='yellow')) flagState='none';
  var _fcol=FLAG_COLORS[flagState]||0x222222,_fshow=(flagState!=='none');
  for(var _mi=0;_mi<marshals.length;_mi++){var _m=marshals[_mi];
    _m.flag.visible=_fshow;
    if(!_fshow) continue;
    if(flagState==='chequered'){if(_m.mat.map!==chequerTexture){_m.mat.map=chequerTexture;_m.mat.color.set(0xffffff);_m.mat.emissive.set(0x000000);_m.mat.needsUpdate=true;}}
    else if(_m.mat.map!==null||_m.mat.color.getHex()!==_fcol){_m.mat.map=null;_m.mat.color.set(_fcol);_m.mat.emissive.set(_fcol);_m.mat.emissiveIntensity=0.35;_m.mat.needsUpdate=true;}
    _m.flag.rotation.z=Math.sin(_t*7+_m.ph)*0.55;
    _m.flag.rotation.y=Math.sin(_t*5+_m.ph)*0.35;
  }
  for(var _si=0;_si<skyObjs.length;_si++){var _s=skyObjs[_si];
    if(_s.kind==='heli'){
      _s.ang+=_s.speed*dt;
      _s.grp.position.set(_s.cx+Math.cos(_s.ang)*_s.radius,_s.height,_s.cz+Math.sin(_s.ang)*_s.radius);
      _s.grp.rotation.y=-_s.ang+Math.PI;_s.grp.rotation.z=0.18;
      if(_s.rotor) _s.rotor.rotation.y+=dt*30;
      if(_s.trotor) _s.trotor.rotation.x+=dt*40;
      if(_s.nav) _s.nav.visible=(Math.sin(_t*4)>0);
    } else if(_s.kind==='blimp'){
      _s.grp.position.x+=_s.vx*dt;if(_s.grp.position.x>_s.xmax) _s.grp.position.x=_s.xmin;
      _s.grp.rotation.y=Math.sin(_t*0.05)*0.1;
    }
  }
  CITY.update(dt,_t);
  updateCamera(dt);
  updateHUD();
  updateRadio(dt);
  updateCockpitWheel(dt);
  _tickAudio();
  if(skyDome) skyDome.position.copy(gameCam.position);
  followSun();cullNear();
  tuneQuality(rawMs);   // before drawing: a resize clears the canvas
  renderFrame();
}

// Headless QA hook: the game lives in this strict-mode IIFE, so automated tests (Playwright)
// can't reach its state directly. Read-only snapshot accessor — not used by the game itself.
window._qaGame=function(){
  return {state:gameState,raceTime:raceTime,
    player:{damage:P.damage,dnf:P.dnf,lap:P.lap,x:P.x,z:P.z},
    ai:AI.map(function(a){return {damage:a.damage,dnf:a.dnf,reason:a.dnfReason,lap:a.lap,speed:a.speed};})};
};

})();
