// THE EARTH IS A RECORD: weird, single screen
H.text(80,90,'THE EARTH IS A RECORD',72,M.ink,-1);
for(let r=90;r<=330;r+=34)H.circle(430,470,r*2,M.ink,{strokeWidth:2,roughness:2.2});
H.circle(430,470,130,M.red,{fill:M.red,fillStyle:'solid'});
H.text(385,480,'EARTH',34,'#fff',0);
H.path('M840 160 L 860 140 L 880 160 L 870 180 Z',M.ink,{fill:M.ink,fillStyle:'solid'});
H.line(860,170,800,560,M.ink,{strokeWidth:7}); H.line(800,560,700,600,M.ink,{strokeWidth:7});
H.rect(680,590,40,30,M.ink,{fill:M.orange,fillStyle:'solid'});
H.text(870,260,'needle',28,M.ink,80);
[[250,300],[600,350],[520,700],[230,620],[650,520]].forEach(([x,y],i)=>{H.rect(x-12,y-8,24,16,M.blue,{fill:M.blue,fillStyle:'solid'});});
H.text(130,300,'sats',28,M.blue,-10);
H.arrow(500,790,330,800,M.green); H.text(510,800,'spin it with ur finger',34,M.green);
H.text(560,860,'each satellite = a note 🎵   night side = slower + lower',30,M.purple);
H.text(740,410,'DROP',40,M.orange,-8); H.text(740,450,'THE NEEDLE',40,M.orange,-8);
