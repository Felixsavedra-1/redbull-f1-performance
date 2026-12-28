window.F1FX=(function(){
  if(typeof THREE==='undefined') return null;
  var CACHE={},_carbon=null,_carbonN=null,_paintN=null,_rubber=null;
  function cvs(w,h){var c=document.createElement('canvas');c.width=w;c.height=h||w;return c;}
  function hex(n){return '#'+('000000'+((n>>>0)&0xffffff).toString(16)).slice(-6);}
  function rgbOf(n){return {r:(n>>16)&255,g:(n>>8)&255,b:n&255};}
  function lerp(a,b,t){return a+(b-a)*t;}
  function shade(n,f){var c=rgbOf(n),k=function(v){return Math.max(0,Math.min(255,v*f|0));};return 'rgb('+k(c.r)+','+k(c.g)+','+k(c.b)+')';}
  function inkOn(n){var c=rgbOf(n);return (0.299*c.r+0.587*c.g+0.114*c.b)>140?'#0a0a0d':'#f4f4f6';}

  function carbon(){
    if(_carbon) return _carbon;
    var s=256,c=cvs(s),x=c.getContext('2d'),cell=10;
    x.fillStyle='#0b0b0e';x.fillRect(0,0,s,s);
    for(var yy=0;yy<s;yy+=cell)for(var xx=0;xx<s;xx+=cell){
      var over=((((xx/cell)|0)+((yy/cell)|0))&1)===0,g=x.createLinearGradient(xx,yy,xx+cell,yy+cell);
      if(over){g.addColorStop(0,'#2c2c34');g.addColorStop(0.5,'#141418');g.addColorStop(1,'#0a0a0d');}
      else{g.addColorStop(0,'#0a0a0d');g.addColorStop(0.5,'#141418');g.addColorStop(1,'#2c2c34');}
      x.fillStyle=g;x.fillRect(xx,yy,cell,cell);
    }
    x.globalAlpha=0.05;for(var i=0;i<1600;i++){x.fillStyle=(i&1)?'#ffffff':'#000000';x.fillRect(Math.random()*s,Math.random()*s,1,1);}x.globalAlpha=1;
    var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,4);if('anisotropy' in t)t.anisotropy=4;
    _carbon=t;return t;
  }
  function carbonNormal(){
    if(_carbonN) return _carbonN;
    var s=256,c=cvs(s),x=c.getContext('2d'),cell=10;
    x.fillStyle='#8080ff';x.fillRect(0,0,s,s);
    for(var yy=0;yy<s;yy+=cell)for(var xx=0;xx<s;xx+=cell){
      var over=((((xx/cell)|0)+((yy/cell)|0))&1)===0;
      var g=over?x.createLinearGradient(xx,yy,xx+cell,yy):x.createLinearGradient(xx,yy,xx,yy+cell);
      g.addColorStop(0,'#9aa0ff');g.addColorStop(0.5,'#8080ff');g.addColorStop(1,'#5e64ff');
      x.fillStyle=g;x.fillRect(xx,yy,cell,cell);
    }
    var t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,4);
    _carbonN=t;return t;
  }
  function paintNormal(){
    if(_paintN) return _paintN;
    var s=256,c=cvs(s),x=c.getContext('2d');
    x.fillStyle='#8080ff';x.fillRect(0,0,s,s);
    for(var i=0;i<16000;i++){var v=120+(Math.random()*18|0);x.fillStyle='rgba('+v+','+v+',255,0.5)';x.fillRect(Math.random()*s,Math.random()*s,1,1);}
    var t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(8,8);
    _paintN=t;return t;
  }

  function liveryFlank(bodyHex,accentHex){
    var k='F'+bodyHex+'_'+accentHex;if(CACHE[k]) return CACHE[k];
    // Sponsor flank: individual brand marks (colours, weights, badge chips) drawn over the
    // body paint. 2048px wide so the lettering stays crisp in the studio orbit and chase cam.
    var W=2048,H=512,c=cvs(W,H),x=c.getContext('2d'),acc=hex(accentHex),ink=inkOn(bodyHex);
    x.clearRect(0,0,W,H);
    function rr(x0,y0,w2,h2,r2){x.beginPath();x.moveTo(x0+r2,y0);x.arcTo(x0+w2,y0,x0+w2,y0+h2,r2);x.arcTo(x0+w2,y0+h2,x0,y0+h2,r2);x.arcTo(x0,y0+h2,x0,y0,r2);x.arcTo(x0,y0,x0+w2,y0,r2);x.closePath();}
    function spaced(txt,x0,y0,ls){var sx=x0;for(var i=0;i<txt.length;i++){x.fillText(txt[i],sx,y0);sx+=x.measureText(txt[i]).width+ls;}return sx-ls;}
    x.textBaseline='middle';x.textAlign='left';
    x.fillStyle=acc;x.beginPath();x.moveTo(0,H*0.64);x.bezierCurveTo(W*0.30,H*0.585,W*0.70,H*0.515,W,H*0.49);x.lineTo(W,H*0.80);x.bezierCurveTo(W*0.70,H*0.825,W*0.30,H*0.885,0,H*0.93);x.closePath();x.fill();
    x.strokeStyle='rgba(255,255,255,0.8)';x.lineWidth=5;x.beginPath();x.moveTo(0,H*0.64);x.bezierCurveTo(W*0.30,H*0.585,W*0.70,H*0.515,W,H*0.49);x.stroke();
    x.fillStyle='rgba(10,10,14,0.92)';x.fillRect(0,H*0.93,W,H*0.07);
    x.fillStyle='#ffffff';x.font='italic 900 '+(H*0.155|0)+'px Arial,Helvetica,sans-serif';
    x.fillText('Red Bull Racing',W*0.045,H*0.775);
    x.font='900 '+(H*0.115|0)+'px Arial,Helvetica,sans-serif';x.fillText('BYBIT',W*0.60,H*0.685);
    x.font='italic 900 '+(H*0.115|0)+'px Arial,Helvetica,sans-serif';x.fillText('VISA',W*0.82,H*0.66);
    x.fillStyle=ink;x.font='900 '+(H*0.21|0)+'px Arial,Helvetica,sans-serif';
    var oEnd=spaced('ORACLE',W*0.035,H*0.255,H*0.045);
    x.fillStyle=acc;x.fillRect(W*0.035,H*0.405,oEnd-W*0.035,H*0.022);
    // partner badge chips: white plates keep the small marks readable, like real decals
    var chips=[
      function(){x.textAlign='left';x.fillStyle='#0058A8';x.font='italic 900 70px Arial,Helvetica,sans-serif';var mw=x.measureText('Mobil').width;x.fillText('Mobil',-(mw+58)*0.5,4);x.fillStyle='#EE3124';x.font='900 104px Arial,Helvetica,sans-serif';x.fillText('1',-(mw+58)*0.5+mw+12,-2);},
      function(){x.textAlign='center';x.fillStyle='#CC0000';x.font='900 62px Arial,Helvetica,sans-serif';x.fillText('HONDA',0,16);x.fillRect(-104,-52,208,10);},
      function(){x.textAlign='center';x.fillStyle='#E20613';rr(-138,-38,82,72,10);x.fill();x.fillStyle='#ffffff';x.font='900 42px Arial,Helvetica,sans-serif';x.fillText('TAG',-97,-1);x.fillStyle='#16161c';x.font='900 54px Arial,Helvetica,sans-serif';x.textAlign='left';x.fillText('HEUER',-40,-1);},
      function(){x.textAlign='center';x.fillStyle='#16161c';x.font='900 64px Arial,Helvetica,sans-serif';x.fillText('PIRELLI',0,-8);x.fillStyle='#FCD700';x.fillRect(-118,36,236,14);}
    ];
    for(var ci=0;ci<4;ci++){
      var cx0=W*0.355+ci*W*0.162,cw2=W*0.150,cy0=H*0.07,ch2=H*0.345;
      x.save();
      x.fillStyle='rgba(244,244,247,0.97)';rr(cx0,cy0,cw2,ch2,18);x.fill();
      x.strokeStyle='rgba(0,0,0,0.25)';x.lineWidth=3;rr(cx0,cy0,cw2,ch2,18);x.stroke();
      x.translate(cx0+cw2*0.5,cy0+ch2*0.5);chips[ci]();
      x.restore();
    }
    var t=new THREE.CanvasTexture(c);if('anisotropy' in t)t.anisotropy=8;CACHE[k]=t;return t;
  }
  function roundel(num,bgHex,fgHex){
    var k='R'+num+'_'+bgHex+'_'+fgHex;if(CACHE[k]) return CACHE[k];
    var s=512,c=cvs(s),x=c.getContext('2d');x.clearRect(0,0,s,s);
    x.fillStyle='rgba(0,0,0,0.35)';x.beginPath();x.arc(s/2,s/2+s*0.012,s*0.465,0,6.283);x.fill();
    x.fillStyle=hex(bgHex);x.beginPath();x.arc(s/2,s/2,s*0.46,0,6.283);x.fill();
    var gl=x.createLinearGradient(0,s*0.06,0,s*0.96);gl.addColorStop(0,'rgba(255,255,255,0.28)');gl.addColorStop(0.45,'rgba(255,255,255,0.04)');gl.addColorStop(1,'rgba(0,0,0,0.26)');
    x.fillStyle=gl;x.beginPath();x.arc(s/2,s/2,s*0.46,0,6.283);x.fill();
    x.lineWidth=s*0.045;x.strokeStyle=hex(fgHex);x.beginPath();x.arc(s/2,s/2,s*0.432,0,6.283);x.stroke();
    x.lineWidth=s*0.012;x.strokeStyle='rgba(0,0,0,0.45)';x.beginPath();x.arc(s/2,s/2,s*0.462,0,6.283);x.stroke();
    x.fillStyle=hex(fgHex);x.font='italic 900 '+(s*0.56|0)+'px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';
    x.shadowColor='rgba(0,0,0,0.5)';x.shadowBlur=s*0.02;x.shadowOffsetY=s*0.008;
    x.fillText(''+num,s/2,s*0.55);
    x.shadowColor='transparent';x.shadowBlur=0;x.shadowOffsetY=0;
    var t=new THREE.CanvasTexture(c);if('anisotropy' in t)t.anisotropy=8;CACHE[k]=t;return t;
  }
  function liveryFin(bodyHex,accentHex){
    var k='N'+bodyHex+'_'+accentHex;if(CACHE[k]) return CACHE[k];
    // Transparent ORACLE wordmark with an accent rule — decaled onto the shark fin and the
    // rear-wing endplates.
    var W=1024,H=256,c=cvs(W,H),x=c.getContext('2d'),acc=hex(accentHex),ink=inkOn(bodyHex);
    x.clearRect(0,0,W,H);
    x.fillStyle=ink;x.font='900 150px Arial,Helvetica,sans-serif';x.textBaseline='middle';x.textAlign='left';
    var sx=30,txt='ORACLE';
    for(var i=0;i<txt.length;i++){x.fillText(txt[i],sx,H*0.42);sx+=x.measureText(txt[i]).width+22;}
    x.fillStyle=acc;x.fillRect(30,H*0.78,sx-52,14);
    var t=new THREE.CanvasTexture(c);if('anisotropy' in t)t.anisotropy=8;CACHE[k]=t;return t;
  }
  function tyre(colHex){
    var k='T'+colHex;if(CACHE[k]) return CACHE[k];
    // Pirelli-style sidewall at 1024px: compound-colour PIRELLI wordmarks + P ZERO marks
    // (real C-compound styling — the colour lives in the lettering, not a painted hoop),
    // mould rings, radial striations and a moulding barcode.
    var s=1024,c=cvs(s),x=c.getContext('2d'),cx=s/2,col=hex(colHex);
    x.fillStyle='#1d1d20';x.beginPath();x.arc(cx,cx,s*0.5,0,6.283);x.fill();
    var rg=x.createRadialGradient(cx,cx,s*0.28,cx,cx,s*0.5);
    rg.addColorStop(0,'rgba(56,56,62,0.32)');rg.addColorStop(0.7,'rgba(22,22,26,0.3)');rg.addColorStop(1,'rgba(10,10,12,0.55)');
    x.fillStyle=rg;x.beginPath();x.arc(cx,cx,s*0.5,0,6.283);x.fill();
    x.strokeStyle='rgba(255,255,255,0.025)';x.lineWidth=1.5;
    for(var st=0;st<150;st++){var a0=(st+0.13)/150*6.283;x.beginPath();x.moveTo(cx+Math.cos(a0)*s*0.352,cx+Math.sin(a0)*s*0.352);x.lineTo(cx+Math.cos(a0)*s*0.495,cx+Math.sin(a0)*s*0.495);x.stroke();}
    x.strokeStyle='rgba(0,0,0,0.55)';x.lineWidth=3;
    [0.350,0.458,0.490].forEach(function(rr2){x.beginPath();x.arc(cx,cx,s*rr2,0,6.283);x.stroke();});
    x.strokeStyle='rgba(150,150,158,0.10)';x.lineWidth=4;x.beginPath();x.arc(cx,cx,s*0.468,0,6.283);x.stroke();
    var R=s*0.424;
    x.strokeStyle=col;x.lineWidth=s*0.013;x.lineCap='round';for(var ar=0;ar<4;ar++){var am=(ar/4+0.125)*6.283;[[-0.62,-0.24],[0.24,0.62]].forEach(function(q){x.beginPath();x.arc(cx,cx,s*0.446,am+q[0]*0.62,am+q[1]*0.62);x.stroke();});}
    function side(txt,a,font,fill){x.save();x.translate(cx+Math.cos(a)*R,cx+Math.sin(a)*R);x.rotate(a+1.5708);x.font=font;x.fillStyle=fill;x.textAlign='center';x.textBaseline='middle';x.fillText(txt,0,0);x.restore();}
    for(var i=0;i<4;i++){
      side('PIRELLI',(i/4)*6.283,'italic 900 '+(s*0.066|0)+'px Arial,Helvetica,sans-serif',col);
      side('P ZERO',(i/4+0.125)*6.283,'700 '+(s*0.038|0)+'px Arial,Helvetica,sans-serif','#d8d8de');
    }
    x.save();x.translate(cx,cx);x.rotate(0.32);x.fillStyle='rgba(235,235,240,0.85)';
    for(var bc=0;bc<14;bc++){x.fillRect(R-10,-58+bc*3.4,((bc*7)%3)?2:5,2.2);}
    x.restore();
    // scuffed, dusty rubber: the letters are printed on and wear with it
    for(var sc=0;sc<2600;sc++){var sa=Math.random()*6.283,sr2=s*(0.345+Math.random()*0.15),sl=0.01+Math.random()*0.05;
      x.strokeStyle=Math.random()<0.6?'rgba(18,18,20,0.13)':'rgba(140,130,122,0.07)';x.lineWidth=0.6+Math.random()*0.9;x.beginPath();x.arc(cx,cx,sr2,sa,sa+sl);x.stroke();}
    x.globalCompositeOperation='destination-out';x.beginPath();x.arc(cx,cx,s*0.338,0,6.283);x.fill();x.globalCompositeOperation='source-over';
    var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;CACHE[k]=t;return t;
  }
  // Slick rubber for the tyre lathe: u wraps round, v runs across the profile (0.24-0.76 is tread).
  // Scrubbed centre, fine graining across the tread, picked-up marbles on the shoulders.
  function rubber(){
    if(_rubber) return _rubber;
    var W=1024,H=256,c=cvs(W,H),b=cvs(W,H),x=c.getContext('2d'),y=b.getContext('2d'),i,g;
    x.fillStyle='#2b2a2c';x.fillRect(0,0,W,H);y.fillStyle='#808080';y.fillRect(0,0,W,H);
    g=x.createLinearGradient(0,0,0,H);[[0,'#1a1a1c'],[0.20,'#1c1c1e'],[0.27,'#3a383a'],[0.34,'#2e2d2f'],[0.5,'#353335'],[0.66,'#2e2d2f'],[0.73,'#3a383a'],[0.80,'#1c1c1e'],[1,'#1a1a1c']].forEach(function(q){g.addColorStop(q[0],q[1]);});
    x.fillStyle=g;x.fillRect(0,0,W,H);
    for(i=0;i<9000;i++){var a=Math.random()*W,e=H*(0.24+Math.random()*0.52),v=Math.random(),w=1+Math.random()*1.5,l=2+Math.random()*4;
      x.fillStyle=v<0.5?'rgba(12,12,13,0.32)':'rgba(96,92,92,0.20)';x.fillRect(a,e,w,l);y.fillStyle=v<0.5?'rgba(60,60,60,0.40)':'rgba(190,190,190,0.32)';y.fillRect(a,e,w,l);}
    for(i=0;i<420;i++){var s0=Math.random()<0.5?0.22+Math.random()*0.07:0.71+Math.random()*0.07,r=0.8+Math.random()*2.4,mx=Math.random()*W;
      x.fillStyle='rgba(16,15,16,0.85)';x.beginPath();x.ellipse(mx,H*s0,r*1.7,r,Math.random()*3,0,6.283);x.fill();y.fillStyle='rgba(235,235,235,0.75)';y.beginPath();y.ellipse(mx,H*s0,r*1.7,r,0,0,6.283);y.fill();}
    for(i=0;i<46;i++){x.fillStyle='rgba(110,104,100,0.10)';x.fillRect(Math.random()*W,H*(0.30+Math.random()*0.4),60+Math.random()*180,1+Math.random()*2);}
    function T(cv){var t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,1);t.anisotropy=8;return t;}
    _rubber={map:srgb(T(c)),bump:T(b)};return _rubber;
  }
  // Raised lettering and mould rings of the sidewall.
  var _sideB=null;
  function sidewallBump(){
    if(_sideB) return _sideB;
    var s=1024,c=cvs(s),x=c.getContext('2d'),m=s/2,R=s*0.424;x.fillStyle='#606060';x.fillRect(0,0,s,s);
    for(var i=0;i<180;i++){var a=i/180*6.283;x.strokeStyle=i%2?'#6a6a6a':'#565656';x.lineWidth=2;x.beginPath();x.moveTo(m+Math.cos(a)*s*0.455,m+Math.sin(a)*s*0.455);x.lineTo(m+Math.cos(a)*s*0.495,m+Math.sin(a)*s*0.495);x.stroke();}
    [[0.350,6,'#b0b0b0'],[0.372,3,'#303030'],[0.455,4,'#a0a0a0'],[0.488,5,'#303030']].forEach(function(q){x.strokeStyle=q[2];x.lineWidth=q[1];x.beginPath();x.arc(m,m,s*q[0],0,6.283);x.stroke();});
    x.fillStyle='#e0e0e0';x.textAlign='center';x.textBaseline='middle';
    for(i=0;i<8;i++){x.save();var b=i/8*6.283;x.translate(m+Math.cos(b)*R,m+Math.sin(b)*R);x.rotate(b+1.5708);x.font=i%2?'700 38px Arial,Helvetica,sans-serif':'italic 900 67px Arial,Helvetica,sans-serif';x.fillText(i%2?'P ZERO':'PIRELLI',0,0);x.restore();}
    _sideB=new THREE.CanvasTexture(c);_sideB.anisotropy=8;return _sideB;
  }
  function rimFace(accentHex){
    var k='W'+accentHex;if(CACHE[k]) return CACHE[k];
    // 2022+ flush aero wheel cover: satin carbon disc, faint dish shading, team-accent ring,
    // a few vent slots round the centre-lock nut, machined rim lip.
    var s=512,c=cvs(s),x=c.getContext('2d'),cx=s/2,acc=hex(accentHex);
    var d=x.createRadialGradient(cx*0.8,cx*0.75,s*0.05,cx,cx,s*0.5);
    d.addColorStop(0,'#565a63');d.addColorStop(0.6,'#33363c');d.addColorStop(1,'#1c1e22');
    x.fillStyle=d;x.beginPath();x.arc(cx,cx,s*0.5,0,6.283);x.fill();
    x.globalAlpha=0.07;for(var yy=0;yy<s;yy+=6)for(var xx=0;xx<s;xx+=6){if(((xx+yy)/6)&1){x.fillStyle='#ffffff';x.fillRect(xx,yy,6,3);}}x.globalAlpha=1;
    for(var br=0;br<520;br++){var ba=Math.random()*6.283,bR=s*(0.13+Math.random()*0.33);x.strokeStyle=Math.random()<0.5?'rgba(255,255,255,0.035)':'rgba(0,0,0,0.07)';x.lineWidth=1;x.beginPath();x.arc(cx,cx,bR,ba,ba+0.3+Math.random());x.stroke();}
    var lip=x.createLinearGradient(0,0,s,s);['#d5dae2','#6a707a','#c2c8d0','#4d525b','#d5dae2'].forEach(function(q,i){lip.addColorStop(i/4,q);});
    x.strokeStyle=lip;x.lineWidth=s*0.026;x.beginPath();x.arc(cx,cx,s*0.485,0,6.283);x.stroke();
    x.strokeStyle='rgba(0,0,0,0.8)';x.lineWidth=s*0.008;x.beginPath();x.arc(cx,cx,s*0.466,0,6.283);x.stroke();
    for(br=0;br<18;br++){var bb=br/18*6.283;x.fillStyle='#14151a';x.beginPath();x.arc(cx+Math.cos(bb)*s*0.442,cx+Math.sin(bb)*s*0.442,4.4,0,6.283);x.fill();x.fillStyle='#a4aab4';x.beginPath();x.arc(cx+Math.cos(bb)*s*0.442-0.6,cx+Math.sin(bb)*s*0.442-0.6,2.5,0,6.283);x.fill();}
    x.strokeStyle=acc;x.lineWidth=s*0.022;x.beginPath();x.arc(cx,cx,s*0.40,0,6.283);x.stroke();
    for(var i=0;i<6;i++){x.save();x.translate(cx,cx);x.rotate(i/6*6.283);x.fillStyle='#030304';
      x.beginPath();x.ellipse(0,-s*0.22,s*0.022,s*0.06,0,0,6.283);x.fill();x.restore();}
    x.lineCap='round';for(i=0;i<12;i++){var a1=i/12*6.283;x.strokeStyle='rgba(255,255,255,0.10)';x.lineWidth=5;x.beginPath();x.moveTo(cx+Math.cos(a1)*s*0.31,cx+Math.sin(a1)*s*0.31);x.lineTo(cx+Math.cos(a1+0.10)*s*0.385,cx+Math.sin(a1+0.10)*s*0.385);x.stroke();}
    var dust=x.createRadialGradient(cx,cx,s*0.14,cx,cx,s*0.44);dust.addColorStop(0,'rgba(54,42,34,0.40)');dust.addColorStop(1,'rgba(54,42,34,0)');x.fillStyle=dust;x.beginPath();x.arc(cx,cx,s*0.44,0,6.283);x.fill();
    var hub=x.createRadialGradient(cx,cx,2,cx,cx,s*0.12);hub.addColorStop(0,'#5a5f69');hub.addColorStop(1,'#202227');
    x.fillStyle=hub;x.beginPath();x.arc(cx,cx,s*0.12,0,6.283);x.fill();
    var t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;CACHE[k]=t;return t;
  }


  var _glow=null;
  function ventGlow(){
    if(_glow) return _glow;var s=256,c=cvs(s),x=c.getContext('2d'),cx=s/2;x.fillStyle='#000';x.fillRect(0,0,s,s);
    for(var i=0;i<6;i++){x.save();x.translate(cx,cx);x.rotate(i/6*6.283);var g=x.createRadialGradient(0,-s*0.22,1,0,-s*0.22,s*0.08);g.addColorStop(0,'#ffb060');g.addColorStop(0.5,'#ff4a10');g.addColorStop(1,'rgba(120,10,0,0)');x.fillStyle=g;x.beginPath();x.ellipse(0,-s*0.22,s*0.030,s*0.07,0,0,6.283);x.fill();x.restore();}
    _glow=srgb(new THREE.CanvasTexture(c));return _glow;
  }
  function roundedBox(w,h,d,r,seg){
    r=Math.min(r,w/2-0.001,h/2-0.001);seg=seg||1;
    var sh=new THREE.Shape(),hw=w/2,hh=h/2;
    sh.moveTo(-hw+r,-hh);sh.lineTo(hw-r,-hh);sh.quadraticCurveTo(hw,-hh,hw,-hh+r);
    sh.lineTo(hw,hh-r);sh.quadraticCurveTo(hw,hh,hw-r,hh);
    sh.lineTo(-hw+r,hh);sh.quadraticCurveTo(-hw,hh,-hw,hh-r);
    sh.lineTo(-hw,-hh+r);sh.quadraticCurveTo(-hw,-hh,-hw+r,-hh);
    var bev=Math.min(r*0.6,d*0.45);
    var geo=new THREE.ExtrudeGeometry(sh,{depth:d-bev*2,bevelEnabled:true,bevelThickness:bev,bevelSize:bev,bevelSegments:seg,steps:1});
    geo.translate(0,0,-(d-bev*2)/2);geo.computeVertexNormals();
    return geo;
  }

  // Canvas colour maps are authored in sRGB; tag them so the sRGB output pass doesn't wash
  // them out (that was the pink-red / pale-navy look). Material hex colours go through lin().
  function srgb(t){t.encoding=THREE.sRGBEncoding;return t;}
  function lin(h){return new THREE.Color(h).convertSRGBToLinear();}

  // Simplified charging bull (faces +x, ~100x56 box, y down) for the Red Bull marks.
  function bull(x){
    x.beginPath();x.moveTo(10,16);x.bezierCurveTo(25,6,45,4,58,6);x.bezierCurveTo(66,8,72,12,78,18);
    x.lineTo(92,30);x.lineTo(97,40);x.lineTo(88,43);x.lineTo(80,38);x.lineTo(74,44);x.lineTo(80,54);x.lineTo(74,55);
    x.lineTo(66,42);x.lineTo(50,40);x.lineTo(38,40);x.lineTo(26,46);x.lineTo(12,54);x.lineTo(7,51);x.lineTo(18,40);
    x.lineTo(8,30);x.bezierCurveTo(4,26,4,20,10,16);x.closePath();x.fill();
    x.beginPath();x.moveTo(80,17);x.bezierCurveTo(86,8,94,6,100,8);x.bezierCurveTo(94,10,88,14,84,21);x.closePath();x.fill();
    x.lineWidth=2.6;x.beginPath();x.moveTo(9,17);x.quadraticCurveTo(0,12,3,1);x.stroke();
  }
  // The big lone bull of the white livery: head down, horns forward, tail up (faces +x, ~200x120 box).
  function bigBull(x){
    x.beginPath();x.moveTo(20,44);x.bezierCurveTo(38,34,62,40,82,34);x.bezierCurveTo(98,8,134,2,152,26);
    x.bezierCurveTo(164,30,174,40,180,56);x.lineTo(190,82);x.lineTo(184,94);x.lineTo(172,94);x.lineTo(160,80);x.lineTo(152,82);
    x.lineTo(150,92);x.lineTo(166,100);x.lineTo(160,118);x.lineTo(150,116);x.lineTo(150,107);x.lineTo(132,102);x.lineTo(122,90);
    x.bezierCurveTo(104,92,84,88,70,78);x.lineTo(60,90);x.lineTo(40,96);x.lineTo(32,114);x.lineTo(20,114);x.lineTo(26,92);x.lineTo(36,80);
    x.lineTo(22,82);x.lineTo(8,100);x.lineTo(-4,97);x.lineTo(8,74);x.bezierCurveTo(8,60,10,50,20,44);x.closePath();x.fill();
    x.lineCap='round';x.lineJoin='round';x.lineWidth=9;x.beginPath();x.moveTo(168,46);x.quadraticCurveTo(196,52,204,28);x.stroke();
    x.lineWidth=6;x.beginPath();x.moveTo(158,34);x.quadraticCurveTo(178,34,182,12);x.stroke();
    x.lineWidth=5;x.beginPath();x.moveTo(22,46);x.bezierCurveTo(0,44,8,20,-10,10);x.stroke();
    x.beginPath();x.ellipse(-13,8,10,6,0.6,0,6.283);x.fill();
  }
  // Red Bull mark: yellow sun between two charging bulls, optional wordmark underneath.
  function rbLogo(x,w,word,mono){
    var s=w/230;x.save();x.scale(s,s);
    if(!mono){x.fillStyle='#FFC906';x.beginPath();x.arc(0,-4,34,0,6.283);x.fill();}
    x.fillStyle=x.strokeStyle=mono||'#D40F2B';
    x.save();x.translate(-112,-36);bull(x);x.restore();
    x.save();x.translate(112,-36);x.scale(-1,1);bull(x);x.restore();
    if(word){x.font='italic 900 50px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('Red Bull',0,52);}
    x.restore();
  }

  // Liveries are painted straight onto the body lofts. Each sheet maps its own x-range to the
  // canvas width (front of the part at the left, flipY off) and the loft circumference to the
  // height: row 0 = top centreline, H/4 = +z flank, H/2 = keel, 3H/4 = -z flank.
  // flanks() hands the painter a readable frame on each side (text upright, never mirrored);
  // k compensates the different px-per-unit along vs around the part.
  // Team paint schemes: w = sidepod wordmark, s = nose/cover sponsor, k = where bare carbon starts on
  // the flank (0 roof .. 1 floor), t = split tilt, cover = engine-cover colour.
  // Red Bull's own liveries. JPN is the white 2025 Suzuka one, a tribute to Honda's first F1 winner;
  // `white` switches the artwork and hands the wings over to bare carbon.
  var LIVERIES={
    RBR:{name:'ORACLE NAVY',sub:'THE CLASSIC',body:0x19213F,red:0xD40F2B,yel:0xFFC906,suit:0x19213F,glove:0x1C2649},
    JPN:{name:'JAPAN WHITE',sub:'SUZUKA SPECIAL \u00B7 HONDA TRIBUTE',body:0xEDEBE6,red:0xC20D26,yel:0xC20D26,suit:0xE4E1DB,glove:0xE4E1DB,white:true}};
  var SCHEMES={
    FER:{w:'Ferrari',f:'italic 900',s:'HP',k:0.80,t:0.10,cover:null},MER:{w:'PETRONAS',s:'AMG',k:0.42,t:0.34,cover:0x0b0c0e},
    MCL:{w:'McLaren',s:'OKX',k:0.60,t:-0.24,cover:0x0c0d10},AMR:{w:'ARAMCO',s:'VALVOLINE',k:0.84,t:0.06,cover:null},
    ALP:{w:'ALPINE',s:'BWT',k:0.62,t:0.26,cover:0xE87AAE},WIL:{w:'WILLIAMS',s:'KOMATSU',k:0.78,t:0.16,cover:null},
    RB:{w:'VISA',s:'CASH APP',k:0.72,t:0.18,cover:0x1238C0},SAU:{w:'KICK',s:'STAKE',k:0.50,t:-0.30,cover:0x0b0c0e},
    HAS:{w:'HAAS',s:'MGRAM',k:0.58,t:0.22,cover:0x0d0d10}};
  function livery(bodyHex,accHex,acc2Hex,num,rb,team){
    var key='L'+bodyHex+'_'+accHex+'_'+acc2Hex+'_'+num+'_'+rb+'_'+team,sm=SCHEMES[team];if(CACHE[key]) return CACHE[key];
    var body=hex(bodyHex),acc=hex(accHex),acc2=hex(acc2Hex),ink=inkOn(bodyHex),sc=rb?2:1,jp=rb&&team==='JPN';
    function sheet(W,H,x0,len){var c=cvs(W*sc,H*sc),x=c.getContext('2d');x.fillStyle=body;x.fillRect(0,0,W*sc,H*sc);x.scale(sc,sc);
      return {c:c,x:x,W:W,H:H,X:function(xc){return (x0-xc)/len*W;}};}
    function flanks(s,fn){
      [1,-1].forEach(function(f){var x=s.x;x.save();
        if(f>0) x.transform(-1,0,0,1,s.W,0); else x.transform(1,0,0,-1,0,s.H);
        fn(x,function(xc){var X=s.X(xc);return f>0?s.W-X:X;},f);x.restore();});
    }
    function tex(s){var t=srgb(new THREE.CanvasTexture(s.c));t.flipY=false;t.anisotropy=8;return t;}
    function word(x,str,cx,cy,size,col,k,ls){x.save();x.translate(cx,cy);x.scale(1,k);x.fillStyle=col;
      x.font='900 '+size+'px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';
      if(ls){var w=0,i;for(i=0;i<str.length;i++)w+=x.measureText(str[i]).width+ls;w-=ls;var sx=-w/2;x.textAlign='left';
        for(i=0;i<str.length;i++){x.fillText(str[i],sx,0);sx+=x.measureText(str[i]).width+ls;}}
      else x.fillText(str,0,0);x.restore();}

    // Monocoque + nose (x 3.02 .. -2.05)
    var B=sheet(2048,512,3.02,5.07);
    B.x.fillStyle=acc;B.x.fillRect(0,0,B.X(2.87),B.H);
    B.x.fillStyle=acc2;B.x.fillRect(B.X(2.87),0,6,B.H);
    flanks(B,function(x,px,f){
      if(sm){x.fillStyle='#0c0d10';x.beginPath();x.moveTo(px(2.75),232);x.lineTo(px(0.9),168);x.lineTo(px(-2.05),150);x.lineTo(px(-2.05),260);x.lineTo(px(2.75),260);x.closePath();x.fill();
        x.strokeStyle=acc;x.lineWidth=7;x.beginPath();x.moveTo(px(2.75),230);x.lineTo(px(0.9),166);x.lineTo(px(-2.05),148);x.stroke();
        word(x,sm.s,px(1.22),112,34,ink,0.7,3);}
      else {x.fillStyle=acc;x.fillRect(Math.min(px(2.6),px(-0.4)),206,Math.abs(px(2.6)-px(-0.4)),5);}
      word(x,''+(num==null?'':num),px(2.36),112,96,jp?acc:sm?ink:'#ffffff',0.62);
      if(rb) word(x,'BYBIT',px(1.22),112,30,ink,0.7,3);
    });
    if(rb){B.x.save();B.x.translate(B.X(jp?1.98:2.28),0);B.x.rotate(-Math.PI/2);rbLogo(B.x,150,false,jp&&acc);B.x.restore();
      B.x.save();B.x.translate(B.X(jp?1.98:2.28),B.H);B.x.rotate(-Math.PI/2);rbLogo(B.x,150,false,jp&&acc);B.x.restore();}

    // Sidepods (x 0.66 .. -1.18)
    var S=sheet(1024,512,0.66,1.84);
    S.x.fillStyle='#08080a';S.x.fillRect(0,0,S.X(0.63),S.H);
    S.x.fillStyle=acc;S.x.fillRect(S.X(0.63),0,5,S.H);
    flanks(S,function(x,px,f){
      if(sm){var y0=256*sm.k,dy=256*sm.t/2,wy=Math.min(118,y0-46);
        x.fillStyle='#0c0d10';x.beginPath();x.moveTo(px(0.62),y0+dy);x.lineTo(px(-1.18),y0-dy);x.lineTo(px(-1.18),258);x.lineTo(px(0.62),258);x.closePath();x.fill();
        x.strokeStyle=acc;x.lineWidth=8;x.beginPath();x.moveTo(px(0.62),y0+dy);x.lineTo(px(-1.18),y0-dy);x.stroke();
        x.save();x.translate(px(-0.12),wy>70?wy:y0+52);x.scale(1,0.58);x.fillStyle=wy>70?ink:hex(bodyHex);x.font=(sm.f||'900')+' 76px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(sm.w,0,0);x.restore();return;}
      if(jp){x.strokeStyle=acc;x.lineWidth=5;x.beginPath();x.moveTo(px(0.62),74);x.lineTo(px(-0.50),62);x.lineTo(px(-1.18),84);x.stroke();
        word(x,'ORACLE',px(-0.16),132,88,ink,0.58,10);return;}
      x.fillStyle=acc;x.beginPath();
      x.moveTo(px(0.62),178);x.lineTo(px(-1.18),150);x.lineTo(px(-1.18),196);x.lineTo(px(0.62),214);x.closePath();x.fill();
      x.fillStyle=acc2;x.fillRect(Math.min(px(0.62),px(-1.0)),172,Math.abs(px(0.62)-px(-1.0)),4);
      word(x,rb?'ORACLE':'',px(-0.12),118,62,'#ffffff',0.58,10);
      if(rb) word(x,'Mobil 1',px(0.38),150,22,'#ffffff',0.6);
    });

    // Engine cover (x 0.22 .. -1.63)
    var C=sheet(1024,256,0.22,1.85);
    if(sm&&sm.cover!=null){C.x.fillStyle=hex(sm.cover);C.x.fillRect(0,0,C.W,C.H);}
    C.x.fillStyle='#050507';C.x.fillRect(0,0,C.X(0.17),C.H);
    if(jp) panelWork(C.x,'cover');  // under the artwork, or the louvres cut the wordmark
    flanks(C,function(x,px,f){
      if(jp){x.save();x.translate(px(-0.50),42);x.scale(f*1.35,0.62);x.translate(-95,-62);x.fillStyle=x.strokeStyle=acc;bigBull(x);x.restore();
        word(x,'Red Bull',px(-1.02),68,54,acc,0.5);word(x,''+(num==null?'':num),px(-1.38),62,60,acc,0.5);}
      else if(rb){x.save();x.translate(px(-0.42),56);x.scale(1,0.40);rbLogo(x,190,true);x.restore();
        word(x,'HONDA',px(-1.18),70,20,'#ffffff',0.4,2);}
      else{word(x,''+(num==null?'':num),px(-0.45),58,92,sm&&sm.cover!=null?inkOn(sm.cover):ink,0.42);
        x.fillStyle=acc;x.fillRect(Math.min(px(0.1),px(-1.5)),98,Math.abs(px(0.1)-px(-1.5)),6);}
    });
    panelWork(B.x,'body');panelWork(S.x,'pod');if(!jp) panelWork(C.x,'cover');
    var out={body:tex(B),pod:tex(S),cover:tex(C)};CACHE[key]=out;return out;
  }

  // Panel gaps, quarter-turn fasteners and cooling louvres, per sheet: [x0, length, size, details].
  // Drawn once into each livery and once as a height field for the normal map all cars share.
  var PANELS={
    body:{W:2048,H:512,x0:3.02,len:5.07,v:[[1.96,0,256],[1.34,40,256],[-0.52,30,256],[-1.22,20,256]],h:[[1.96,1.34,176],[1.34,1.02,60],[-0.52,-1.9,132]],s:[]},
    pod:{W:1024,H:512,x0:0.66,len:1.84,v:[[0.40,0,256],[-0.30,0,256],[-0.92,0,256]],h:[[0.40,-0.30,84],[-0.30,-1.1,206]],s:[[-0.36,-0.80,8,14,62]]},
    cover:{W:1024,H:256,x0:0.22,len:1.85,v:[[-0.10,0,128],[-0.86,0,128]],h:[[-0.10,-0.86,112]],s:[[-0.92,-1.36,8,58,92]]}};
  function panelWork(x,k,height){
    var q=PANELS[k],X=function(c){return (q.x0-c)/q.len*q.W;};
    [0,1].forEach(function(b){x.save();if(b) x.transform(1,0,0,-1,0,q.H);
      function ln(a,c,d,e){x.lineCap='butt';
        if(height){x.strokeStyle='#202020';x.lineWidth=3.2;x.beginPath();x.moveTo(a,c);x.lineTo(d,e);x.stroke();return;}
        x.strokeStyle='rgba(255,255,255,0.16)';x.lineWidth=1.4;x.beginPath();x.moveTo(a+1.8,c+1.8);x.lineTo(d+1.8,e+1.8);x.stroke();
        x.strokeStyle='rgba(0,0,0,0.72)';x.lineWidth=2;x.beginPath();x.moveTo(a,c);x.lineTo(d,e);x.stroke();}
      function bolt(a,c){x.fillStyle=height?'#585858':'rgba(0,0,0,0.55)';x.beginPath();x.arc(a,c,3.4,0,6.283);x.fill();x.fillStyle=height?'#b0b0b0':'rgba(190,194,202,0.75)';x.beginPath();x.arc(a,c,2,0,6.283);x.fill();}
      q.v.forEach(function(l){var a=X(l[0]);ln(a,l[1],a,l[2]);for(var y=l[1]+14;y<l[2]-6;y+=34) bolt(a+9,y);});
      q.h.forEach(function(l){ln(X(l[0]),l[2],X(l[1]),l[2]);for(var a=X(l[0])+30;a<X(l[1])-16;a+=64) bolt(a,l[2]-8);});
      q.s.forEach(function(l){for(var i=0;i<l[2];i++){var a=X(l[0]+(l[1]-l[0])*i/l[2]),w=(X(l[1])-X(l[0]))/l[2]*0.52,g=x.createLinearGradient(a,0,a+w,0);
        if(height){g.addColorStop(0,'#101010');g.addColorStop(1,'#c8c8c8');}else{g.addColorStop(0,'rgba(0,0,0,0.92)');g.addColorStop(1,'rgba(0,0,0,0.35)');}
        x.fillStyle=g;x.beginPath();x.moveTo(a,l[3]);x.lineTo(a+w,l[3]+3);x.lineTo(a+w+10,l[4]);x.lineTo(a+10,l[4]);x.closePath();x.fill();}});
      x.restore();});
  }
  function panelNormal(k){
    if(CACHE['PN'+k]) return CACHE['PN'+k];
    var q=PANELS[k],W=q.W,H=q.H,c=cvs(W,H),x=c.getContext('2d');x.fillStyle='#808080';x.fillRect(0,0,W,H);panelWork(x,k,true);
    var im=x.getImageData(0,0,W,H),d=im.data,h=new Float32Array(W*H),i,j;for(i=0;i<W*H;i++)h[i]=d[i*4]/255;
    for(j=0;j<H;j++)for(i=0;i<W;i++){var o=j*W+i,gx=h[j*W+(i+1)%W]-h[j*W+(i+W-1)%W],gy=h[((j+1)%H)*W+i]-h[((j+H-1)%H)*W+i];
      d[o*4]=Math.max(0,Math.min(255,128-gx*110+(Math.random()-0.5)*5));d[o*4+1]=Math.max(0,Math.min(255,128-gy*110+(Math.random()-0.5)*5));d[o*4+2]=255;}
    x.putImageData(im,0,0);var t=new THREE.CanvasTexture(c);t.flipY=false;t.anisotropy=8;CACHE['PN'+k]=t;return t;
  }

  function helmetTex(bodyHex,accHex,acc2Hex){
    var k='H'+bodyHex+'_'+accHex+'_'+acc2Hex;if(CACHE[k]) return CACHE[k];
    var W=512,H=256,c=cvs(W,H),x=c.getContext('2d');
    x.fillStyle=hex(bodyHex);x.fillRect(0,0,W,H);
    x.fillStyle=hex(acc2Hex);x.fillRect(0,0,W,H*0.16);
    x.fillStyle=hex(accHex);x.fillRect(0,H*0.30,W,H*0.07);x.fillRect(0,H*0.60,W,H*0.05);
    x.fillStyle='#050608';x.fillRect(W*0.33,H*0.40,W*0.34,H*0.17);
    var gl=x.createLinearGradient(0,H*0.40,0,H*0.57);gl.addColorStop(0,'rgba(120,150,210,0.45)');gl.addColorStop(0.5,'rgba(0,0,0,0)');
    x.fillStyle=gl;x.fillRect(W*0.33,H*0.40,W*0.34,H*0.17);
    var t=srgb(new THREE.CanvasTexture(c));CACHE[k]=t;return t;
  }

  // Merge every plain mesh directly under grp into one mesh per material — a car is ~100 parts
  // but only ~12 materials, so this cuts draw calls ~8x for a 21-car grid.
  function mergeByMaterial(grp,off,part){
    var buckets={},order=[];
    grp.children.slice().forEach(function(o){
      if(!o.isMesh||o.userData.keep||o.userData.isDecal) return;
      o.updateMatrix();var geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      geo.applyMatrix4(o.matrix);var k=o.material.uuid;
      if(!buckets[k]){buckets[k]={mat:o.material,geos:[]};order.push(k);}
      buckets[k].geos.push(geo);grp.remove(o);
    });
    order.forEach(function(k){
      var bk=buckets[k],n=0;bk.geos.forEach(function(gg){n+=gg.attributes.position.count;});
      var P=new Float32Array(n*3),N=new Float32Array(n*3),U=new Float32Array(n*2),o3=0,o2=0;
      bk.geos.forEach(function(gg){var a=gg.attributes;P.set(a.position.array,o3);N.set(a.normal.array,o3);
        if(a.uv) U.set(a.uv.array,o2);o3+=a.position.count*3;o2+=a.position.count*2;});
      var mg=new THREE.BufferGeometry();mg.setAttribute('position',new THREE.BufferAttribute(P,3));
      mg.setAttribute('normal',new THREE.BufferAttribute(N,3));mg.setAttribute('uv',new THREE.BufferAttribute(U,2));
      if(part!=null){var C=new Float32Array(n*4);for(var i=0;i<n;i++){C[i*4]=P[i*3]+(off||0);C[i*4+1]=P[i*3+1];C[i*4+2]=P[i*3+2];C[i*4+3]=part;}mg.setAttribute('carP',new THREE.BufferAttribute(C,4));}
      grp.add(new THREE.Mesh(mg,bk.mat));
    });
  }

  // Bodywork that remembers where it was hit. carP is the position on the car (w: 0 hull, 1 front
  // wing, 2 rear wing). Up to six hits push the surface in, strip the paint to carbon and scratch
  // it around the contact; uCut/uCutR snap a wing off beyond that span with a ragged edge.
  var NOISE='float cHash(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}\n'
    +'float cNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(cHash(i),cHash(i+vec3(1,0,0)),f.x),mix(cHash(i+vec3(0,1,0)),cHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(cHash(i+vec3(0,0,1)),cHash(i+vec3(1,0,1)),f.x),mix(cHash(i+vec3(0,1,1)),cHash(i+vec3(1,1,1)),f.x),f.y),f.z);}\n';
  var WEAVE='vec2 weave(vec3 p){vec2 q=vec2(p.x+p.y*.9,p.z+p.y*.9)*125.;float fw=max(fwidth(q.x),fwidth(q.y));vec2 c=floor(q),f=fract(q)-.5;float over=step(2.,mod(c.x+c.y,4.));'
    +'float r=over>.5?1.-f.x*f.x*3.2:1.-f.y*f.y*3.2;return mix(vec2(over,r),vec2(.5,.75),smoothstep(.22,.75,fw));}\n';
  var DMG_U='uniform int uHitN;uniform vec4 uHit[6];uniform float uHitS[6];uniform vec2 uCut;uniform vec2 uCutR;varying vec4 vCar;\n';
  function bodywork(m,U,grime){
    m.onBeforeCompile=function(s){
      for(var k in U)s.uniforms[k]=U[k];s.uniforms.uGrime={value:m.userData.grime};s.uniforms.uCarbon={value:m.userData.carbon||0};
      s.vertexShader='attribute vec4 carP;varying float vDent;\n'+DMG_U+NOISE+s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvCar=carP;vDent=0.;for(int i=0;i<6;i++){if(i>=uHitN)break;vec3 q=carP.xyz-uHit[i].xyz;if(dot(q,q)>uHit[i].w*uHit[i].w*2.5)continue;float f=uHitS[i]*(1.-smoothstep(0.,1.,length(q*vec3(.8,1.,1.))/uHit[i].w));'
        +'vec3 dir=normalize(vec3(-uHit[i].x*.22,.05,-uHit[i].z));transformed+=dir*f*(.05+.17*cNoise(carP.xyz*7.));vDent=max(vDent,f);}');
      s.fragmentShader='varying float vDent;uniform float uGrime;uniform float uCarbon;\n'+DMG_U+NOISE+WEAVE+s.fragmentShader
        .replace('#include <map_fragment>','if(vCar.w>.5){vec2 c=vCar.w>1.5?uCutR:uCut;if(min(c.x,c.y)<8.){float e=(cNoise(vCar.xyz*vec3(22.,22.,5.))-.5)*.16;if(vCar.z<-c.x+e||vCar.z>c.y+e)discard;}}\n#include <map_fragment>\n'
          +'float bare=0.,scr=0.;if(uHitN>0){float n1=cNoise(vCar.xyz*vec3(9.,14.,14.))*.65+cNoise(vCar.xyz*vec3(38.,44.,44.))*.35,n2=cNoise(vCar.xyz*vec3(3.,95.,95.));for(int i=0;i<6;i++){if(i>=uHitN)break;float d=length((vCar.xyz-uHit[i].xyz)*vec3(.7,1.,1.))/uHit[i].w,h=uHitS[i];'
          +'bare=max(bare,smoothstep(.0,.14,h*.85+.08-d-(n1-.5)*.60));scr=max(scr,smoothstep(.70,.82,n2)*(1.-smoothstep(.45,1.05,d))*min(1.,h*3.+.25));}}\n'
          +'float sheen=cNoise(vCar.xyz*vec3(2.,5.,5.)),dirt=uGrime*(1.-smoothstep(-.52,-.02,vCar.y+(sheen-.5)*.32));if(dirt>.02)dirt*=.55+.45*cNoise(vCar.xyz*vec3(5.,40.,40.));\n'
          +'vec2 wv=vec2(.5,.75);if(uCarbon>0.||uHitN>0)wv=weave(vCar.xyz);vec3 cf=mix(vec3(.008,.008,.009),vec3(.038,.040,.045),wv.x)*wv.y;\n'
          +'if(uCarbon>0.)diffuseColor.rgb=cf*uCarbon;\n'
          +'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.050,.044,.038),dirt);\n'
          +'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.33,.34),scr*.75);diffuseColor.rgb=mix(diffuseColor.rgb,cf*.8,bare);')
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor*(.90+.22*sheen),uCarbon>.9?mix(.42,.66,wv.x):.86,uCarbon>.9?.85:uCarbon>0.?1.:max(max(bare,scr),dirt));')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nif(vDent>.02){vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));if(dot(fn,normal)<0.)fn=-fn;normal=normalize(mix(normal,fn,min(.85,vDent*3.)));}')
        .replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>\n#ifdef CLEARCOAT\nmaterial.clearcoat*=1.-max(max(bare,scr*.8),dirt);\n#endif');
    };
    m.userData.grime=grime;m.customProgramCacheKey=function(){return 'bodywork';};return m;
  }

  // Single shared F1 chassis builder used by BOTH the studio hero render and the in-game cars.
  // Built to 2022+ ground-effect proportions in car-local units (1u ~ 1.06 m; x forward, y up,
  // ground at y=-0.56, axles at x=1.72/-1.52): ~0.95 m tall, raised blade nose, undercut
  // downwash sidepods, 4-element front wing that sweeps into the endplates, spoon rear wing
  // with DRS flap + beam wing, 18in covered wheels, open cockpit (the cockpit cam looks into it).
  // Game-only FX are layered on top by the game's buildCar wrapper.
  function buildChassis(opts){
    opts=opts||{};
    var bodyColor=(opts.bodyColor==null)?0x1C2649:opts.bodyColor;
    var accentColor=(opts.accentColor==null)?0xD40F2B:opts.accentColor;
    var rb=(opts.rb!=null)?!!opts.rb:(opts.accent2!=null);
    var accent2=(opts.accent2==null)?accentColor:opts.accent2;
    var white=rb&&!!(LIVERIES[opts.team]||{}).white,carNum=opts.carNum,envMap=opts.envMap||null,low=!!opts.low,full=opts.detailed!==false;
    var tyreCol=(opts.tyreCol==null)?0xE10600:opts.tyreCol;
    var g=new THREE.Group(),PI=Math.PI;
    var LV=livery(bodyColor,accentColor,accent2,carNum,rb,opts.team);
    // Red Bull runs a matte livery; everyone else gets a satin clearcoat.
    function paint(map,k){return new THREE.MeshPhysicalMaterial({color:0xffffff,map:map,metalness:0.0,roughness:rb?0.46:0.34,
      clearcoat:rb?0.45:0.9,clearcoatRoughness:rb?0.30:0.07,normalMap:panelNormal(k),normalScale:new THREE.Vector2(0.7,0.7)});}
    var mBody=paint(LV.body,'body'),mPod=paint(LV.pod,'pod'),mCover=paint(LV.cover,'cover');
    var mNav=new THREE.MeshPhysicalMaterial({color:lin(bodyColor),metalness:0.0,roughness:rb?0.46:0.34,clearcoat:rb?0.45:0.9,clearcoatRoughness:rb?0.30:0.07,side:THREE.DoubleSide});
    var mRed=new THREE.MeshPhysicalMaterial({color:lin(accentColor),metalness:0.0,roughness:0.42,clearcoat:0.6,clearcoatRoughness:0.2});
    var mYel=new THREE.MeshPhysicalMaterial({color:lin(accent2),metalness:0.0,roughness:0.42,clearcoat:0.6,clearcoatRoughness:0.2});
    var mC=new THREE.MeshPhysicalMaterial({color:lin(white?0x3c3e44:0x74777f),map:carbon(),metalness:0.10,roughness:0.44,clearcoat:0.42,clearcoatRoughness:0.22,side:THREE.DoubleSide});
    var mFl=new THREE.MeshStandardMaterial({color:lin(white?0x1a1b1e:0x34363b),map:carbon(),metalness:0.05,roughness:0.88,side:THREE.DoubleSide});
    var mBlack=new THREE.MeshLambertMaterial({color:lin(0x0b0b0d),side:THREE.DoubleSide});
    var mWing=white?mC:mNav,mFlap=white?mRed:mNav;
    var mHide=new THREE.MeshBasicMaterial({visible:false});
    var rubT=rubber();
    var mT=new THREE.MeshStandardMaterial({color:0xffffff,map:rubT.map,bumpMap:rubT.bump,bumpScale:0.004,metalness:0.0,roughness:0.72});
    // A new slick is dark and slightly shiny; a used one goes grey, dull and grained.
    g.userData.setWear=function(w){mT.color.setRGB(0.62+w*0.85,0.62+w*0.80,0.62+w*0.80);mT.roughness=0.66+w*0.28;mT.bumpScale=0.0012+w*0.0055;};g.userData.setWear(0.15);
    var mR=new THREE.MeshPhysicalMaterial({color:lin(0xC8CCD4),metalness:1.0,roughness:0.05});
    var mG=new THREE.MeshStandardMaterial({color:lin(0x7c7f86),metalness:0.85,roughness:0.3});
    var mExh=new THREE.MeshStandardMaterial({color:lin(0x6b5a4a),metalness:0.9,roughness:0.35});
    var mRim=new THREE.MeshPhysicalMaterial({color:lin(0x1a1b1f),metalness:0.9,roughness:0.35});
    var mRimAcc=new THREE.MeshStandardMaterial({color:lin(accentColor),metalness:0.6,roughness:0.35});
    var mFace=new THREE.MeshStandardMaterial({map:rimFace(accentColor),metalness:0.35,roughness:0.42,emissive:0xffffff,emissiveMap:ventGlow(),emissiveIntensity:0});g.userData.hotMats=[mFace];
    var mDisc=new THREE.MeshStandardMaterial({color:lin(0x2c2e33),metalness:0.5,roughness:0.6,emissive:lin(0xff5a18),emissiveIntensity:0});g.userData.hotMats.push(mDisc);
    var mHelm=new THREE.MeshPhysicalMaterial({map:helmetTex(bodyColor,accentColor,accent2),roughness:0.25,clearcoat:1.0,clearcoatRoughness:0.05});
    var hv=[];for(var hi=0;hi<6;hi++)hv.push(new THREE.Vector4(0,0,0,1));
    var DU=g.userData.dmg={uHitN:{value:0},uHit:{value:hv},uHitS:{value:[0,0,0,0,0,0]},uCut:{value:new THREE.Vector2(9,9)},uCutR:{value:new THREE.Vector2(9,9)}};
    [mBody,mPod,mCover,mNav,mRed,mYel].forEach(function(m){bodywork(m,DU,0.55);});[mC,mFl].forEach(function(m){m.userData.carbon=m===mC?1:0.4;bodywork(m,DU,0.30);});
    if(opts.env){[mBody,mPod,mCover,mNav,mRed,mYel,mC,mR,mG,mRim,mRimAcc,mFace,mHelm,mExh].forEach(function(m){m.envMap=envMap;m.userData.env=1;m.envMapIntensity=m===mC?1.25:m.metalness>0.6?1.3:1.9;});}

    function mk(geo,mat,x,y,z,rx,ry,rz){var m=new THREE.Mesh(geo,mat);m.position.set(x||0,y||0,z||0);m.rotation.set(rx||0,ry||0,rz||0);return m;}
    function bx(w,h,d,mat,x,y,z,rx,ry,rz){return mk(new THREE.BoxGeometry(w,h,d),mat,x,y,z,rx,ry,rz);}
    function cy(r1,r2,h,s,mat,x,y,z,rx,ry,rz){return mk(new THREE.CylinderGeometry(r1,r2,h,s),mat,x,y,z,rx,ry,rz);}
    function rbx(w,h,d,r,mat,x,y,z,rx,ry,rz){return mk(roundedBox(w,h,d,r),mat,x,y,z,rx,ry,rz);}
    function tube3(ax,ay,az,bx2,by2,bz2,cx2,cy2,cz2,r,mat){var crv=new THREE.QuadraticBezierCurve3(new THREE.Vector3(ax,ay,az),new THREE.Vector3(bx2,by2,bz2),new THREE.Vector3(cx2,cy2,cz2));return new THREE.Mesh(new THREE.TubeGeometry(crv,low?6:20,r,low?4:10,false),mat);}
    // Aero-faired strut (wishbone leg): flat elliptical section, chord kept horizontal.
    function strut(ax,ay,az,ex,ey,ez,r,mat){var dx=ex-ax,dy=ey-ay,dz=ez-az,len=Math.sqrt(dx*dx+dy*dy+dz*dz);
      var geo=new THREE.CylinderGeometry(r,r,len,low?4:8);geo.scale(2.4,1,0.55);
      var m=new THREE.Mesh(geo,mat);m.position.set((ax+ex)/2,(ay+ey)/2,(az+ez)/2);
      var q=new THREE.Quaternion();q.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(dx/len,dy/len,dz/len));m.setRotationFromQuaternion(q);return m;}
    function add(m){g.add(m);return m;}
    var decals=new THREE.Group();g.userData.decals=decals;
    function decal(tex,w,h,x,y,z,rx,ry,rz){var m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:srgb(tex),transparent:true,roughness:0.4,metalness:0.0,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));m.position.set(x||0,y||0,z||0);m.rotation.set(rx||0,ry||0,rz||0);m.userData.isDecal=true;decals.add(m);return m;}

    // Superellipse loft. secs = [x, halfWidth, yTop, yBottom], front to rear. p<1 squares the
    // section off. uv = (along the part, around): the livery sheets are painted in that space.
    // o.hole = [xRear, xFront, halfAngle] leaves the top open there (the cockpit opening).
    function loft(secs,mat,o){
      o=o||{};var rad=full?(o.rad||28):18,p=o.p||1,x0=secs[0][0],len=x0-secs[secs.length-1][0];
      if(low) rad=10;
      else {var fine=[],SB=full?3:2;for(var a3=0;a3<secs.length-1;a3++)for(var b3=0;b3<SB;b3++){var q0=secs[Math.max(0,a3-1)],q1=secs[a3],q2=secs[a3+1],q3=secs[Math.min(secs.length-1,a3+2)],t=b3/SB,row=[];
          for(var c3=0;c3<q1.length;c3++){var m1=(q2[c3]-q0[c3])/((q0[0]-q2[0])||1)*(q1[0]-q2[0]),m2=(q3[c3]-q1[c3])/((q1[0]-q3[0])||1)*(q1[0]-q2[0]);
            row.push(c3===0?q1[0]+(q2[0]-q1[0])*t:(2*t*t*t-3*t*t+1)*q1[c3]+(t*t*t-2*t*t+t)*m1+(3*t*t-2*t*t*t)*q2[c3]+(t*t*t-t*t)*m2);}fine.push(row);}
        fine.push(secs[secs.length-1]);secs=fine;}
      function se(t){return (t<0?-1:1)*Math.pow(Math.abs(t),p);}
      var n=secs.length,pos=[],uv=[],idx=[],i,j;
      for(i=0;i<n;i++){var s=secs[i],yc=(s[2]+s[3])/2,hh=(s[2]-s[3])/2;
        for(j=0;j<=rad;j++){var a=j/rad*PI*2;pos.push(s[0],yc+se(Math.cos(a))*hh,(s[4]||0)+se(Math.sin(a))*s[1]);uv.push((x0-s[0])/len,j/rad);}}
      for(i=0;i<n-1;i++)for(j=0;j<rad;j++){
        if(o.hole){var xm=(secs[i][0]+secs[i+1][0])/2,am=(j+0.5)/rad*PI*2;am=Math.min(am,PI*2-am);
          if(xm>o.hole[0]&&xm<o.hole[1]&&am<o.hole[2]) continue;}
        var aa=i*(rad+1)+j,bb=aa+rad+1;idx.push(aa,bb,aa+1,bb,bb+1,aa+1);}
      var geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
      return new THREE.Mesh(geo,mat);
    }
    // Swept wing element along z. f(t), t in [-1,1] -> {x: leading-edge x, y, z, c: chord,
    // th: thickness ratio, a: pitch (trailing edge up), cm: camber}. Inverted cambered
    // NACA-style section, capped at both tips.
    function sweep(n,f,mat){
      if(low) n=Math.min(n,6);var M=low?4:full?10:7,ring=[],k;
      for(k=0;k<=M;k++)ring.push([(1-Math.cos(PI*k/M))/2,1]);
      for(k=M-1;k>=1;k--)ring.push([(1-Math.cos(PI*k/M))/2,-1]);
      var R=ring.length,pos=[],uv=[],idx=[],i,r;
      for(i=0;i<=n;i++){var q=f(-1+2*i/n),ca=Math.cos(q.a),sa=Math.sin(q.a),th=q.th||0.12,cm=(q.cm==null?0.05:q.cm);
        for(r=0;r<R;r++){var s=ring[r][0],sg=ring[r][1];
          var yt=5*th*(0.2969*Math.sqrt(s)-0.126*s-0.3516*s*s+0.2843*s*s*s-0.1036*s*s*s*s);
          var lx=-s*q.c,ly=(-cm*4*s*(1-s)+sg*yt)*q.c;
          pos.push(q.x+lx*ca+ly*sa,q.y-lx*sa+ly*ca,q.z);uv.push(s,i/n);}}
      for(i=0;i<n;i++)for(r=0;r<R;r++){var a0=i*R+r,b0=i*R+(r+1)%R;idx.push(a0,a0+R,b0,b0,a0+R,b0+R);}
      [0,n].forEach(function(ii){var b=ii*R;for(r=1;r<R-1;r++){if(ii===0)idx.push(b,b+r,b+r+1);else idx.push(b,b+r+1,b+r);}});
      var geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
      return new THREE.Mesh(geo,mat);
    }
    // Flat plate from an (x,y) outline, extruded `t` thick and centred on z.
    function plate(pts,t,mat,z){var sh=new THREE.Shape();sh.moveTo(pts[0][0],pts[0][1]);for(var i=1;i<pts.length;i++)sh.lineTo(pts[i][0],pts[i][1]);sh.closePath();
      var geo=new THREE.ExtrudeGeometry(sh,{depth:t,bevelEnabled:false});geo.translate(0,0,-t/2+(z||0));return new THREE.Mesh(geo,mat);}

    // Monocoque + raised blade nose, open cockpit between x 0.14 and 1.02
    add(loft([
      [ 3.02,0.050,-0.300,-0.372],[ 2.90,0.068,-0.268,-0.370],[ 2.70,0.090,-0.215,-0.362],
      [ 2.45,0.112,-0.150,-0.345],[ 2.18,0.140,-0.080,-0.320],[ 1.90,0.168,-0.020,-0.295],
      [ 1.62,0.195, 0.030,-0.280],[ 1.34,0.222, 0.062,-0.285],[ 1.02,0.258, 0.076,-0.310],
      [ 0.80,0.282, 0.078,-0.360],[ 0.55,0.300, 0.072,-0.420],[ 0.30,0.300, 0.068,-0.470],
      [ 0.14,0.292, 0.070,-0.480],[-0.10,0.270, 0.050,-0.480],[-0.45,0.230, 0.000,-0.480],
      [-0.80,0.190,-0.055,-0.478],[-1.15,0.150,-0.105,-0.462],[-1.48,0.122,-0.140,-0.430],
      [-1.80,0.096,-0.170,-0.380],[-2.05,0.060,-0.205,-0.300]
    ],mBody,{p:0.56,rad:32,hole:[0.14,1.02,0.62]}));
    // Cockpit tub (open-top box seen through the opening) + padded rim + headrest.
    var tub=new THREE.Mesh(new THREE.BoxGeometry(0.88,0.32,0.40),[mBlack,mBlack,mHide,mBlack,mBlack,mBlack]);
    tub.position.set(0.58,-0.09,0);tub.userData.keep=true;add(tub);
    var rimT=new THREE.TorusGeometry(1,0.045,low?4:8,low?14:40);rimT.rotateX(PI/2);rimT.scale(0.445,0.55,0.185);
    add(mk(rimT,mBlack,0.58,0.074,0));
    [-1,1].forEach(function(sg){add(rbx(0.30,0.07,0.08,0.03,mBlack,0.24,0.085,sg*0.16));});

    // Engine cover with airbox above the driver's head, tapering to the gearbox
    add(loft([
      [ 0.22,0.090,0.240,0.060],[ 0.12,0.120,0.330,0.050],[-0.05,0.150,0.322,0.020],
      [-0.30,0.165,0.265,-0.020],[-0.60,0.150,0.170,-0.070],[-0.92,0.118,0.070,-0.120],
      [-1.25,0.086,-0.030,-0.160],[-1.63,0.050,-0.130,-0.200]
    ],mCover,{p:0.72,rad:24}));
    var abx=mk(new THREE.CircleGeometry(1,24),mBlack,0.214,0.155,0,0,PI/2,0);abx.scale.set(0.072,0.075,1);add(abx);
    // T-camera, nose cameras, pitot, antennae, tow strap and roll-hoop inlets.
    add(rbx(0.10,0.035,0.20,0.014,mYel,0.03,0.365,0));add(rbx(0.05,0.05,0.04,0.012,mBlack,0.03,0.345,0));
    [-1,1].forEach(function(sg){add(rbx(0.10,0.030,0.055,0.012,mBlack,2.36,-0.155,sg*0.155));add(strut(2.36,-0.15,sg*0.10,2.36,-0.155,sg*0.14,0.006,mC));
      add(rbx(0.24,0.055,0.012,0.005,mBlack,-0.12,0.185,sg*0.152,0,sg*0.05,-0.16));add(rbx(0.34,0.008,0.10,0.003,mC,1.12,-0.235,sg*0.285,sg*0.2,0,0.04));});
    add(cy(0.004,0.005,0.13,6,mG,1.62,0.095,0,0,0,0.12));add(cy(0.0035,0.0035,0.15,6,mBlack,1.42,0.13,0.05));add(cy(0.0035,0.0035,0.15,6,mBlack,1.42,0.13,-0.05));
    add(mk(new THREE.TorusGeometry(0.030,0.007,6,14),mYel,-0.02,0.335,0.0,PI/2,0,0));
    add(plate([[-0.40,0.27],[-1.86,0.12],[-1.88,0.04],[-1.25,-0.01],[-0.40,0.22]],0.010,mC));

    // Ground-effect sidepods: wide letterbox inlet with overbite, deep undercut, downwash ramp
    [-1,1].forEach(function(sg){
      // section z-centres pull inboard toward the rear: the coke-bottle waist into the gearbox
      var pod=loft([
        [ 0.66,0.150,0.020,-0.165,0.43],[ 0.55,0.205,0.040,-0.215,0.43],[ 0.30,0.225,0.030,-0.280,0.425],
        [ 0.00,0.215,-0.025,-0.335,0.41],[-0.35,0.180,-0.120,-0.385,0.375],[-0.70,0.135,-0.225,-0.420,0.315],
        [-1.00,0.088,-0.310,-0.445,0.245],[-1.18,0.050,-0.370,-0.460,0.20]
      ].map(function(r){return [r[0],r[1],r[2],r[3],sg*r[4]];}),mPod,{p:0.5,rad:28});
      add(pod);
      var mouth=mk(new THREE.PlaneGeometry(0.27,0.16),mBlack,0.645,-0.070,sg*0.43,0,PI/2,0);add(mouth);
      add(strut(0.86,0.05,sg*0.27,0.80,0.13,sg*0.40,0.008,mC));
      add(rbx(0.07,0.06,0.15,0.02,mNav,0.80,0.15,sg*0.43,0,sg*0.18,0));
      add(mk(new THREE.PlaneGeometry(0.13,0.048),mR,0.763,0.15,sg*0.43,0,-PI/2+sg*0.18,0));
    });

    // Floor: wide plank with edge wings, tapering between the rear tyres into the diffuser
    var fl=plate([[1.36,-0.26],[1.12,-0.52],[0.80,-0.80],[-0.92,-0.83],[-1.08,-0.70],[-1.20,-0.50],[-2.02,-0.48],
      [-2.02,0.48],[-1.20,0.50],[-1.08,0.70],[-0.92,0.83],[0.80,0.80],[1.12,0.52],[1.36,0.26]],0.026,mFl);
    fl.rotation.x=PI/2;fl.position.y=-0.487;add(fl);
    [-1,1].forEach(function(sg){
      add(rbx(1.56,0.055,0.012,0.006,mC,-0.08,-0.462,sg*0.815,sg*0.55,0,0));        // edge wing curl
      for(var fi=0;fi<4;fi++) add(plate([[1.38,-0.50],[0.95,-0.50],[1.0,-0.40],[1.38,-0.44]],0.008,mFl,sg*(0.10+fi*0.075)));  // floor fences
      add(plate([[-1.20,-0.50],[-2.02,-0.50],[-2.02,-0.29],[-1.25,-0.49]],0.012,mFl,sg*0.48));   // diffuser side wall
    });
    var dr=rbx(0.84,0.016,0.96,0.008,mFl,-1.62,-0.395,0,0,0,-0.262);add(dr);
    for(var ds=-2;ds<=2;ds++) add(plate([[-1.30,-0.50],[-2.02,-0.50],[-2.02,-0.30],[-1.30,-0.48]],0.008,mFl,ds*0.17));

    // Front wing: 4 elements sweeping up/back into curved endplates
    var fw=new THREE.Group();fw.position.x=2.9;
    function addFW(m){m.position.x-=2.9;fw.add(m);}
    var SPAN=0.93;
    function el(x,y,c,a0,da,dy,dx,th){return function(t){var u=Math.abs(t);return {x:x-dx*u*u,y:y+dy*u*u,z:t*SPAN,c:c,a:a0+da*u,th:th,cm:0.05};};}
    addFW(sweep(24,el(3.06,-0.470,0.27,0.04,0.06,0.02,0.04,0.10),mC));
    addFW(sweep(24,el(2.82,-0.450,0.19,0.28,0.26,0.06,0.10,0.11),mWing));
    addFW(sweep(24,el(2.67,-0.418,0.15,0.48,0.32,0.10,0.15,0.11),mFlap));
    addFW(sweep(24,el(2.555,-0.378,0.12,0.66,0.34,0.14,0.19,0.12),mRed));
    [-1,1].forEach(function(sg){
      addFW(plate([[3.08,-0.492],[2.36,-0.492],[2.32,-0.40],[2.36,-0.250],[2.52,-0.232],[2.82,-0.33],[3.08,-0.430]],0.016,mC,sg*SPAN));
      addFW(plate([[2.52,-0.240],[2.36,-0.256],[2.34,-0.30],[2.82,-0.34],[2.82,-0.328]],0.020,mRed,sg*SPAN));
      addFW(rbx(0.40,0.012,0.12,0.005,mC,2.70,-0.495,sg*(SPAN-0.06)));
    });
    add(fw);g.userData.fw=fw;

    // Front suspension (carbon-faired wishbones, pull-rod, track rod) + wheel-wake winglets
    [-1,1].forEach(function(sg){
      var zu=sg*0.60,zc=sg*0.16;
      add(strut(1.72,-0.08,zu,1.98,-0.02,zc,0.0165,mC));add(strut(1.72,-0.08,zu,1.42,-0.01,zc,0.0165,mC));
      add(strut(1.72,-0.34,zu,2.02,-0.29,zc,0.0165,mC));add(strut(1.72,-0.34,zu,1.38,-0.29,zc,0.0165,mC));
      add(strut(1.70,-0.09,zu,1.55,-0.27,sg*0.18,0.008,mC));
      add(strut(1.80,-0.20,zu,1.86,-0.17,zc,0.007,mC));
      add(sweep(4,function(t){return {x:1.86,y:0.15,z:sg*0.70+t*0.11,c:0.20,a:-0.10,th:0.10,cm:0.03};},mC));
      add(cy(0.11,0.11,0.06,18,mBlack,1.72,-0.22,sg*0.59,PI/2,0,0));   // brake duct drum
    });
    // Rear suspension (pushrods + wishbones to the gearbox)
    [-1,1].forEach(function(sg){
      var zu=sg*0.54,zc=sg*0.10;
      add(strut(-1.52,-0.07,zu,-1.30,-0.10,zc,0.0165,mC));add(strut(-1.52,-0.07,zu,-1.72,-0.12,zc,0.0165,mC));
      add(strut(-1.52,-0.35,zu,-1.28,-0.36,zc,0.0165,mC));add(strut(-1.52,-0.35,zu,-1.74,-0.36,zc,0.0165,mC));
      add(strut(-1.50,-0.34,zu,-1.40,-0.14,zc,0.008,mC));
      add(cy(0.11,0.11,0.06,18,mBlack,-1.52,-0.22,sg*0.53,PI/2,0,0));
    });

    // Rear wing: spoon mainplane + DRS flap between curved endplates, swan-neck pylon, beam wing
    var rw=new THREE.Group();rw.position.x=-1.95;
    function addRW(m){m.position.x+=1.95;rw.add(m);}
    var RS=0.475;
    addRW(sweep(22,function(t){var u=Math.abs(t);return {x:-1.94,y:0.140+0.030*(1-u*u)-Math.max(0,u-0.82)*0.30,z:t*RS,c:0.285-0.05*u*u,a:0.12,th:0.11,cm:0.07};},mWing));
    var flap=sweep(22,function(t){var u=Math.abs(t);return {x:-2.075,y:0.205+0.015*(1-u*u)-Math.max(0,u-0.85)*0.25,z:t*RS,c:0.165,a:0.62,th:0.10,cm:0.05};},mWing);
    addRW(flap);
    [-1,1].forEach(function(sg){
      addRW(plate([[-1.87,-0.10],[-1.86,0.20],[-1.94,0.29],[-2.08,0.335],[-2.24,0.325],[-2.275,0.20],[-2.22,0.02],[-2.08,-0.14],[-1.95,-0.16]],0.014,mWing,sg*(RS+0.007)));
      addRW(plate([[-2.08,0.335],[-2.24,0.325],[-2.275,0.20],[-2.25,0.20],[-2.22,0.30],[-2.08,0.318]],0.018,mRed,sg*(RS+0.007)));
    });
    addRW(plate([[-1.68,-0.17],[-1.93,0.15],[-2.04,0.15],[-1.84,-0.19]],0.018,mC));
    addRW(sweep(14,function(t){return {x:-1.97,y:-0.215,z:t*0.40,c:0.14,a:0.22,th:0.11,cm:0.06};},mC));
    addRW(sweep(14,function(t){return {x:-2.08,y:-0.165,z:t*0.40,c:0.11,a:0.50,th:0.11,cm:0.05};},mC));
    add(rw);g.userData.rw=rw;
    [-1,1].forEach(function(sg){rw.add(decal(liveryFin(white?0x101114:bodyColor,accentColor),0.26,0.065,-2.05+1.95,0.09,sg*(RS+0.016),0,sg>0?0:PI,0));});

    // Exhaust + lights. Rain light is an LED matrix on the crash structure; brake blades sit on
    // the endplate trailing edges. emissive stays white so the loop drives brightness.
    add(cy(0.040,0.046,0.12,16,mExh,-1.98,-0.135,0,0,0,PI/2));
    add(cy(0.030,0.030,0.125,16,mBlack,-1.985,-0.135,0,0,0,PI/2));
    var ledCv=cvs(40,80),ledG=ledCv.getContext('2d');
    ledG.fillStyle='#08080b';ledG.fillRect(0,0,40,80);
    for(var lr=0;lr<7;lr++)for(var lc=0;lc<3;lc++){var ldx=8+lc*12,ldy=9+lr*10.4;
      var lg=ledG.createRadialGradient(ldx,ldy,0.5,ldx,ldy,4.4);
      lg.addColorStop(0,'#ffe6ee');lg.addColorStop(0.4,'#ff2540');lg.addColorStop(1,'rgba(255,20,60,0)');
      ledG.fillStyle=lg;ledG.beginPath();ledG.arc(ldx,ldy,4.4,0,6.283);ledG.fill();}
    var ledTex=srgb(new THREE.CanvasTexture(ledCv));
    var mTail=new THREE.MeshStandardMaterial({color:0xffffff,map:ledTex,emissiveMap:ledTex,emissive:0xffffff,emissiveIntensity:0.7,roughness:0.35});
    var mTail2=new THREE.MeshStandardMaterial({color:lin(0x30050c),emissive:lin(0xff2348),emissiveIntensity:0.7,roughness:0.4});
    var mDrs=new THREE.MeshStandardMaterial({color:0x0a0a0a,emissive:0x00ff66,emissiveIntensity:0.0,roughness:0.5});
    var tl=bx(0.03,0.075,0.12,mTail,-2.065,-0.25,0);tl.userData.keep=true;add(tl);
    [-1,1].forEach(function(sg){var b=bx(0.012,0.16,0.024,mTail2,-2.272+1.95,0.12,sg*(RS+0.007));b.userData.keep=true;rw.add(b);});
    var dl=bx(0.02,0.02,0.10,mDrs,-2.16+1.95,0.29,0);dl.userData.keep=true;rw.add(dl);
    g.userData.tailMat=mTail;g.userData.tailMat2=mTail2;g.userData.drsMat=mDrs;g.userData.bodyMat=mBody;g.userData.paintMats=[mBody,mPod,mCover,mNav];

    var helm=mk(new THREE.SphereGeometry(0.118,low?8:28,low?6:20),mHelm,0.30,0.170,0,0,0,0);helm.scale.set(1.12,0.98,0.94);helm.userData.keep=true;
    g.userData.helmet=helm;add(helm);
    var haloGrp=new THREE.Group();
    var haloPost=strut(0.97,0.07,0,0.74,0.245,0,0.020,mC);haloGrp.add(haloPost);g.userData.haloPost=haloPost;
    [-1,1].forEach(function(sg){haloGrp.add(tube3(0.74,0.245,0, 0.42,0.27,sg*0.27, 0.06,0.19,sg*0.205,0.026,mC));
      haloGrp.add(tube3(0.06,0.19,sg*0.205, 0.02,0.15,sg*0.21, 0.04,0.07,sg*0.21,0.024,mC));});
    add(haloGrp);g.userData.halo=haloGrp;

    // Wheels: 18in rims with flush aero covers, low-profile Pirellis. Rotating parts live in an
    // inner `spin` group (userData.wheels); fronts sit in steer groups (userData.steerW).
    var mSide=new THREE.MeshStandardMaterial({map:tyre(tyreCol),bumpMap:sidewallBump(),bumpScale:0.006,transparent:true,roughness:0.74,metalness:0.0,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    g.userData.setTyre=function(c){mSide.map=tyre(c);mSide.needsUpdate=true;};
    var wheelSpins=[],wheelSteers=[],corners=[];
    function addWheel(x,z,tw,steerable){
      var wg=new THREE.Group(),spin=new THREE.Group();
      var fs=(z>0)?1:-1,R=0.340,ri=0.226,hw=tw*0.50;
      // Bead, sidewall, rounded shoulder, slightly crowned tread; listed inner side first so it faces out.
      var tp=[],prof=[[ri,hw+0.002],[ri+0.040,hw+0.001],[R-0.046,hw-0.003],[R-0.026,hw-0.010],[R-0.012,hw-0.024],[R-0.005,hw-0.044],[R-0.001,hw*0.42]];
      prof.forEach(function(q){tp.push(new THREE.Vector2(q[0],-q[1]));});tp.push(new THREE.Vector2(R,0));prof.slice().reverse().forEach(function(q){tp.push(new THREE.Vector2(q[0],q[1]));});
      spin.add(mk(new THREE.LatheGeometry(tp,low?14:full?56:32),mT));
      spin.add(mk(new THREE.CylinderGeometry(ri-0.002,ri-0.002,tw*0.86,low?12:28),full?mRim:mT));
      spin.add(mk(new THREE.CircleGeometry(ri+0.004,48),mFace,0,fs*(hw-0.010),0,-fs*PI/2,0,0));
      if(full) spin.add(mk(new THREE.CylinderGeometry(0.036,0.040,0.026,6),mRimAcc,0,fs*(hw-0.004),0));
      spin.add(mk(new THREE.CircleGeometry(R-0.004,40),mSide,0,fs*(hw-0.002),0,-fs*PI/2,0,0));
      if(full){wg.add(mk(new THREE.CylinderGeometry(ri-0.035,ri-0.035,0.03,28),mDisc,0,-fs*(hw-0.02),0));wg.add(mk(new THREE.CylinderGeometry(0.095,0.095,0.05,20),mG,0,-fs*(hw-0.015),0));}
      mergeByMaterial(spin);wg.add(spin);wg.rotation.x=PI/2;wheelSpins.push(spin);
      var sgr=new THREE.Group();sgr.position.set(x,-0.22,z);sgr.add(wg);g.add(sgr);corners.push(sgr);if(steerable) wheelSteers.push(sgr);
    }
    addWheel(1.72,-0.76,0.288,true);addWheel(1.72,0.76,0.288,true);
    addWheel(-1.52,-0.735,0.380);addWheel(-1.52,0.735,0.380);
    g.userData.wheels=wheelSpins;g.userData.steerW=wheelSteers;g.userData.corners=corners;

    mergeByMaterial(g,0,0);mergeByMaterial(fw,2.9,1);mergeByMaterial(rw,-1.95,2);mergeByMaterial(haloGrp,0,0);
    g.userData.haloPost=haloGrp.children[0];
    add(decals);
    var hull=new THREE.Group();g.children.slice().forEach(function(o){if(corners.indexOf(o)<0) hull.add(o);});g.add(hull);g.userData.hull=hull;
    g.traverse(function(o){if(o.isMesh){var sh=!o.userData.isDecal&&o.material!==mTail&&o.material!==mTail2;o.castShadow=sh&&(full||[mBody,mPod,mCover,mNav,mC,mFl,mT].indexOf(o.material)>=0);o.receiveShadow=sh;}});
    return g;
  }

  // One-mesh, vertex-coloured version of the same car for the distance.
  var _farMat=null;
  function farCar(opts){
    var k='far'+opts.bodyColor+'_'+opts.accentColor;
    if(!CACHE[k]){
      var o2={};for(var q in opts)o2[q]=opts[q];o2.low=true;o2.envMap=null;var g=buildChassis(o2),pos=[],nor=[],col=[],v=new THREE.Vector3(),nm=new THREE.Matrix3(),pm=g.userData.paintMats;
      g.userData.decals.parent.remove(g.userData.decals);g.updateMatrixWorld(true);
      g.traverse(function(o){if(!o.isMesh||Array.isArray(o.material)||o.material.transparent) return;
        var ge=o.geometry.index?o.geometry.toNonIndexed():o.geometry,a=ge.attributes.position,b=ge.attributes.normal,c=pm.indexOf(o.material)>=0?lin(opts.bodyColor):o.material.map?new THREE.Color(0.018,0.018,0.020):o.material.color;nm.getNormalMatrix(o.matrixWorld);
        for(var i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);pos.push(v.x,v.y,v.z);v.fromBufferAttribute(b,i).applyMatrix3(nm).normalize();nor.push(v.x,v.y,v.z);col.push(c.r,c.g,c.b);}});
      var G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));G.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));G.setAttribute('color',new THREE.Float32BufferAttribute(col,3));CACHE[k]=G;
    }
    if(!_farMat){_farMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.62,metalness:0.05,side:THREE.DoubleSide});_farMat.userData.cm=1;_farMat.userData.env=1;}
    if(opts.envMap){_farMat.envMap=opts.envMap;}
    var m=new THREE.Mesh(CACHE[k],_farMat);m.castShadow=true;return m;
  }

  return {farCar:farCar,carbon:carbon,carbonNormal:carbonNormal,paintNormal:paintNormal,
          liveryFlank:liveryFlank,liveryFin:liveryFin,roundel:roundel,tyre:tyre,roundedBox:roundedBox,
          buildChassis:buildChassis,LIVERIES:LIVERIES,
          hex:hex,shade:shade,inkOn:inkOn};
})();
