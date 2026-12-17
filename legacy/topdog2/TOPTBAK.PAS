unit toptools;
{###################}Interface{######################}
uses crt,ztools;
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
type
    bktype=array[1..160*320]of byte;
    VPType=array[1..64000]of byte;
    I32x=array[0..31,0..31]of byte;
    I16x=array[0..15,0..15]of byte;
    PortalFilesType = array [0..19]of string[12];
    PicInfo = Record
            seg:word;
            ofs:word;
    end;
    {Image <> de pic   (IMG ‚ constituida por uma ou mais pics)}
    IInfo = record
          ActFrame    :byte;
          nframes     :byte;
          InitPicNum  :byte;
    end;
    QInfo = Record
          ImgNum:byte;{Info:=IInfoTab[imgNum]}
          Outros:array[0..4]of byte;
          {

          outros 0 ->indica o tipo de Q
                     0 -> nada
                     1 -> QTransp
                     2 -> s¢lido
                     3 -> bonus
                     4 -> inimigo
                     5 -> portal

          se QTransp
             outros 1 -> tipo booleano ->detr s ou de frente (1§ ou 3§ plano) (true se 3§plano(de frente))
          se s¢lido
             -> nada
          se Bonus
             outros 1 ->saude      :byte
             outros 2 ->pontos     :byte
             outros 3 ->codBala    :byte
             outros 4 ->n§ balas   :byte
          se Inimigo
             outros 1 ->estatico   :boolean
             outros 2 ->tipobalas  :byte
             outros 3 & 4 -> saude :integer
          se portal
             outros 1 ->PortalCod  :byte
             outros 2 ->destCod    :byte
             outros 3 ->FileNameCod:byte   // PortalFiles[FileNameCod]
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
   PicPosInfo:array [byte]of picInfo; {damos o num da pic e devolve o seg e ofs}
   PicPosInfoSeg,PicPosInfoOfs:word;
   IInfoTab:array[byte]of IInfo;
   PortalFiles:PortalFilesType;
   MapNCols:integer;
   Mapa:^MapaType;
   TDERRO,TDErro2,TDERRO3,TDERRO4:word;
Procedure InicializarVars;
Procedure FecharVars;
Procedure SetBk;
Procedure Put32x(Iseg,IOfs:word;x,y:integer);
procedure PutPic(x,y:integer;num:byte);
Procedure CorList(x,y:integer);
Procedure SaveMap(fn:string);

Function GetPicSeg(num:byte):word;
Function GetPicOfs(num:byte):word;
{###################}Implementation{###################}
Procedure InicializarVars;
var
   f:file of longint;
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
     assign(f,'bkceu.bk'{'bkdef.bk'});
     reset(f);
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
         PicPosInfo[cnt].ofs:=tmp*1024;
         if cnt<64 then PicPosInfo[cnt].seg:=BufSeg[0]
         else if cnt<128 then PicPosInfo[cnt].seg:=BufSeg[1]
         else if cnt<128+64 then PicPosInfo[cnt].seg:=BufSeg[2]
         else PicPosInfo[cnt].seg:=BufSeg[3];
         writeln('Pic :',cnt ,':ofs ->',PicPosInfo[cnt].ofs,'   :seg ->',PicPosInfo[cnt].seg,' <->',getpicofs(cnt));

         delay(1);
     end;
     close(f);
     GetMem(Mapa,sizeof(mapatype));
     for b:=0 to 4 do
         for cnt:=0 to 999 do begin
             Mapa^[b,cnt].imgNum:=0;
             Mapa^[b,cnt].outros[0]:=0;
         end;
     for b:=0 to 255 do begin
         IInfoTab[b].ActFrame:=0;
         IInfoTab[b].NFrames:=0;
         IInfoTab[b].InitPicNum:=0;
     end;
     {$I+}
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
  cortexto:=random(256);
  Button(10,165,'EDitImg',true,s);
  cortexto:=random(256);
  Button(280,165,'sAiR',true,s);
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
procedure PutPic(x,y:integer;num:byte);
{var
   cx,cy:integer;
begin
     for cx:=0 to 31 do
         for cy:=0 to 31 do
             PPixel(cx+x,cy+y,
                              mem[PicPosInfo[num].seg:PicPosInfo[num].ofs+cy*32+cx],s);
end;}
begin
asm

   xor bx,bx
   mov bl,num
   shl bx,2
   mov cx,word ptr [PicPosInfo+bx]
   add bx,2
   mov dx,word ptr [PicPosInfo+bx]
 push ds
   mov es,s
   mov di,y
   mov ax,di
   shl ax,6
   shl di,8
   add di,ax
   add di,x
   mov ds,cx
   mov si,dx
   xor dx,dx
@VoltaY :
        xor bx,bx
        @VoltaX :
                mov ax,ds:[si]
                mov es:[di],ax
                add si,2
                add di,2
                inc bx
                cmp bx,16
        jne @VoltaX
        add di,288
        inc dx
        cmp dx,32
   jne @VoltaY
  pop  ds
end;
end;
Procedure CorList(x,y:integer);
Var
   cnt:integer;
Begin
     for cnt:=0 to 127 do begin
         LinhaV(cnt*2+x,y,y+10,cnt,s);
         LinhaV(cnt*2+1+x,y,y+10,cnt,s);
     end;
End;
Procedure SaveMap(fn:string);
var
   f:file of byte;
   tmp:byte;
   cnt,cnt2,cnt3:integer;
   Q:QInfo;
begin
     assign(f,fn);
     rewrite(f);
      tmp:=HByte(MapNCols);
      write(f,tmp);
      tmp:=LByte(MapNCols);
      write(f,tmp);

      for cnt2:=0 to 4do for cnt:=0 to 999 do begin
          Q:=Mapa^[cnt2,cnt];
          write(f,Q.ImgNum);
          write(f,Q.outros[0]);
          write(f,Q.outros[1]);
          write(f,Q.outros[2]);
          write(f,Q.outros[3]);
      end;
      for cnt:=0 to 19 do
          for cnt2:=0 to 12 do begin
              tmp:=ord(Portalfiles[cnt][cnt2]);
              write(f,tmp);
          end;
          cnt:=0;
      if IInfoTab[cnt].nframes <>0then
         repeat
               write(f,IInfoTab[cnt].nframes);
               for cnt2:=1 to IInfoTab[cnt].NFrames do
                   for cnt3:=0 to 1023 do begin
                       tmp:=Mem[
                                PicPosInfo[ (cnt2-1)+IInfotab[cnt].InitPicNum].seg
                                 :
                                PicPosInfo[ (cnt2-1)+IInfotab[cnt].InitPicNum].ofs
                               ];
                   end;
                   inc(cnt);{cnt da Image}
             until IInfoTab[cnt].nframes =0;
     close(f);
end;

Function GetPicSeg(num:byte):word;
begin
     asm
        xor bx,bx
        mov bl,num
        shl bx,2
        mov ax,word ptr [PicPosInfo+bx]
        mov @result,ax
     end;
end;
Function GetPicOfs(num:byte):word;
begin
     asm
        xor bx,bx
        mov bl,num
        shl bx,2
        add bx,2
        mov ax,word ptr [PicPosInfo+bx]
        mov @result,ax
     end;
end;


End.
