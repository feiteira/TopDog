unit toptools;
{###################}Interface{######################}
uses crt,ztools,outros;
const
         {Codigos de Tipos de Qs}
    Nada=0;
    QTranparente=1;
    Solido=2;
    bonus=3;
    Inimigos=4;
    Portal=5;
    Amigo=6;
    TopDog=7;
    tiros=8;
    passaros=9;
    MaxWRTime=20;{tempo de wr na trca de uma frame}
type
    bktype=array[1..160*320]of byte;
    VPType=array[1..64000]of byte;
    I32x=array[0..31,0..31]of byte;
    I16x=array[0..15,0..15]of byte;
    PortalFilesType = array [0..19]of string[12];
    frameInfo = Record
            seg:word;
            ofs:word;
    end;
    {Image <> de frame   (IMG Ç constituida por uma ou mais frames)}
    IInfo = record
          ActFrame    :byte;
          nframes     :byte;
          InitframeNum:byte;
    end;
    QInfo = Record
          ImgNum:byte;{Info:=IInfoTab[imgNum]}
          Tipo  :byte;
          Outros:array[1..4]of byte;
          {
          Tipo :-> indica o tipo de quadrado
                     0 -> nada
                     1 -> QTransp
                     2 -> s¢lido
                     3 -> bonus
                     4 -> inimigo
                     5 -> portal

          se QTransp
             outros 1 -> tipo booleano ->detr†s ou de frente (1ß ou 3ß plano) (true se 3ßplano(de frente))
          se s¢lido
             -> nada
          se Bonus
             outros 1 ->saude      :byte
             outros 2 ->pontos     :byte
             outros 3 ->codBala    :byte
             outros 4 ->nß balas   :byte
          se Inimigo
             outros 1 ->estatico   :boolean
             outros 2 ->tipobalas  :byte
             outros 3 & 4 -> saude :integer
          se portal
             outros 1 ->PortalCod  :byte
             outros 2 ->destCod    :byte
             outros 3 ->FileNameCod:byte   // PortalFiles[FileNameCod]
             outros 4 ->Auto       :byte   // mal o Top Dog 2 toque nele faz o transporte ou Ç preciso carregar no enter
          }
    end;
    MapaType = array[0..4,0..999]of QInfo;

    FQTransp = record
            frente:boolean;
            nframes:byte;
    end;
    FSolido = Record
            nframes:byte;
    end;
    FBonus = Record
           saude:byte;
           pontos:byte;
           codBala:byte;
           qunatidadebonus:byte;
           nframes:byte;
    end;
    FInimigo = Record
             estatico:boolean;
             TipoBalas:byte;
             Saude:integer;
             nframes:byte;
    end;
    FPortal = Record
            PortalCod:byte;
            DestCod:byte;
            FileName:string[12];
            nframes:byte;
    end;
    FTopDog = Record
            balas:array[1..10]of byte;
            saude:byte;
            StaticPos:IInfo;{parado}
            nframes:byte;
    end;
    FAmigo = Record
           Estatico:boolean;
           Pontos:integer;
           StaticPos:IInfo;
           MovPos:IInfo;
    end;
    FTiros = record
           danodirecto : byte;
           danorandom :byte;
           IDat : I16x;
    end;
    FPassaros = record
              ToRight:boolean;
              x,y:integer;
              IDat:I16x;
    end;
Var
   bk:^bktype;
   bkseg:word;
   VP:^VPType;
   s:word;
   Buf:array[0..3]of pointer{array[0..63]of I32x};
   BufSeg:array[0..3]of word;
   framePosInfo:array [byte]of frameInfo; {damos o num da frame e devolve o seg e ofs}
   IInfoTab:array[byte]of IInfo;
   PortalFiles:PortalFilesType;
   MapNCols:integer;
   Mapa:^MapaType;
   MapName,BKName:string;
   TDERRO,TDErro2,TDERRO3,TDERRO4:word;
   FreeMemSize:longint;

Procedure InicializarVars;
Procedure FecharVars;
Procedure SetBk;
Procedure Put32x(Iseg,IOfs:word;x,y:integer);
procedure Putframe(x,y:integer;num:byte);
Procedure PutImg(x,y:integer;num:byte);
Function  OpenImg:byte;
Procedure CorList(x,y:integer);
          Procedure SaveMap;
          Procedure LoadMap;
Function  GetNImgs:word;
Function  GetNFrames:word;
Function GetframeSeg(num:byte):word;
Function GetframeOfs(num:byte):word;
{###################}Implementation{###################}
Procedure InicializarVars;
var
   f:file of longint;
   FramesPosFile:text;
   cnt:integer;
   b:byte;
   l:longint;
   tmp:byte;
Begin
     {$I-}
     getmem(bk,160*320);
     bkseg:=getseg(bk^);
     getmem(VP,64000);
     s:=getseg(VP^);
     limpa(0,s);
     assign(f,BKName);
     reset(f);
     assign(FramesPosFile,'Frames.Pos');
     rewrite(FramesPosFile);
     for cnt:=0 to 19 do PortalFiles[cnt]:='';
     for cnt:=0 to 160*320div 4do read(f,MemL[bkseg:cnt*4]);
     for cnt:=0 to 3 do begin
         GetMem(Buf[cnt],$FFFF);
         BufSeg[cnt]:=getseg(Buf[cnt]^);
     end;
     for cnt:=0 to 255 do begin
         if cnt<64 then tmp:=cnt
         else if cnt<128 then tmp:=cnt-64
         else if cnt<128+64 then tmp:=cnt-128
         else tmp:=cnt-128-64;
         framePosInfo[cnt].ofs:=tmp*1024;
         if cnt<64 then framePosInfo[cnt].seg:=BufSeg[0]
         else if cnt<128 then framePosInfo[cnt].seg:=BufSeg[1]
         else if cnt<128+64 then framePosInfo[cnt].seg:=BufSeg[2]
         else framePosInfo[cnt].seg:=BufSeg[3];
         writeln('Frame ',cnt,'     Offset ',framePosInfo[cnt].ofs,'   Segment ',framePosInfo[cnt].seg);
         writeln(FramesPosFile,'Frame ',cnt,
               '     Offset ',framePosInfo[cnt].ofs,'   Segment ',framePosInfo[cnt].seg);
     end;
     writeln(FramesPosFile,'  Æ_!"''[(ASD)]''"!_Ø');
     writeln('  Æ_!"''[(ASD)]''"!_Ø');
     GetMem(Mapa,sizeof(mapatype));
     for b:=0 to 4 do
         for cnt:=0 to 999 do begin
             Mapa^[b,cnt].imgNum:=0;
             Mapa^[b,cnt].tipo:=0;
         end;
     for b:=0 to 255 do begin
         IInfoTab[b].ActFrame:=0;
         IInfoTab[b].NFrames:=0;
         IInfoTab[b].InitframeNum:=0;
     end;
     {$I+}
     for tmp:=0 to 255 do
         for cnt:=0 to 1023 do
             Mem[framePosInfo[tmp].seg:framePosInfo[tmp].ofs+cnt]:=0;
     for tmp:=0 to 255 do begin
         IInfoTab[tmp].ActFrame:=0;
         IInfoTab[tmp].NFrames:=0;
         IInfoTab[tmp].InitFrameNum:=0;
     end;
     writeln(FramesPosFile,FreeMemSize-MemAvail+10000);
     close(f);close(FramesPosFile);

end;
Procedure FecharVars;
Var
   cnt:integer;
Begin
     Freemem(VP,160*320);
     Freemem(VP,64000);
     for cnt:=1 to 4 do begin
         FreeMem(Buf[cnt],$FFFF);
     end;
     FreeMem(Mapa,sizeof(mapatype));
End;
Procedure SetBk;
Begin
  asm
  push ds
   mov es,s
   mov ds,bkseg
   xor di,di
   xor si,si
   mov cx,25600{160*320/2=16*100*16=256*100=25600}
   rep movsw
  pop ds
   mov di,51200
   mov es,s
   mov cx,6400{(64000-51200)/2=}
   mov al,cinzaclaro
   mov ah,al
   rep stosw
  end;
{  MPosInfo(1,1,s);}
End;
Procedure Put32x(Iseg,IOfs:word;x,y:integer);assembler;
asm
  push ds
   mov ds,ISeg
   mov si,IOfs
   mov es,s
   mov di,y
   mov ax,di
   shl ax,6
   shl di,8
   add di,ax
   add di,x
   mov bx,16
   mov ax,288{320-32}
   xor dx,dx
   mov dh,32
@Volta :
   mov cx,bx
   rep movsw
   add di,ax{320-32}
   inc dx
   cmp dl,dh
   jne @Volta
  pop ds
end;
procedure Putframe(x,y:integer;num:byte);assembler;
{var cx,cy:integer;begin for cx:=0 to 31 do for cy:=0 to 31 do
                         PPixel(cx+x,cy+y, mem[framePosInfo[num].seg:framePosInfo[num].ofs+cy*32+cx],s);end;}
asm
 push ds
   mov es,s
   mov di,y
   mov ax,di
   shl ax,6
   shl di,8
   add di,ax
   add di,x{pos no screen}

   xor bh,bh
   mov bl,num
   shl bx,2
   mov cx,word ptr [framePosInfo+bx]
   add bx,2
   mov dx,word ptr [framePosInfo+bx]
   mov ds,cx
   mov si,dx{pos na mem da frame}

   xor dx,dx
   mov dh,32
   mov cx,288
   xor ah,ah

@VoltaY :
        xor bl,bl
        @VoltaX :
                mov al,ds:[si]
               cmp al,ah{0}
               je @Next
                mov es:[di],al
               @Next :
                inc si
                inc di
                inc bl
                cmp bl,dh{32}
        jne @VoltaX
        add di,cx{288}
        inc dx
        cmp dl,dh{32}
   jne @VoltaY
  pop  ds
end;
Procedure PutImg(x,y:integer;num:byte);
begin
     PutFrame(x,y,IInfoTab[num].InitFrameNum+IInfoTab[num].ActFrame);
     inc(IInfoTab[num].ActFrame);
     if IInfoTab[num].ActFrame>=IInfoTab[num].NFrames then
        IInfoTab[num].ActFrame:=0;
end;
Function OpenImg:byte;{Premite escolher a imgagem a editar (dos 256Kb)}
var
   pos:byte;
   cnttime:byte;
   NImgs:byte;
   actIMG:byte;
   Procedure DrawBts;
   begin
        Limpaarea(134,90,158,114,roxo,s);
        cortexto:=vermelho;
        TWrite(134,92,#17+' '+#16,fnt,s);
        cortexto:=verde;
        TWrite(138,104,'OK',fnt,s);
   end;
begin
     savescreen(s,'$OpenImg.J1S');
     cnttime:=0;
     setbk;
     NIMGs:=GetNImgs;
     actIMG:=0;
     repeat
           wr;
           flip(s,vga);
           inc(cnttime);
           if cnttime=MaxWRTime then begin
              setbk;
              limpaarea(99,89,132,122,preto,s);
              box3d(99,89,132,122,true,s);
              DrawBts;
              PutImg(100,90,actIMG);
              cnttime:=0;
           end;

           Box3d(134,90,145,100 ,true,s);
           Box3d(147,90,158,100 ,true,s);
           Box3d(134,101,158,114,true,s);
           if MouseInBox(134,90,145,100)then begin{para tr†s}
              Box3d(134,90,145,100 ,false,s);
              if botaoprimido then begin
                 if actIMG=0 then actIMG:=NIMGS;
                 dec(actIMG);
              end;
           end;
           if MouseInBox(147,90,158,100)then begin{para frente}
              Box3d(147,90,158,100 ,false,s);
              if botaoprimido then begin
                 inc(actIMG);
                 if actIMG=NIMGS then actIMG:=0;
              end;
           end;
           if MouseInBox(134,101,158,114)then begin{bot∆o OK}
              Box3d(134,101,158,114 ,false,s);
              if botaoprimido then begin
                 OPenIMg:=actIMG;
                 break;
              end;
           end;
           Linha(MGetx-2,MGetY-2,MGetx+2,MGetY+2,random(256),s);
           Linha(MGetx+2,MGetY-2,MGetx-2,MGetY+2,random(256),s);

           while botaoprimido do;
     until false;
     Loadscreen(s,'$OpenImg.J1S');
End;
Procedure CorList(x,y:integer);
Var
   cnt:integer;
Begin
     for cnt:=0 to 127 do begin
         LinhaV(cnt*2+x,y,y+10,cnt,s);
         LinhaV(cnt*2+1+x,y,y+10,cnt,s);
     end;
End;
Procedure SaveMap;
var
   f:file of byte;
   tmp:byte;
   cnt,cnt2,cnt3:integer;
   Q:QInfo;
   fn:string;
   erro:integer;
   Procedure WriteStrInFile(st:string);{escreve string no ficheiro f}
   var
      n:byte;
      c:byte;
      b:byte;
   begin
        n:=ord(st[0]);
        write(f,n);
        for c:=1 to n do begin
            b:=ord(st[c]);
            write(f,b);
        end;
   end;
begin
     repeat
           fn:=ReadSTR(0,96,'Insira o nome do ficheiro:',fnt,12);
           erro:=creatfile(fn);
           if fn='' then erro:=1;
           if erro <>0 then LoadINfBox(10,10,'File 1','erros.err',vga)
     until erro=0;
     MapName:=fn;
     flip(s,vga);
     assign(f,fn);
     rewrite(f);
      for cnt2:=0 to 4do for cnt:=0 to 999 do begin
          Q:=Mapa^[cnt2,cnt];
          write(f,Q.ImgNum);
          write(f,Q.tipo);
          write(f,Q.outros[1]);
          write(f,Q.outros[2]);
          write(f,Q.outros[3]);
          write(f,Q.outros[4]);
      end;
      for cnt:=0 to 19 do WriteStrInFile(PortalFiles[cnt]);
          cnt:=0;
          CorTexto:=39{Vermelho};
          limpaarea(40,80,280,120,preto,s);
         for cnt:=0 to 255 do begin
                   PRCBoxH(40,80,280,120,cnt,255,44{amarelo},s);
                   TWrite(56,96,'Salvando '+MapName+' fase 1/2:',fnt,s);
                   for cnt2:=0 to 1023 do begin
                       tmp:=Mem[framePosInfo[cnt].seg:framePosInfo[cnt].ofs+cnt2];
                       write(f,tmp);
                   end;
                   flip(s,vga);
         end;
         limpaarea(40,80,280,120,44{amarelo},s);
         for cnt:=0 to 255 do begin
                   PRCBoxH(40,80,280,120,cnt,255,48{verde},s);
                   TWrite(56,96,'Salvando '+MapName+' fase 2/2:',fnt,s);
                   tmp:=IInfotab[cnt].NFrames;write(f,tmp);
                   tmp:=IInfotab[cnt].InitFrameNum;write(f,tmp);
                   flip(s,vga);
         end;
         WriteStrInFile(BKName);
     close(f);
end;
Procedure LoadMap;
var
   f :file of byte;
   f2:file of longint;
   tmp,tmp2:byte;
   cnt2,cnt3:integer;
   cnt:word;
   Q:QInfo;
   fn:string;
   erro:integer;
   Function ReadStrFromFile:string;{là a string na pos°á∆o actual do ficheiro
                                    e depois Devolvea como resultado da funá∆o}
   var
      c,b,n:byte;
      st:string;
   begin
        read(f,n);
        st[0]:=chr(n);
        for c:=1 to n do begin
            read(f,b);
            st[c]:=chr(b);
        end;
        ReadStrFromFile:=st;
   end;
begin
     savescreen(s,'$LoadMap.J1S');
     MapName:=OpenBox(30,80,'*.map');
     flip(s,vga);
     assign(f,MapName);
     reset(f);
      for cnt2:=0 to 4do for cnt:=0 to 999 do begin
          Q:=Mapa^[cnt2,cnt];
          read(f,Q.ImgNum);
          read(f,Q.tipo);
          read(f,Q.outros[1]);
          read(f,Q.outros[2]);
          read(f,Q.outros[3]);
          read(f,Q.outros[4]);
      end;
      for cnt:=0 to 19 do Portalfiles[cnt]:=ReadStrFromFile;
          CorTexto:=39{Vermelho};
          limpaarea(40,80,280,120,preto,s);
         for cnt:=0 to 255 do begin
                   PRCBoxH(40,80,280,120,cnt,255,44{amarelo},s);
                   TWrite(41,96,'Carregando '+MapName+' fase 1/2',fnt,s);
                   for cnt2:=0 to 1023 do begin
                       read(f,Mem[framePosInfo[cnt].seg:framePosInfo[cnt].ofs+cnt2]);
                   end;
                   flip(s,vga);
         end;
         limpaarea(40,80,280,120,44{amarelo},s);
         for cnt:=0 to 255 do begin
                   PRCBoxH(40,80,280,120,cnt,255,48{verde},s);
                   TWrite(41,96,'Carregando '+MapName+' fase 2/2',fnt,s);
                   read(f,tmp);IInfotab[cnt].NFrames:=tmp;
                   read(f,tmp);IInfotab[cnt].InitFrameNum:=tmp;
                   flip(s,vga);
         end;
         bkname:=ReadStrFromFile;

         close(f);
     Loadscreen(s,'$LoadMap.J1S');
          assign(f2,BKName);
          reset(f2);
          for cnt:=0 to 12800{160*320div 4}do read(f2,MemL[bkseg:cnt shl 2]);
          setbk;
          close(f2);
          flip(s,vga);
end;



Function  GetNImgs:word;
var
   cnt:word;
begin
     cnt:=0;
     while IInfoTab[cnt].NFrames <>0 do inc(cnt);
     GetNImgs:=cnt;
end;

Function  GetNFrames:word;
var
   cnt:word;
   FrameCNT:word;
begin
     FrameCnt:=0;
     if GetNImgs<>0 then
     for cnt:=0 to GetNImgs-1 do begin
         inc(FrameCnt,IInfotab[cnt].Nframes);
     end;
     GetNFrames:=FrameCnt;
end;

Function GetframeSeg(num:byte):word;
begin
     asm
        xor bx,bx
        mov bl,num
        shl bx,2
        mov ax,word ptr [framePosInfo+bx]
        mov @result,ax
     end;
end;
Function GetframeOfs(num:byte):word;
begin
     asm
        xor bx,bx
        mov bl,num
        shl bx,2
        add bx,2
        mov ax,word ptr [framePosInfo+bx]
        mov @result,ax
     end;
end;


End.
