// A very "average" EO dashboard sketch (control for the average)
H.rect(40,40,920,80,M.ink); H.text(70,95,'EO Dashboard',46); H.text(760,95,'login',30);
H.rect(40,140,220,620,M.ink); H.text(70,190,'Layers',38);
['NDVI','Fires','Floods','Land cover'].forEach((s,i)=>{H.rect(70,220+i*60,26,26,M.ink);H.text(110,243+i*60,s,32);});
H.rect(280,140,680,420,M.ink); H.text(560,360,'MAP',70,M.blue);
H.rect(280,580,680,180,M.ink); H.text(300,620,'time series',30);
H.curve([[310,730],[400,680],[480,710],[580,640],[700,690],[800,630],[930,660]],M.green,{strokeWidth:4});
H.text(70,830,'search location...',32,'#777');
