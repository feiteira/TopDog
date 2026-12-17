uses ztools;
var
   cnt,c2:integer;
   r:integer;
   l:integer;
begin
     r:=25;
     l:=30;
     mcgadriver;
     for cnt:=100 to 130do LinhaH(0,319,cnt,azul,vga);
     for cnt:=0to 100do LinhaH(0,319,cnt,azul,vga);
     for cnt:=0 to 15 do circulo(300,20,cnt,branco,vga);
     for cnt:=130 to 160 do LinhaH(0,319,cnt,azul,vga);
     for c2:=0 to 319 do begin
         l:=(random(3)-1)+l;
         if random(6)=0 then inc(l);
         LinhaV(c2,l,130,castenho,vga);
         for cnt:=0 to 0 do PPixel(c2,random(l),branco,vga);
         if random(10)=0 then
                     for cnt:=0 to 0 do PPixel(c2,160-random(30),ciao,vga);
     end;
     for cnt:=0 to 5 do circulo(200,140,cnt,branco,vga);
     savescreen(vga,'bkceu.bk');
     rkey;
     closemcga;
end.