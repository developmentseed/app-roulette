// NATA FROM SPACE: find pastéis de nata on a Lisbon map before clouds roll in
H.text(60,80,'NATA FROM SPACE',66,M.orange,-2);
H.text(560,75,'you are a satellite!',36,M.ink,3);
H.rect(60,120,880,560,M.ink,{strokeWidth:4});
for(let i=0;i<9;i++)H.line(60+i*100+((i*37)%30),130,40+i*100+((i*53)%40),560,'#666',{strokeWidth:1.8});
for(let j=0;j<5;j++)H.line(70,150+j*90,930,170+j*85,'#666',{strokeWidth:1.8});
H.path('M60 590 C 250 540, 450 640, 650 580 S 900 560, 940 600 L 940 680 L 60 680 Z',M.blue,{fill:M.blue,fillStyle:'hachure',hachureGap:10,fillWeight:2});
H.text(420,650,'TEJO',40,'#fff',0);
H.line(300,520,330,690,M.red,{strokeWidth:6}); H.line(330,520,360,690,M.red,{strokeWidth:6}); H.text(250,510,'bridge',26,M.red);
[[180,230],[420,300],[700,210],[820,420],[530,470]].forEach(([x,y])=>{H.circle(x,y,40,M.orange,{fill:M.yellow,fillStyle:'solid'});H.circle(x,y,18,M.orange,{fill:M.orange,fillStyle:'solid'});});
H.text(840,390,'nata!',26,M.orange,10);
[[300,200,240,110],[640,350,260,130]].forEach(([x,y,w,h])=>H.ellipse(x,y,w,h,'#9aa',{fill:'#cfd6da',fillStyle:'solid',strokeWidth:2}));
H.text(600,360,'CLOUDS move →',30,'#567');
H.rect(720,700,220,70,M.ink); H.text(745,750,'⏱ 0:45',44);
H.rect(60,700,220,70,M.ink); H.text(85,750,'3 / 10 🥧',44);
H.text(320,745,'tap to zoom + find natas',32,M.ink);
H.text(80,840,'when time is up: "your satellite found 7 natas = 1.4 kcal of science"',30,M.purple,-1);
