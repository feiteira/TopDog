
   Procedure LoadIMG(fn:string;Var tmp:img);
   var
      f:file of img;
   begin
        assign(f,fn);
           {$I-}
           reset(f);
           {$I+}
        writeln('Carregando :',fn);
        delay(00);
        read(f,tmp);
        close(f);
   end;
   Procedure LoadImgs;
   Begin
        LoadIMG('Padrao01.img',Padrao[1]);
        LoadIMG('Padrao02.img',Padrao[2]);
        LoadIMG('Padrao03.img',Padrao[3]);
        LoadIMG('SuperDog.img',SuperDog);
        LoadIMG('Balas001.img',Balas[1]);
        LoadIMG('Balas002.img',Balas[2]);
        LoadIMG('Balas003.img',Balas[3]);
        LoadIMG('Bonus001.img',Bonus[1]);
        LoadIMG('Bonus002.img',Bonus[2]);
        LoadIMG('Bonus003.img',Bonus[3]);
        LoadIMG('Bonus004.img',Bonus[4]);
        LoadIMG('Bonus005.img',Bonus[5]);
        LoadIMG('Saude.img',Saude);
        LoadIMG('Inimigo1.img',Inimigo[1]);
        LoadIMG('Inimigo2.img',Inimigo[2]);
        LoadIMG('Inimigo3.img',Inimigo[3]);
        LoadIMG('Boss0001.img',Boss[1]);
        LoadIMG('Boss0002.img',Boss[2]);
        LoadIMG('Boss0003.img',Boss[3]);
   end;
   Procedure ShowIMGxy(x,y:integer;Var tmp:img;MemPos:word);
   var
      {cx,cy:integer;
      iseg,iofs,}nx,ny:word;
   begin
{iseg:=seg(tmp);iseg:=seg(tmp);for cx:=1 to 16 do for cy:=1 to 16 do begin if tmp.tab[cx,cy]<>0 then
                                   putpixel(x+cx-1,y+cy-1,tmp.tab[cx,cy],MemPos);end;end;}
      asm
       push ds
        mov ds,mempos
       les di,tmp
        mov nx,16
        mov ny,16
        add di,3
        mov si,y
        mov bx,si
        shl si,6
        shl bx,8
        add si,bx
        add si,x{SI:=y1*320+x1}
        mov dx,si
        xor cx,cx
@VoltaY :{cnty = cx}
        xor bx,bx
@VoltaX :{cntx = bx}
        mov si,bx
        mov ax,si
        shl si,6
        shl ax,8
        add si,ax
        add si,cx
        add si,dx{si:=((cntx*320)+cnty)+(y1*320+x1)}
        mov al,es:[di]
        cmp al,0
        je @LitleJump
        mov ds:[si],al
       @LitleJump :
        inc di
        inc bx
        cmp bx,nx
        jne @VoltaX
        inc cx
        cmp cx,ny
        jne @VoltaY
       pop ds
        end;
End;
   Procedure ShowIMGxyRL(x,y:integer;Var tmp:img;MemPos:word;forright:boolean);
{   var
      cx,cy:integer;
   begin
      for cy:=1 to 16 do
      for cx:=1 to 16 do
      if tmp.tab[cx,cy]<>0 then
         if forright then
            putpixel(x+cx-1,y+cy-1,tmp.tab[cx,cy],MemPos)
         else
            putpixel(x+(17-cx)-1,y+cy-1,tmp.tab[cx,cy],MemPos)
end;}
     var
        nx,ny:word;
     begin
      asm
       push ds
        mov ds,mempos
       les di,tmp
        mov nx,16
        mov ny,16
        add di,3
        mov si,y
        mov bx,si
        shl si,6
        shl bx,8
        add si,bx
        add si,x{SI:=y1*320+x1}
        mov dx,si
        xor cx,cx
        cmp forright,0
        jne @ToLeft
@ToRight :
@VoltaY :{cnty = cx}
        xor bx,bx
