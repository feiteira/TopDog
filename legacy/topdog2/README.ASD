                 ___
      /@@@\    //   \\
      !. .!    @ . . @
      | ^ |    0  *  0
      < - >    < `-ï >
       \_/      \___/

     //  //  ------  ||
    //  //   ---- /  ||
   //  //       //   ||
  //  //       //    /|
 //  //       //    / |
                      ®_!"'[(ASD)]'"!_¯

Pra utilizadores:
Pra programadres:


    Foramato dos ficheiros .Map

           - Tabela ------>[0a4,0a999]tipo :
                                           IMGNum -> numero da imagem :byte

                                           Tipo :-> indica o tipo de quadrado:byte
                                                    0 -> nada
                                                    1 -> QTransp
                                                    2 -> s¢lido
                                                    3 -> bonus
                                                    4 -> inimigo
                                                    5 -> portal

                                           outros[?] -> array[1a4]tipo byte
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
                                                           outros 2 ->destCod    :byte   ||
                                                           outros 3 ->FileNameCod:byte ->\/<-PortalFiles[FileNameCod]
           - Vector ------>[1a20]tipo:string
                                      NomeFich  (PortalFiles[1a20]of string)
                                               NomeFich 0     -> indica o numero de letras de NomeFich (1a12)
                                               NomeFich 1a 12 -> c¢digo ASCII das letras

           - Frames -> Tabela[0a255,0a1023] tipo byte
                               ^     ^
                  N§ da IMaGem<Ù    /|\
                                     |
                                     ÀÄ>1024 bytes da imagem (array[0..31,0..31]of byte)
                                                                      ^     ^
                                                               linhas<Ù     À>colunas

           - IMG    -------------->Vector[0a255]tipo registo :
              ^                                               Num Frames : byte
              À(conjuntos de frames)                          Num da Frame inicial : byte


           - Vector -------->[0a12] tipo string





