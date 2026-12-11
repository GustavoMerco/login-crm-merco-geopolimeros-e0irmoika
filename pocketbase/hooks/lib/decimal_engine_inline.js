// T2.18 (C3) - MOTOR DECIMAL DENTRO DO HOOK (SPEC-2-003; CA-2-03/04).
//
// POR QUE ELE ESTA AQUI E NAO EM lib/:
//   O runtime do Skip recusa `require` de arquivo local em TODAS as formas de
//   caminho ("Invalid module": ${__hooks}/lib, ./, lib/ na raiz - provado por
//   sonda em 02/12/2026) e o QA recusa declaracao no topo ("JSVM executes
//   callbacks in a separate VM pool"). Como tres rotas do motor respondiam 400
//   "Something went wrong", o motor passou a ser embutido no callback.
//
// A FONTE CONTINUA SENDO pocketbase/hooks/lib/decimal_engine.js:
//   `src/lib/decimalEngineInline.test.ts` compara este bloco com a lib linha a
//   linha e quebra a suite se divergirem. Nao editar aqui sem editar la.
//
// MARCADOR-P2-AQUI
