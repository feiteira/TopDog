Uses crt,ztools,toptools,outros;
type
    ITMPType = Record
             IDat:array[0..4]of I32x;
             Info:IInfo;
    end;
var
   ITmp:ITMPType;
   ActFrame:byte;
   cnt:integer;
     Procedure DMouse;
     Begin
          DrawMouse(s);
     End;
     Procedure Waiting;
     begin
          repeat
                wr;
                flip(s,vga);
                cortexto:=random(256);
                Linha(MGetx-2,MGetY-2,MGetx+2,MGetY+2,cortexto,vga);
                Linha(MGetx+2,MGetY-2,MGetx-2,MGetY+2,cortexto,vga);
          until kpressed or BotaoPrimido
     end;
     Function GetOp(x,y:integer;nops:byte;texto:string):byte;{->0 se nada escolhido}
     var
        c:byte;
        tam:word;
        Gop:byte;
     begin
          getop:=0;
          tam:=ord(texto[0])*8+x;
          cortexto:=amarelo;
          Escreve(x,y,texto,fnt,verde,preto,s);
          for c:=1 to nops do begin
              Escreve(tam+((c-1)*10),y,getstr(c),fnt,amarelo,vermelho,s);
          end;
          if Botaoprimido then begin
             for c:=1 to nops do begin
                 if MouseInBox(tam+((c-1)*10)+1,y+1,tam+((c-1)*10)+7-1,y+7)then Gop:=c;
             end;
          end;
          if Gop>nops then Gop:=1;
          GetOp:=Gop;
     end;
     Procedure EDit32x(var I:ITmpType);
     Var ISeg,IOfs,tmp,j1s,j2s:word;{j1s -> Just 1 Second}
         cor:byte;
         af:byte;
         cntFrame:byte;
         cnttempo:word;
         nfs:byte;
         mx,my:integer;
         InitOp,op:byte;
         Num:byte;{nß da img a ser alterada}
               Procedure Strech(is,io:word);
               var
                  tmp:word;
               begin
               Asm
                 push ds
                    mov ds,IS
                    mov si,IO
                    mov es,s
                    mov di,16
                    mov ax,di
                    shl ax,6
                    shl di,8
                    add di,ax
                    add di,61
                    xor dx,dx
                    mov dh,32
                 @Volta :
                    xor bx,bx
                    mov tmp,si
                    @Volta2 :
                            mov al,ds:[si]
                            mov ah,al
                            mov es:[di],ax
                            add di,2
                            inc si
                            inc bx
                            cmp bx,32
                           jne @Volta2
                    add di,256{320-64}
                    mov si,tmp
                    xor bx,bx
                    @Volta3 :
                            mov al,ds:[si]
                            mov ah,al
                            mov es:[di],ax
                            add di,2
                            inc si
                            inc bx
                            cmp bx,32
                           jne @Volta3
                    add di,256{320-64}
                    inc dx
                    cmp dl,dh
                    jne @Volta
                    {4druplo}
                    mov ds,IS
                    mov si,IO
                    mov es,s
                    mov di,16{}
                    mov ax,di
                    shl ax,6
                    shl di,8
                    add di,ax
                    add di,161
                    xor cx,cx
            @4Volta :
                    xor bx,bx
                    @4Volta2 :
                        mov al,ds:[si+bx]
                        mov ah,al
                        mov es:[di],ax
                        add di,2
                        mov es:[di],ax
                        add di,2
                        inc bx
                        cmp bl,dh
                        jne @4Volta2
                    xor bx,bx
                    add di,192{320-128}
                    @4Volta3 :
                        mov al,ds:[si+bx]
                        mov ah,al
                        mov es:[di],ax
                        add di,2
                        mov es:[di],ax
                        add di,2
                        inc bx
                        cmp bl,dh
                        jne @4Volta3
                    xor bx,bx
                    add di,192{320-128}
                    @4Volta4 :
                        mov al,ds:[si+bx]
                        mov ah,al
                        mov es:[di],ax
                        add di,2
                        mov es:[di],ax
                        add di,2
                        inc bx
                        cmp bl,dh
                        jne @4Volta4
                    xor bx,bx
                    add di,192{320-128}
                    @4Volta5 :
                        mov al,ds:[si+bx]
                        mov ah,al
                        mov es:[di],ax
                        add di,2
                        mov es:[di],ax
                        add di,2
                        inc bx
                        cmp bl,dh
                        jne @4Volta5
                    add di,192{320-128}
                    inc cx
                    add si,32
                    cmp cl,dh
                    jne @4Volta
                  pop ds
               End;
               end;
     begin
          num:=0;
          ISeg:=getseg(Itmp);
          Iofs:=getofs(ITmp);
          InitOp:=LoadBox(10,80,'Box 0','Boxes.bx');
          if InitOP=2 then exit;
          if InitOp=1 then begin{editar imagem j† existente}
             if GetNImgs=0 then begin
                LoadInfBox(10,80,'Info 0','Infos.nfo',vga);
                while kpressed do rkey;
                exit;
             end;
             num:=OpenIMG;
             nfs:=IInfoTab[Num].NFrames;
             I.Info.NFrames:=nfs;
             asm  {copia de"Num" para img}
               push ds{ds -> es}
                xor bx,bx
                mov bl,num
                mov ax,bx
                shl bx,1
                add bx,ax
                add bx,2{bx=num*3+2 }
                mov bl,byte ptr [IInfoTab+bx] {init frame num }
                xor bh,bh

                shl bx,2
                mov cx,word ptr [framePosInfo+bx]
                add bx,2
                mov dx,word ptr [framePosInfo+bx]
                mov ds,cx
                mov si,dx{pos na mem da initframe}

                mov es,ISeg
                mov di,IOfs


                mov al,nfs
                mov cx,ax
                shl cx,9{cx:=nframes*1024 div 2}

                mov ax,1
                rep movsw
               pop ds
             end;
          end;
          if InitOp=0 then begin{criar nova img}
             if GetNFrames>255 then begin
                LoadInfBox(10,70,'Mem 1','erros.err',vga);
                exit;
             end;
             Num:=GetNImgs;
             tmp:=ReadNum(1,96,'Insere o nß de frames :',fnt,1);
             if tmp in [1..5]then I.info.nframes:=tmp else I.info.nframes:=1;
             nfs:=I.Info.nframes;
             if word(nfs+GetNFrames)>255then begin
                LoadInfBox(10,70,'Mem 2','erros.err',vga);
                exit;
             end;
             IInfoTab[Num].InitFrameNum:=GetNFrames;
             IInfoTab[Num].NFrames:=nfs;
             asm{coloca IMG a zero}
                 mov es,ISeg
                 mov di,IOfs
                 mov cx,2560
                 xor ax,ax
                 rep stosw
             end;
          end;
          tmp:=0;
          cnttempo:=0;
          cor:=branco;
          AF:=0;
          cntframe:=1;
           SaveScreen(s,'$EditImg.J1S');
           setbk;
           asm
              mov es,s
              mov di,51200
              mov cx,6400
              mov al,preto
              mov ah,al
              rep stosw
           end;
           flip(s,vga);
           getop(1,162,nfs,'Escolhe a frame a mudar :');
           flip(s,vga);
          Box3d(9,146,256+11,146+12,true,s);
          Box3d(270,146,290,158,true,s);
          box3d(9,15,10+32,16+32,true,s);
          box3d(60,15,61+64,64+16,true,s);
          box3d(160,15,161+128,128+16,true,s);
          box3d(9,59,10+32,60+32,true,s);
          Put32x(ISeg,Iofs+1024*cntframe,10,60);
            cortexto:=preto;
          repeat
                Put32x(ISeg,Iofs+tmp,10,16);
                strech(ISeg,IOfs+tmp);
                CorList(10,147);
                limpaarea(271,147,289,157,cor,s);
                drawmouse(s);
                flip(s,vga);
                cleanmouse(s);
                if BotaoPrimido Then Begin
                   mx:=MGetX;My:=MGetY;
                      if ((mx-161)shr 2>-1)and((mx-161)shr 2<32)and((my-16)shr 2>-1)and((my-16)shr 2<32)
                      Then
                           I.IDat[AF][((my-16)shr 2),((mx-161)shr 2)]:=cor
                   else
                      if ((mx-61)shr 1>-1)and((mx-61)shr 1<32)and((my-16)shr 1>-1)and((my-16)shr 1<32)
                      Then
                           I.IDat[AF][(my-16)shr 1,(mx-61)shr 1]:=cor
                   else
                      if ((mx-10)>-1)and((mx-10)<32)and((my-16)>-1)and((my-16)<32)
                      Then
                           I.IDat[AF][(my-16),(mx-10)]:=cor;
                   if ((mx-10) in [0..255])and( my-147 in [1..10])Then
                      cor:=(mx-10)shr 1;
                   {Copiar}
                   If MouseInBox(100,133,148,141)Then Begin
                      savescreen(vga,'$copiar.J1S');
                      j1s:=ReadNum(10,100,'Insere o nß da frame de origem :',fnt,1);
                      cortexto:=amarelo;
                      j2s:=ReadNum(1,100,'Insere o nß da frame de destino :',fnt,1);
                      if not ((j1s>0)and(j1s<=I.Info.NFrames)) then j1s:=1;
                      if not ((j2s>0)and(j2s<=I.Info.NFrames)) then j2s:=1;
                         asm
                             dec j2s
                             dec j1s
                             mov ax,j2s
                             cmp j1s,ax
                             je @Fim
                           push ds
                            mov ds,ISeg
                            mov si,IOfs
                            mov ax,j1s
                            mov dx,1024
                            mul dx
                            add si,ax
                            mov es,ISeg
                            mov di,IOfs
                            mov ax,j2s
                            mov dx,1024
                            mul dx
                            add di,ax
                            mov cx,512{32^2 div 2}
                            rep movsw { ->  copia}
                           pop ds
                       @Fim :
                      end;
                      Loadscreen(vga,'$copiar.J1S');
                   end;
                   if mouseinbox(50,133,98,141)then
                      asm
                         mov es,ISeg
                         mov di,IOfs
                         xor ax,ax
                         mov al,af{Actual Frame}
                         shl ax,10{ax:=ax*1024}
                         add di,ax
                         mov cx,512
                         xor ax,ax
                         rep stosw
                      end;
                   if getop(1,162,nfs,'Escolhe a frame a mudar :') <>0 then begin
                      tmp:=(getop(1,162,nfs,'Escolhe a frame a mudar :')-1)*1024;
                      af:=tmp div 1024;
                   end;
                end;
                repeat

                      cortexto:=random(256);
                      Button(100,133,'cOpIaR',true,s);
                      cortexto:=random(256);
                      Button(50,133,'LiMpAr',true,s);

                      drawMouse(s);
                      wr;
                      flip(s,vga);
                      cleanmouse(s);

                       inc(cnttempo);
                       if cnttempo=MaxWRTime then begin
                          cnttempo:=0;
                          Put32x(ISeg,Iofs+1024*(cntframe-1),10,60);
                          inc(cntFrame);
                          if cntFrame>nfs then cntFrame:=1;
                       end;
                until botaoprimido or kpressed;
          until kpressed;
          LoadScreen(s,'$EditIMG.J1S');
          asm  {copia o dezenho para a img "Num"}
            push ds{ds -> es}
             mov ds,ISeg
             mov si,IOfs

             xor bx,bx
             mov bl,num
             mov ax,bx
             shl bx,1
             add bx,ax
             add bx,2{bx=num*3+2 }
             mov bl,byte ptr [IInfoTab+bx] {init frame num }
             xor bh,bh

             shl bx,2
             mov cx,word ptr [framePosInfo+bx]
             add bx,2
             mov dx,word ptr [framePosInfo+bx]
             mov es,cx
             mov di,dx{pos na mem da initframe}
             mov tderro,dx

             mov al,nfs
             mov cx,ax
             shl cx,9{cx:=nframes*1024 div 2}

             rep movsw
            pop ds
          end;
          flip(s,vga);
          rkey;
     end;
     Procedure MemInfo;
     var
        st,st2:string;
     begin
          savescreen(s,'$MemInfo.J1S');
          limpaarea(10,60,309,140,preto,s);
          PRCBoxH(10,60,309,140,GetNFrames,256,vermelho,s);
          str(GetNFrames*100/256:5:2,st2);
          st:=getstr(GetNFrames)+' Frames - '+st2+'%';
          TWrite(160-ord(st[0])*4{((ord(st[0])div 2)*8},96,st,fnt,s);
          flip(s,vga);
          while botaoprimido do ;
          while not (botaoprimido or kpressed) do ;
          LoadScreen(s,'$MemInfo.J1S');
     end;
     Procedure ChangeBK;
     var
        f:file of longint;
        cnt:integer;
     begin
          BKName:=OpenBox(10,10,'*.bk');
          assign(f,BKName);
          reset(f);
          for cnt:=0 to 12800{160*320div 4}do read(f,MemL[bkseg:cnt shl 2]);
          setbk;
          close(f);
          flip(s,vga);
          LoadINFBox(10,10,'info 1','infos.nfo',vga);
          flip(s,vga);
     end;
Begin
FreeMemSize:=MemAvail;
ActFrame:=0;
ITMP.Info.NFrames:=2;
randomize;
     BKName:='bkceu.bk';{'tri.bk';'bkceu.bk';'bkdef.bk'}
     MapName:='1st.map';
     LoadFontFromFile('fonte1.fon',fnt);
     inicializarvars;
     directvideo:=false;
     mcgadriver;
     inicializarrato;
     restrictmouse(5,5,315,195);
     InitDRato;
     CorTexto:=magenta;
     repeat
           setbk;
           CorTexto:=magenta;
           Button(10,165,'EditImg',true,s);
           Button(74,165,'mEm iNfO',true,s);
           Button(10,181,'sAlVar mAPa',true,s);
           Button(140,165,'AbrIr mAPa',true,s);
           Button(102,181,'pAInEl',true,s);
           Button(280,165,'sAiR',true,s);
           dmouse;
           wr;
           flip(s,vga);
           if BotaoPrimido then Begin
              if MouseInBox( 10,165, 66,173)then Edit32x(ITmp);
              if MouseInBox( 74,165,138,173)then MemInfo;
              if MouseInBox(280,165,312,173)then break;
              if MouseInBox( 10,181, 98,189)then SaveMap;
              if MouseInBox(102,181,150,189)then ChangeBK;
              if MouseInBox(140,165,220,173)then LoadMap;
           End;
           while kpressed do rkey;
     until false;
     closemcga;
     while kpressed do rkey;
{     FecharVars;}
End.
{
Formato dos Files
        Tabela:
                nx:integer;/Max=500 /min=10
                ny=5
                nbalas:byte;
                mapa:maptype
                PortaisInfos
        Quadrados
                 tipo:
                      (transp,solido,bonus,Inimigos,Portal,TopDog,amigo):byte
                                se bonus entao
                                   saude:byte;
                                   balas:array[1..NTiposBalas]of byte;
                                   Pontos:integer;

                                se Inimigo ent∆o
                                   est†tico:boolean;
                                   TipoBalas:byte;
                                   Saude:integer;

                                se portal
                                   PortalCod:byte
                                   filename:string
                                   destcod:byte

                                se topdog
                                   balas:array[1..NTiposBalas]of byte;
                                   saude:byte;

                                se amigo
                                   est†tico:boolean
                                   Pontos:integer

                                se transp
                                   fora:boolean

                                nfarmes:byte;
                                array[1..NFrames,0..31,0..31]of byte;

                      (tiros,passaros):byte

                                se tiros
                                   danodirecto:byte;
                                   danorandom:byte;
                                se passaros
                                   ToRight:boolean;
                                   x,y:integer;
                                nframes:byte;
                                array[1..nframes,0..15,0..15]of byte;


}