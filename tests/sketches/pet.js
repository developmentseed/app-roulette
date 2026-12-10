// SATAGOTCHI: a pet satellite (two screens, arrow between)
H.text(40,70,'SATAGOTCHI',62,M.ink,-3);
H.rect(40,110,360,640,M.ink);              // phone 1
H.circle(220,330,150,M.blue,{fill:M.blue,fillStyle:'hachure',fillWeight:1.5,hachureGap:9});
H.text(185,340,'earth',30,M.green,0);
H.ellipse(220,330,300,170,M.ink,{strokeWidth:2,strokeLineDash:[10,10]});
H.rect(330,215,46,30,M.ink,{fill:M.yellow,fillStyle:'solid'}); H.line(300,230,330,230); H.line(376,230,406,230);
H.rect(270,222,30,16,M.blue,{fill:M.blue,fillStyle:'cross-hatch'}); H.rect(376,222,30,16,M.blue,{fill:M.blue,fillStyle:'cross-hatch'});
H.text(340,238,'^ ^',22,M.ink,0); H.text(300,190,'its me!!',28,M.red,8);
H.text(70,480,'battery',26); H.rect(160,462,180,24,M.ink); H.rect(162,464,120,20,M.green,{fill:M.green,fillStyle:'solid'});
H.text(70,525,'happy',26); H.rect(160,507,180,24,M.ink); H.rect(162,509,60,20,M.red,{fill:M.red,fillStyle:'solid'});
H.rect(70,560,140,60,M.orange); H.text(85,600,'FEED SUN',30,M.orange);
H.rect(230,560,140,60,M.blue); H.text(240,600,'WIPE LENS',30,M.blue);
H.rect(70,640,300,80,M.red,{strokeWidth:4}); H.text(115,693,'SNAP LISBON!',42,M.red);
H.arrow(380,680,560,560,M.ink); H.text(420,650,'tap',30,M.ink,-30);
H.rect(580,110,360,640,M.ink);             // phone 2
H.text(610,170,'your photo :)',38);
H.rect(610,200,300,300,M.ink);
for(let i=0;i<6;i++)for(let j=0;j<6;j++) if((i*7+j*3)%4===0) H.rect(612+i*50,202+j*50,48,48,[M.blue,M.green,M.orange,M.red][(i+j)%4],{fill:[M.blue,M.green,M.orange,M.red][(i+j)%4],fillStyle:'hachure',hachureGap:6,strokeWidth:1.5});
H.curve([[610,430],[700,410],[800,450],[910,420]],M.blue,{strokeWidth:6});
H.text(640,540,'pixely is ok! its from space',28,M.ink,-2);
H.text(620,610,'+ fun fact about lisbon',30,M.purple);
H.rect(640,650,240,60,M.green); H.text(690,690,'again!',36,M.green);
H.text(450,840,'if you ignore it, it drifts off into space :( ',34,M.red,-1);