@VoltaX :{cntx = bx}
        mov si,bx
        mov ax,si
        shl si,6
        shl ax,8
        add si,ax
        mov ax,17
        sub ax,cx
        add si,ax
        add si,dx{si:=((cntx*320)+cnty)+(y1*320+x1)}
        mov al,es:[di]
        cmp al,0
        je @LitleJump
        mov ds:[si],al
       @LitleJump :
        inc di
        inc bx
        cmp bx,nx
        jne @VoltaX
        inc cx
        cmp cx,ny
        jne @VoltaY
        cmp ax,ax
        je @Fim
@ToLeft :
@VoltaYLF :{cnty = cx}
        xor bx,bx
@VoltaXLF :{cntx = bx}
        mov si,bx
        mov ax,si
        shl si,6
        shl ax,8
        add si,ax
        add si,cx
        add si,dx{si:=((cntx*320)+cnty)+(y1*320+x1)}
        mov al,es:[di]
        cmp al,0
        je @LitleJump2
        mov ds:[si],al
       @LitleJump2 :
        inc di
        inc bx
        cmp bx,nx
        jne @VoltaXLF
        inc cx
        cmp cx,ny
        jne @VoltaYLF
       @Fim :
       pop ds
        end;
End;

    Procedure PutIMGXY(x,y:integer;tmp:integer;memPos:word);
    Var
       tmpimg:img;
    begin
         Case tmp of
              1 :tmpimg:=SuperDog;
              2 :tmpimg:=Inimigo[1];
              3 :tmpimg:=Inimigo[2];
              4 :tmpimg:=Inimigo[3];
              5 :tmpimg:=Boss[1];
              6 :tmpimg:=Boss[2];
              7 :tmpimg:=Boss[3];
              8 :tmpimg:=Balas[1];
              9 :tmpimg:=Balas[2];
              10:tmpimg:=Balas[3];
              11:tmpimg:=Bonus[1];
              12:tmpimg:=Bonus[2];
              13:tmpimg:=Bonus[3];
              14:tmpimg:=Saude;
              else tmpimg:=Padrao[tmp-14];
         end;
         ShowIMGXY((x-1)*16,(y-1)*16,tmpimg,MemPos);
    end;
    Procedure PutIMGXYRL(x,y:integer;tmp:integer;memPos:word;forRight:boolean);
    Var
       tmpimg:img;
{       Procedure Sxy(_x,_y:integer);
       var
          cx,cy:integer;
       begin
            if ForRight then
               for cx:=1 to 16 do
                   for cy:=1 to 16 do begin
                       if tmpimg.tab[cx,cy]<>0 then putpixel(_x+cx-1,_y+cy-1,tmpimg.tab[cx,cy],MemPos);
            end
            else
                for cx:=1 to 16 do
                    for cy:=1 to 16 do begin
                        if tmpimg.tab[cx,cy]<>0 then putpixel(_x+(16-cx)-1,_y+cy-1,tmpimg.tab[cx,cy],MemPos);
            end
       end;}
    begin
         Case tmp of
              1 :tmpimg:=SuperDog;
              2 :tmpimg:=Inimigo[1];
              3 :tmpimg:=Inimigo[2];
              4 :tmpimg:=Inimigo[3];
              5 :tmpimg:=Boss[1];
              6 :tmpimg:=Boss[2];
              7 :tmpimg:=Boss[3];
              8 :tmpimg:=Balas[1];
              9 :tmpimg:=Balas[2];
              10:tmpimg:=Balas[3];
              11:tmpimg:=Bonus[1];
              12:tmpimg:=Bonus[2];
              13:tmpimg:=Bonus[3];
              14:tmpimg:=Saude;
              else tmpimg:=Padrao[tmp-14];
         end;
         ShowIMGxyRL{sxy}((x-1)*16,(y-1)*16,tmpimg,mempos,forright);
    end;
    Procedure MenuBaixo;
    var
       cnt,cnt2:integer;
    Begin
         ShowIMGXY(  2,159,Balas[1],s);
         ShowIMGXY( 22,160,Balas[2],s);
         ShowIMGXY( 38,160,Balas[3],s);
         ShowIMGXY( 57,159,Saude,s);
         for cnt:=1 to 20 do Hline(0,319,200-cnt,green,s);
         {Balas}
         for cnt:=1 to NBalas[1]div 10 do begin
             Hline(2,18,200-cnt,red,s);
         end;
         for cnt:=1 to NBalas[2]div 10 do begin
             Hline(22,38,200-cnt,red,s);
         end;
         for cnt:=1 to NBalas[3]div 10 do begin
             Hline(42,58,200-cnt,red,s);
         end;

         for cnt:=1 to NBalas[1]mod 10 do begin
             Hline(16,18,200-cnt*2,blue,s);
         end;
         for cnt:=1 to NBalas[2]mod 10 do begin
             Hline(36,38,200-cnt*2,blue,s);
         end;
         for cnt:=1 to NBalas[3]mod 10 do begin
             Hline(56,58,200-cnt*2,blue,s);
         end;
         {Energia}
         for cnt:=1 to Energia div 10 do begin
             Hline(60,76,200-cnt,red,s);
         end;
         for cnt:=1 to Energia mod 10 do begin
             Hline(62,74,200-cnt*2,yellow,s);
         end;
    end;
    Procedure Tiro.seTTiro(x,y,tt:byte;ed,eu:boolean);
    Begin
         if (not on)and((NBalas[tt]>0)or (not eu)) then begin
         if eu then dec(NBalas[tt]);
            pos:=0;
            if ed then TX:=x+1 else TX:=x-1;
            TY:=y;
            TType:=tt;
            EsqDir:=ed;
            on:=true;
         end else if (NBalas[tt]<1)and eu Then begin
             sound(4000);
             delay(100);
             nosound;
         end;
    End;
    Procedure Tiro.Mov;
    Var
       c,cntx,cnty:byte;
    Begin
    if not on then exit ;
         if (Mapa[tx,ty]>14) then on :=false;
         if (Mapa[tx,ty] in [2..7])or((tx=px)and(ty=py)) then begin
            on:=False;
            if (tx=px)and(ty=py)then begin
               if TType=1 then Energia:=Energia-20-random(5);
               if TType=2 then Energia:=Energia-50-random(5);
               if TType=3 then Energia:=(Energia div 2)-10-random(5);
            end
            else
            if (Mapa[tx,ty] in [2..7]) then begin
                c:=0;
                for cntx:=1 to 20 do
                    for cnty:=1 to 10 do
                        if Mapa[cntx,cnty]in [2..7]then begin
                           inc(c);
                           if (cntx=tx)and(cnty=ty)and Enemy[c].vivo then begin
                              if TType=1 then Enemy[c].Enr:=Enemy[c].Enr-20-random(5);
                              if TType=2 then Enemy[c].Enr:=Enemy[c].Enr-50-random(5);
                              if TType=3 then Enemy[c].Enr:=(Enemy[c].Enr div 2)-10-random(5);
                              if Enemy[c].Enr<1 then Enemy[c].vivo:=False
                           end
                              else
                              if Enemy[c].vivo=False then on:=true;
                        end;
            end;
            if pos=0 then on:=False;
         end;
         if on then begin
            if (tx-1)*16+pos>0 then ShowIMGXYrl((tx-1)*16+pos,(ty-1)*16,B[TType],s,EsqDir);
            if EsqDir then begin
               inc(pos);
               if pos=16 then begin
                  pos:=0;
                  inc(tx);
                  if Mapa[tx,ty]>14 then on :=false;
                  if tx=20 then on:=false;
               end
            end else begin
               dec(pos);
               if pos=-16 then begin
                  pos:=0;
                  dec(tx);
                  if Mapa[tx,ty]>14 then on:=false;
                  if tx=0 then on:=false;
               end
            end;
         end;
    End;
    Procedure EnemyType.Shot;
    Begin
    if vivo then
         if ex<px then
            Tir.SetTiro(ex,ey,t,True,False)
         else
            Tir.SetTiro(ex,ey,t,False,False)
    End;
    Procedure EnemyType.Continue;
    Begin
              Tir.mov;
    End;
    Procedure ShowMap(M:Map;memPos:word);
    var
       cntx,cnty,cnt:byte;
    begin
         cnt:=0;
         for cntx:=1 to 20 do
             for cnty:=1 to 10 do
                 if M[cntx,cnty]<>0 then
                    if M[cntx,cnty] in [2..7]then begin
                       inc(cnt);
                       if Enemy[cnt].vivo then
                            if cntx>=px then
                               PutIMGXYrl(cntx,cnty,M[cntx,cnty],MemPos,False)
                            else
                                PutIMGXYrl(cntx,cnty,M[cntx,cnty],MemPos,True);
                    end else
                      PutIMGXY(cntx,cnty,M[cntx,cnty],MemPos);
         MenuBaixo;
    end;
   Procedure SavePall;
    Var
       cnt:integer;
    Begin
         For cnt:=0 to 255 do GetPal(cnt,Pall[cnt,1],Pall[cnt,2],Pall[cnt,3]);
    End;
            Procedure FadeOut(at:byte);
            Var
            r,g,b:byte;
            counter,counter2:byte;
            begin
                 for counter:=1 to 63 do begin
                     for counter2:=0 to 255 do begin
                         getpal(counter2,r,g,b);
                         if r>0 then dec(r);
                         if g>0 then dec(g);
                         if b>0 then dec(b);
                         pal(counter2,r,g,b);
                         while keypressed do readkey;
                     end;
                         delay(at);
                 end;
            end;
            Procedure FadeIn(at:byte);
            Var
            r,g,b:byte;
            counter,counter2:byte;
            begin
                 for counter:=1 to 63 do begin
                     for counter2:=0 to 255 do begin
                         getpal(counter2,r,g,b);
                         if r<Pall[counter2,1] then inc(r);
                         if g<Pall[counter2,2] then inc(g);
                         if b<Pall[counter2,3] then inc(b);
                         pal(counter2,r,g,b);
                         while keypressed do readkey;
                     end;
                         delay(at);
                 end;
            end;

    Procedure MovAll;
    Var
           cntx,cnty,tt,tcnt:byte;
    Begin
              TS.mov;
              tcnt:=0;
              for cntx:=1 to 20 do
                  for cnty:=1 to 10 do
                      if Mapa[cntx,cnty] in [2..7] then begin
                         inc(tcnt);
                         if cnty=py then begin
                            if Mapa[cntx,cnty]in [2..4]then tt:=Mapa[cntx,cnty]-1 else tt:=Mapa[cntx,cnty]-4;
                               Enemy[tcnt].shot
                         end;
                      end;
              For tcnt:=1 to 10 do Enemy[tcnt].Continue;
    End;
    Procedure Jump(n:integer);
    Var
     cx,cy,tmp:integer;
     _py:integer;
     tcnt:byte;
    Begin
         _py:=py;
         tmp:=py;
         for cy:=py to tmp+n-1 do if (Mapa[px,_py-1]<15) then begin
             dec(_py)
         end else break;

         inc(_py);
       while _py<=py do begin
             movall;
             for cy:=16 downto 0 do begin
                 cls(s,0);
                 Line(0,160,319,160,15,s);
                 ShowMap(Mapa,s);
                 TS.Mov;For tcnt:=1 to 10 do Enemy[tcnt].Continue;
                 ShowIMGXYrl((px-1)*16,cy+(py-2)*16,SuperDog,s,Turnright);
                 if wr then Waitretrace;
                 Flip(s,vga);
             end;
             dec(py);
       end;
    end;

    Procedure MakeSCR;
    Var
           cntx,cnty,tmp,cnt,tt,tcnt:byte;
