unit outros;
{###################}Interface{######################}
uses ztools,dos;
var
   RatoD:array[0..24]of byte;
   LastMouseX,LastMouseY:word;
Procedure InitDRato;
Procedure DrawMouse(mempos:word);
Procedure CleanMouse(mempos:word);

Function  LoadBox(x,y:integer;infocode,filename:string):byte;
Procedure LoadInfBox(x,y:integer;infocode,filename:string;mempos:word);
Function  OpenBox(x,y:integer;filtro:string):string;
{###################}Implementation{###################}
Procedure InitDRato;
var
   c:byte;
begin
     for c:=0 to 24 do ratoD[c]:=31+128;
   {    ratoD[lin*5+col]       }
     RatoD[0 ]:=0;{lin 0, col 0     [0..4,0..4]}{qnto sup.esq. }
     RatoD[4 ]:=0;{lin 0, col 4     [0..4,0..4]}{qnto sup.dir. }
     RatoD[6 ]:=0;{lin 1, col 1     [0..4,0..4]}
     RatoD[8 ]:=0;{lin 1, col 3     [0..4,0..4]}
     RatoD[12]:=128+63;{lin 2, col 2     [0..4,0..4]}{ponto do centro}
     RatoD[16]:=0;{lin 3, col 1     [0..4,0..4]}
     RatoD[18]:=0;{lin 3, col 3     [0..4,0..4]}
     RatoD[20]:=0;{lin 4, col 0     [0..4,0..4]}{qnto inf.esq. }
     RatoD[24]:=0;{lin 4, col 4     [0..4,0..4]}{qnto inf.dir. }
     { 000 }{0}
     {0 0 0}{1}
     {00 00}{2}
     {0 0 0}{3}
     { 000 }{4}
end;
Procedure DrawMouse(mempos:word);assembler;
asm
        mov ax,$03
        int $33
        mov LastMouseY, dx
        shr cx,1
        mov LastMouseX, cx
        sub dx,2
        sub cx,2
        mov es,mempos
        mov di,dx
        shl dx,6
        shl di,8
        add di,dx
        add di,cx
        xor cx,cx
        xor bx,bx
     @volta :
        mov ax,word ptr [RatoD+bx]
        mov dx,es:[di]
        xor ax,dx
        mov es:[di],ax
        add di,2
        add bx,2
        mov ax,word ptr [RatoD+bx]
        mov dx,es:[di]
        xor ax,dx
        mov es:[di],ax
        add di,2
        add bx,2
        mov al,byte ptr [RatoD+bx]
        mov dl,es:[di]
        xor al,dl
        mov es:[di],al
        inc bx
        add di,316{320-4}
        inc cx
        cmp cx,5
        jne @volta
end;
Procedure CleanMouse(mempos:word);assembler;
asm
        mov dx,LastMouseY
        sub dx,2
        mov cx,LastMouseX
        sub cx,2
        mov es,mempos
        mov di,dx
        shl dx,6
        shl di,8
        add di,dx
        add di,cx
        xor cx,cx
        xor bx,bx
     @volta :
        mov ax,word ptr [RatoD+bx]
        mov dx,es:[di]
        xor ax,dx
        mov es:[di],ax
        add di,2
        add bx,2
        mov ax,word ptr [RatoD+bx]
        mov dx,es:[di]
        xor ax,dx
        mov es:[di],ax
        add di,2
        add bx,2
        mov al,byte ptr [RatoD+bx]
        mov dl,es:[di]
        xor al,dl
        mov es:[di],al
        inc bx
        add di,316{320-4}
        inc cx
        cmp cx,5
        jne @volta
end;

Function LoadBox(x,y:integer;infocode,filename:string):byte;
{eu sei que esta func∆o est† dezoganizada , mas n∆o estou c/ vontade de a organizar}
var
   f:text;
   st:string;
   inf,op:array[0..6]of string;
   tamx,tamY:word;
   cnt,tmp,tmp2,tmp3,sel:byte;
begin
     savescreen(vga,'$LoadBox.J1S');
     assign(f,filename);
     reset(f);
     infocode:=UPSTR(infocode);
     repeat
           readln(f,st);
           st:=UPSTR(st);
     until st=infocode;
     asm
        xor ax,ax
        mov cnt,al
     end;
     repeat
           readln(f,inf[cnt]);
           if cnt=0 then tamX:=ord(inf[cnt][0])*8+x+20;
           inc(cnt);
     until (inf[cnt-1][1]<>'-')and(inf[cnt-1][2]<>'>');
     op[0]:=inf[cnt-1];
     tmp2:=cnt-2;
     tamY:=(cnt-2)*8+28+y;
     cnt:=1;
     repeat
           readln(f,op[cnt]);
           inc(cnt);
     until (op[cnt-1][1]<>':')and(op[cnt-1][2]<>')');
     tmp3:=cnt-2;
     tamy:=(cnt-2)*8+tamy;
       limpaarea(x,y,tamx,tamy,cinzaclaro,vga);
       rectangulo(x  ,y  ,tamx  ,tamy ,branco,vga);
       rectangulo(x+3,y+3,tamx-3,tamy-3,cinzaescuro,vga);
     cortexto:=47;
     for tmp:=0 to tmp2 do
         TWrite(x+8,y+8+tmp*8,inf[tmp],fnt,vga);
     cortexto:=40;
     for tmp:=0 to tmp3 do
         TWrite(x+8,y+8+(tmp+tmp2+1)*8,op[tmp],fnt,vga);
         asm xor al,al
             mov sel,al end;
         st:=op[0][1]+op[0][2];
         showmouse;
         while botaoprimido do;
     repeat
           cortexto:=40;
           wr;
           for tmp:=0 to tmp3 do begin
               TWrite(x+8,y+8+(tmp+tmp2+1)*8,op[tmp],fnt,vga);
               if mouseinbox(x+8,y+8+(tmp+tmp2+1)*8,x+ord(op[tmp][0])*8+8,y+16+(tmp+tmp2+1)*8)then
                  sel:=tmp;
           end;
           cortexto:=amarelo;
           TWrite(x+8,y+8+(sel+tmp2+1)*8,st,fnt,vga);
     until botaoprimido;
     hidemouse;
     LoadBox:=sel;
     close(f);
     loadscreen(vga,'$LoadBox.J1S');
end;
Procedure LoadInfBox(x,y:integer;infocode,filename:string;mempos:word);
var
   f:text;
   st:string;
   infos:array[0..9]of string;
   cnt,nstrs,tmp:byte;
   tamx,tamy:word;
begin
     savescreen(vga,'$InfBox.J1S');
     infocode:=upstr('*'+infocode);
     assign(f,filename);
     reset(f);
     repeat
           readln(f,st);
           st:=upstr(st);
     until st=infocode;
     cnt:=0;
     readln(f,infos[cnt]);
     while infos[cnt][1]<>'*' do begin
           inc(cnt);
           readln(f,infos[cnt]);
     end;
     NStrs:=cnt-1;
     tamy:=(cnt)*8+20+y;
     tmp:=length(infos[0]);
     for cnt:=0 to NSTRs do
         if length(infos[cnt])>tmp then tmp:=ord(infos[cnt][0]);
     tamx:=tmp*8+20+x;
       limpaarea(x,y,tamx,tamy,54,vga);
       rectangulo(x  ,y  ,tamx  ,tamy ,53,vga);
       rectangulo(x+3,y+3,tamx-3,tamy-3,azul,vga);
       Cortexto:=43;
     for cnt:=0 to NStrs do
         TWrite(x+8,y+10+cnt*8,infos[cnt],fnt,mempos);
     close(f);
     while not(kpressed or botaoprimido)do;
     loadscreen(vga,'$InfBox.J1S');
     while botaoprimido do;;;
     while kpressed do rkey;
end;
Function  OpenBox(x,y:integer;filtro:string):string;
var
   Files:array[0..199]of string[12];
   DirInfo: SearchRec;
   cnt:byte;
   NFiles:byte;
   UP,Down:string[12];
begin
 cnt:=0;
 FindFirst(filtro, Archive, DirInfo);
 if DosError <>0 then begin
    OpenBox:='';Exit;
 end;
 Files[cnt]:=DirInfo.Name;
 while DosError = 0 do
 begin
   FindNext(DirInfo);
   inc(cnt);
   Files[cnt]:=DirInfo.Name;
 end;
   UP:=#24+#24+#24+#24+#24+#24+#24+#24+#24+#24+#24+#24;
 Down:=#25+#25+#25+#25+#25+#25+#25+#25+#25+#25+#25+#25;
   NFiles:=cnt;
   cnt:=0;
   savescreen(vga,'$OpenBox.J1S');
   repeat
         drawmouse(vga);
         wr;
         limpaarea(x,y,x+126,y+28,preto,vga);
         box3d(x,y,x+126,y+28,false,vga);
         cortexto:=vermelho;
         TWrite(x+10,y+2,UP,fnt,vga);
         cortexto:=amarelo;
         TWrite(x+10,y+10,Files[cnt],fnt,vga);{24 e 25}
         cortexto:=vermelho;
         TWrite(x+10,y+18,Down,fnt,vga);

         cortexto:=roxo;
         Button(x+106,y+9,'OK',true,vga);

         if mouseinbox(x+10,y+2,x+106,y+10)then begin
            cortexto:=verde;
            TWrite(x+10,y+2,UP,fnt,vga);
            if botaoprimido then begin{Pra cima}
               if cnt=0 then cnt:=NFiles;
               dec(cnt);
            end;
         end;
         if mouseinbox(x+10,y+18,x+106,y+26)then begin
            cortexto:=verde;
            TWrite(x+10,y+18,Down,fnt,vga);
            if botaoprimido then begin{Pra baixo}
               inc(cnt);
               if cnt=NFiles then cnt:=0;
            end;
         end;
         if mouseinbox(x+106,y+9,x+122,y+17)then begin
            cortexto:=roxo;
            Button(x+106,y+9,'OK',false,vga);
            if botaoprimido then break;
         end;
         while botaoprimido do ;
   until false;
   loadscreen(vga,'$OpenBox.J1S');
   OpenBox:=Files[cnt];
end;

End.
