Uses ztools,gfx3,crt,STRTools,Objects;
Const
     NPadroes=13;
Type
    Map=array[1..20,1..10]of byte;
                             {
                             1 =Super Dog
                             2 -Inimigo 1
                             3 -Inimigo 2
                             4 -Inimigo 3
                             5 -Boss 1
                             6 -Boss 2
                             7 -Boss 3
                             8 =Balas 1
                             9 =Balas 2
                             10=Balas 3
                             11-Bonus 1
                             12-Bonus 2
                             13-Bonus 3
                             14-Saude
                           >=15-Padräes
                             }
    IMG=Record
              Cabecalho:array[1..3]of byte;
              Tab:array[1..16,1..16]of byte
    end;
    VPag=array[1..64000]of byte;
    PGPTR=^Vpag;
    Tiro=Object
                 TX,TY,TType:byte;
                 pos:integer;
                 on:boolean;
                 EsqDir:boolean;
                 Procedure SetTiro(x,y,tt:byte;ed,eu:boolean);
                 Procedure Mov;

    end;
    EnemyType=Object
                 EX,EY,T:byte;
                 Tir:Tiro;
                 Vivo:boolean;
                 Enr,MaxEnr:integer;
                 Procedure Shot;
                 Procedure Continue;
    End;
Var
   Autor:string;
   B:array [1..3]of IMG;
   TurnRight,Fim,WR:boolean;
   Padrao:array[1..NPadroes]of img;
   SuperDog:img;
   Balas:array[1..3]of img;
   Bonus:array[1..5]of img;
   Inimigo:array[1..3]of img;
   Boss:array[1..3]of img;
   Saude:img;
   PX,PY:integer;
   T:char;
   Pag:PGPTR;
   S:Word;
   Mapa:Map;
   LevMap:array[1..8]of Map;
   NBalas:array[1..3]of byte;
   Energia:integer;{0..200}
   Pontos:longint;
   Pall:array[0..255,1..3]of byte;
   LevelDir:string;
   SCRAct:integer;
   NScreens:byte;
   TS:tiro;
   TI:tiro;
   Enemy:array[1..10]of EnemyType;
   EnemyEnr:array[1..3]of integer;
   BossEnr:array[1..3]of integer;
   FileName :string;
   {$I ProcFile}
   LABEL INICIO;
Begin
INICIO:
InitVars;
     repeat
           while not keypressed do Makescr;
           if keypressed then begin
       if AllDead and(SCRAct=NScreens) then Fim:=True;
              t:=readkey;
              sound(10000);
              delay(1);
              nosound;
              Case upcase(t) of
                   ' ':Jump(2);
                   #13:Jump(1);
                   'A':TS.SetTiro(px,py,1,TurnRight,True);
                   'S':TS.SetTiro(px,py,2,Turnright,True);
                   'D':TS.SetTiro(px,py,3,Turnright,True);
                   '*':if wr then wr:=False else wr:=True;
                   '#':BEGIN
                            IF SCRACT<nsCREENS THEN begin
                               px:=1;py:=1;
                               inc(SCRACT);
                               ChangeMap(SCRACT);
                            end;
                       END;
                   '$':BEGIN
                            IF SCRACT>1 THEN begin
                               px:=1;py:=1;
                               dec(SCRACT);
                               ChangeMap(SCRACT);
                            end;
                       END;
              end;
              Cair;
              if energia<1 then t:=#27;
              if t<>#27 then t:=#0;
              Makescr;
           end;
     until (t=#27) or (Fim);
     IF ENERGIA<1 THEN BEGIN
        FREEMEM(PAG,64000);
        SETTEXT;
        GOTO INICIO;
     END;

     Finalizar;
End.