(*        Procedure MoveEnemys;
        var
           cntx,cnty,tmp,cnt,tt,tcnt:byte;
        Begin
            {Este codigo faz com que os inimigos presigam o supercao}
             for cntx:=1 to 20 do
                 for cnty:=1 to 10 do
                     if Mapa[cntx,cnty] in [2..7] then begin
                        if cntx<px then begin
                           tmp:=Mapa[cntx,cnty];
                           if Mapa[cntx+1,cnty]<15 then begin
                              Mapa[cntx,cnty]:=0;
                              Mapa[cntx+1,cnty]:=tmp;
                           end;
                        end else
                        if cntx>px then begin
                           tmp:=Mapa[cntx,cnty];
                           if Mapa[cntx-1,cnty]<15 then begin
                              Mapa[cntx,cnty]:=0;
                              Mapa[cntx-1,cnty]:=tmp;
                           end;
                        end;
                     end;
             for cntx:=1 to 20 do
                 for cnty:=1 to 10 do
                     if Mapa[cntx,cnty] in [2..7] then begin
                           cnt:=cnty;
                           while Mapa[cntx,cnt+1]<15 do inc(cnt);
                           tmp:=Mapa[cntx,cnty];
                           Mapa[cntx,cnty]:=0;
                           Mapa[cntx, cnt]:=tmp;
                     End;
             }

        End; *)

    Begin
              cls(s,0);
              ShowMap(Mapa,s);
              Line(0,160,319,160,15,s);
              MenuBaixo;
              PutIMGxyrl(px,py,1,s,TurnRight);
              movall;
              if wr then Waitretrace;
              flip(s,vga);
    End;
    Procedure ChangeMap(n:byte);
    Var
       cnt,cntx,cnty:byte;
    Begin
         SCRACT:=n;
         FadeOut(30);
         Mapa:=LevMap[n];
         cnt:=0;
         for cntx:=1 to 20 do
             for cnty:=1 to 10 do
                 if Mapa[cntx,cnty]in [2..7] then begin
                    inc(cnt);
                    Enemy[cnt].vivo:=True;
                    Enemy[cnt].EX:=cntx;
                    Enemy[cnt].EY:=cnty;
                    if Mapa[cntx,cnty]<5 then Enemy[cnt].t:=Mapa[cntx,cnty]-1
                    else Enemy[cnt].t:=Mapa[cntx,cnty]-4;
                    if Mapa[cntx,cnty]<5 then Enemy[cnt].Enr:=EnemyENR[Mapa[cntx,cnty]-1]
                    else Enemy[cnt].Enr:=BossENR[Mapa[cntx,cnty]-4];
                 end;
         for cnt:=1 to 10 do Enemy[cnt].tir.on:=false;
         TS.on:=False;
         MakeSCR;
         FadeIn(30);
    End;
    Function AllDead:Boolean;
    Var
       cnt:byte;
       ad:boolean;
    Begin
         AD:=True;
         For cnt:=1 to 10 do
             if Enemy[cnt].Vivo then BEGIN
                AD:=False;
                BREAK;
         END;
             AllDead:=ad;
    End;
    Procedure Cair;
    Var
     cy:integer;
     ch:char;
     tcnt:byte;
             Procedure Check;
             Begin
              if Mapa[px,py] in [8..14] Then Begin
                 Case Mapa[px,py] of
                      8:if NBalas[1]<200 then inc(NBalas[1],20);
                      9:if NBalas[2]<200 then inc(NBalas[2],10);
                     10:if NBalas[3]<200 then inc(NBalas[3],5);
                     11:inc(pontos,10);
                     12:inc(pontos,50);
                     13:inc(pontos,100);
                     14:if Energia<200 then inc(Energia,5);
                 end;
                 if NBalas[1]>200 then NBalas[1]:=200;
                 if NBalas[2]>200 then NBalas[2]:=200;
                 if NBalas[3]>200 then NBalas[3]:=200;
                 if Energia  >200 then Energia:=200;
                 Mapa[px,py]:=0;
              End;
             end;
    Begin
           ch:=#0;
       if px=0  then px:=1;
       if px=21 then px:=20;
       Check;
       if keypressed then while keypressed do ch:=readkey;
       Case upcase(ch) of
            #75:if px>1  then if Mapa[px-1,py]<15 then
                   if TurnRight Then TurnRight:=False else
                      dec(px,1);
            #77:if px<21 then begin
                   if (px=20) and (SCRAct<NScreens) then begin
                      px:=1;
                      Inc(SCRAct);
                      ChangeMap(SCRAct);
                      exit;
                   end;
                   if Mapa[px+1,py]<15 then begin
                         if not TurnRight then TurnRight:=True else
                            inc(px,1);
                   end;
                end;
            'A':TS.SetTiro(px,py,1,TurnRight,True);
            'S':TS.SetTiro(px,py,2,Turnright,True);
            'D':TS.SetTiro(px,py,3,Turnright,True);
       end;
       ch:=#0;
       {quando cai}
       while Mapa[px,py+1]<15 do begin
       MovAll;
       if keypressed then while keypressed do ch:=readkey;
       Case ch of
            #75:if px>1  then if Mapa[px-1,py]<15 then
                   if TurnRight Then TurnRight:=False else
                      dec(px,1);
            #77:if px<21 then if Mapa[px+1,py]<15 then
                   if not TurnRight then TurnRight:=True else begin
                      if (px=20) and (SCRAct<NScreens) then begin
                         px:=1;
                         Inc(SCRAct);
                         ChangeMap(SCRAct);
                      end
                      else
                      inc(px,1);
                   end;
                   'A':TS.SetTiro(px,py,1,TurnRight,True);
                   'S':TS.SetTiro(px,py,2,Turnright,True);
                   'D':TS.SetTiro(px,py,3,Turnright,True);
       end;
       ch:=#0;
       if Mapa[px,py+1]>14 then exit;
       Check;
             for cy:=0 to 16 do begin
                 cls(s,0);
                 Line(0,160,319,160,15,s);
                 ShowMap(Mapa,s);
                 TS.Mov;For tcnt:=1 to 10 do Enemy[tcnt].Continue;
                 if  wr then Waitretrace;
                 ShowIMGXYrl((px-1)*16,cy+(py-1)*16,SuperDog,s,Turnright);
                 Flip(s,vga);
             end;
             inc(py);
       end;
    End;
    Procedure LoadSCR(ST:string;Var Mapa:Map);
    Var
       F:Text;
       tmp:string;
                  Procedure FromLineToTab(nl:byte;s:string);
                  Var
                     cnt:integer;
                  Begin
                       for cnt:=1 to 20 do begin
                           if s[cnt+10]<> ' ' then Mapa[cnt,nl]:=ord(s[cnt+10])-ord('@')
                           Else Mapa[cnt,nl]:=0;
                       end;
                  End;
    Begin
         Assign(F,st);
         Reset(F);
         While Not eof(f) do begin
               Readln(f,tmp);
               If tmp[1]<> ';' then begin
                  tmp:=UPSTR(tmp);
                  if tmp[7]='#' then begin
                     Case tmp[8] of
                          '1':FromLineToTab(1,tmp);
                          '2':FromLineToTab(2,tmp);
                          '3':FromLineToTab(3,tmp);
                          '4':FromLineToTab(4,tmp);
                          '5':FromLineToTab(5,tmp);
                          '6':FromLineToTab(6,tmp);
                          '7':FromLineToTab(7,tmp);
                          '8':FromLineToTab(8,tmp);
                          '9':FromLineToTab(9,tmp);
                          '0':FromLineToTab(10,tmp);
                     end;
                  end;
               end;
         end;
         Close(F);
    End;
    Procedure LoadLevel(st:string);
    Var
       F:Text;
       tmp,tmp2:string;
       erro:integer;
       Function EntreAspas(s:string):String;
       Var
          cnt:integer;
          nAspas:byte;
          p1,p2:byte;
          ts:string;
       Begin
            ts:='';
            p1:=0;
            p2:=0;
            EntreAspas:='#ERRO - NÆo foram encontradas aspas';
            nAspas:=0;
            for cnt:=1 to ord(s[0]) do if s[cnt]='"' then Inc(nAspas);
            If nAspas>=2 then begin
               p1:=1;p2:=1;
               While s[p1]<>'"' do inc(p1);
               p2:=p1+1;
               While s[p2]<>'"' do inc(p2);
               For cnt:=p1+1 to p2-1 do ts:=ts+s[cnt];
               EntreAspas:=ts;
            end;
       End;
    Begin
         Assign(F,st);
         Reset(F);
         While Not eof(f) do begin
               Readln(f,tmp);
               If tmp[1]<> ';' then begin
                  tmp2:=UPSTR(tmp);
                  tmp:='';
                  move(tmp2,tmp,11);
                  tmp[0]:=chr(10);
                  if tmp='NSCREENS=1' THEN NScreens:=1;
                  if tmp='NSCREENS=2' THEN NScreens:=2;
                  if tmp='NSCREENS=3' THEN NScreens:=3;
                  if tmp='NSCREENS=4' THEN NScreens:=4;
                  if tmp='NSCREENS=5' THEN NScreens:=5;
                  if tmp='NSCREENS=6' THEN NScreens:=6;
                  if tmp='NSCREENS=7' THEN NScreens:=7;
                  if tmp='NSCREENS=8' THEN NScreens:=8;
                  IF tmp='INIMIGO1.E' THEN EnemyEnr[1]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='INIMIGO2.E' THEN EnemyEnr[2]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='INIMIGO3.E' THEN EnemyEnR[3]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='BOSS1.ENER' THEN BossEnr[1]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='BOSS2.ENER' THEN BossEnr[2]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='BOSS3.ENER' THEN BossEnr[3]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='N§BALAS 1=' THEN NBalas[1]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='N§BALAS 2=' THEN NBalas[2]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='N§BALAS 3=' THEN NBalas[3]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='BOSS2.ENER' THEN BossEnr[2]:=strtoint(EntreAspas(tmp2),erro);
                  IF tmp='BOSS3.ENER' THEN BossEnr[3]:=strtoint(EntreAspas(tmp2),erro);
                  if tmp='LEVEL.DIR=' THEN LevelDir:=EntreAspas(tmp2);
                  if tmp='LEVEL.W1 =' THEN LoadImg(EntreAspas(tmp2),B[1]);
                  if tmp='LEVEL.W2 =' THEN LoadImg(EntreAspas(tmp2),B[2]);
                  if tmp='LEVEL.W3 =' THEN LoadImg(EntreAspas(tmp2),B[3]);
                  if tmp='LEVEL.1  =' THEN LoadImg(EntreAspas(tmp2),SuperDog);
                  if tmp='LEVEL.2  =' THEN LoadImg(EntreAspas(tmp2),Inimigo[1]);
                  if tmp='LEVEL.3  =' THEN LoadImg(EntreAspas(tmp2),Inimigo[2]);
                  if tmp='LEVEL.4  =' THEN LoadImg(EntreAspas(tmp2),Inimigo[3]);
                  if tmp='LEVEL.5  =' THEN LoadImg(EntreAspas(tmp2),Boss[1]);
                  if tmp='LEVEL.6  =' THEN LoadImg(EntreAspas(tmp2),Boss[2]);
                  if tmp='LEVEL.7  =' THEN LoadImg(EntreAspas(tmp2),Boss[3]);
                  if tmp='LEVEL.8  =' THEN LoadImg(EntreAspas(tmp2),Balas[1]);
                  if tmp='LEVEL.9  =' THEN LoadImg(EntreAspas(tmp2),Balas[2]);
                  if tmp='LEVEL.10 =' THEN LoadImg(EntreAspas(tmp2),Balas[3]);
                  if tmp='LEVEL.11 =' THEN LoadImg(EntreAspas(tmp2),Bonus[1]);
                  if tmp='LEVEL.12 =' THEN LoadImg(EntreAspas(tmp2),Bonus[2]);
                  if tmp='LEVEL.13 =' THEN LoadImg(EntreAspas(tmp2),Bonus[3]);
                  if tmp='LEVEL.14 =' THEN LoadImg(EntreAspas(tmp2),Saude);
                  if tmp='LEVEL.15 =' THEN LoadImg(EntreAspas(tmp2),Padrao[1]);
                  if tmp='LEVEL.16 =' THEN LoadImg(EntreAspas(tmp2),Padrao[2]);
                  if tmp='LEVEL.17 =' THEN LoadImg(EntreAspas(tmp2),Padrao[3]);
                  if tmp='LEVEL.18 =' THEN LoadImg(EntreAspas(tmp2),Padrao[4]);
                  if tmp='LEVEL.19 =' THEN LoadImg(EntreAspas(tmp2),Padrao[5]);
                  if tmp='LEVEL.20 =' THEN LoadImg(EntreAspas(tmp2),Padrao[6]);
                  if tmp='LEVEL.21 =' THEN LoadImg(EntreAspas(tmp2),Padrao[7]);
                  if tmp='LEVEL.22 =' THEN LoadImg(EntreAspas(tmp2),Padrao[8]);
                  if tmp='LEVEL.23 =' THEN LoadImg(EntreAspas(tmp2),Padrao[9]);
                  if tmp='LEVEL.24 =' THEN LoadImg(EntreAspas(tmp2),Padrao[10]);
                  if tmp='LEVEL.25 =' THEN LoadImg(EntreAspas(tmp2),Padrao[11]);
                  if tmp='LEVEL.26 =' THEN LoadImg(EntreAspas(tmp2),Padrao[12]);
                  if tmp='LEVEL.27 =' THEN LoadImg(EntreAspas(tmp2),Padrao[13]);
                  if tmp='SCREEN1.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[1]);
                  if tmp='SCREEN2.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[2]);
                  if tmp='SCREEN3.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[3]);
                  if tmp='SCREEN4.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[4]);
                  if tmp='SCREEN5.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[5]);
                  if tmp='SCREEN6.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[6]);
                  if tmp='SCREEN7.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[7]);
                  if tmp='SCREEN8.LO' THEN LoadSCR(LevelDir+'\'+EntreAspas(tmp2),LevMap[8]);
                  if tmp='AUTOR.NOME' THEN Autor:=EntreAspas(tmp2);
               end;
         end;
         Close(F);
    End;
    Procedure InitVars;
    Var
       cntx,cnty,cnt:byte;
    Begin
         DIRECTVIDEO:=fALSE;
         Fim:=False;
         SCRAct:=1;
         NBalas[1]:=0;
         NBalas[2]:=0;
         NBalas[3]:=0;
         Energia:=200;
         writeln;
         Write('Insira o nome do nivel a jogar :');Readln(FileName);
         if FileName='' then LoadLevel('FEITEIRA.cfg')
         else LoadLevel(FileName+'.CFG');
         randomize;
         TurnRight:=True;
         GetMem(pag,64000);
         S:=Seg(pag^);
         setMCGA;
         SavePall;
         cls(s,0);
         ShowMap(Mapa,s);
         flip(s,vga);
         px:=1;
         py:=1;
         TI.on:=false;
         TS.on:=false;
         mapa:=LevMap[SCRAct];
         Makescr;
         Line(0,160,319,160,15,vga);
         For cnt:=1 to 10 do Enemy[cnt].vivo:=False;
         cnt:=0;
         for cntx:=1 to 20 do
             for cnty:=1 to 10 do
                 if Mapa[cntx,cnty]in [2..7] then begin
                    inc(cnt);
                    Enemy[cnt].vivo:=True;
                    Enemy[cnt].EX:=cntx;
                    Enemy[cnt].EY:=cnty;
                    if Mapa[cntx,cnty]<5 then Enemy[cnt].t:=Mapa[cntx,cnty]-1
                    else Enemy[cnt].t:=Mapa[cntx,cnty]-4;
                    if Mapa[cntx,cnty]<5 then Enemy[cnt].Enr:=EnemyENR[Mapa[cntx,cnty]-1]
                    else Enemy[cnt].Enr:=BossENR[Mapa[cntx,cnty]-4];
                 end;
    end;
Procedure Finalizar;
Begin
     settext;
     textcolor(red);textbackground(green);
     write('Programa elaborado por : ');textcolor(yellow);writeln('ZLFF');
     textcolor(red);textbackground(green);
     write('Mapa elaborado por : ');textcolor(yellow);writeln(autor);
     textcolor(cyan);textbackground(blue);
     write('TopDog, VersÆo :');textcolor(white);writeln('Beta');
     TEXTCOLOR(GREEN);TEXTBACKGROUND(YELLOW);
     If Fim then Writeln('Parabens pass ste')
     else if Energia<1 then writeln('PALHA€O, PERDES-TE')
     else Writeln('Cobarde, Desististe');
     TEXTCOLOR(BLACK);TEXTBACKGROUND(WHITE);
     WRITELN(pONTOS,'PONTOS');
     readkey;
     FreeMem(Pag,64000);

End;