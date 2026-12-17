uses crt,dos;
Type
    FType=record
                Cab:array[1..3]of byte;
                Tab:array[1..16,1..16]of byte;
    end;
var
   cntx,cnty:integer;
   F:file of FType;
   Dat:Ftype;
   tmp:array[1..16]of byte;
Begin
     if Paramstr(1)<>'' then begin
        assign(F,Paramstr(1));
        reset(F);
        read(F,Dat);
        for cnty:=1 to 16 do begin
            for cntx:=1 to 16 do
                tmp[cntx]:=Dat.Tab[cntx,cnty];
            for cntx:=1 to 16 do
                Dat.Tab[cntx,cnty]:=tmp[17-cntx];
        end;
        rewrite(F);
        write(F,Dat);
        Close(f);
     end;
End.