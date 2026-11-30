// T2.5 — Demonstrar cálculo decimal seguro com exemplos sintéticos (SPEC-2-003;
// CA-2-03/04; RED/GREEN-P2-003A). Decisão D-T2.5 da consultoria (09/11/2026):
// recorte enxuto = módulo decimal puro + rota de prova isolada no runtime real
// (goja/JSVM). Sem persistência, sem endpoint de produto, sem cálculo real, sem
// abrir o gate. A rota executa SOMENTE fixtures sintéticas fixas no servidor; não
// recebe AST, valores nem contrato do cliente.
//
// Desde a T2.18 (C3) o motor vive em pocketbase/hooks/lib/decimal_engine.js e é
// carregado aqui com require: esta rota e o teste `src/lib/decimalEngine.test.ts`
// executam exatamente o mesmo texto.
routerAdd(
  'GET',
  '/backend/v1/dimensioning/selftest',
  (e) => {
    // C3 (T2.18): o motor vive em pocketbase/hooks/lib/decimal_engine.js.
    // Carregado com require DENTRO do handler (JSVM não expõe top-level — T1.10).
    // Proibido copiar o motor para outros hooks.
    const ENGINE = require(`${__hooks}/lib/decimal_engine.js`).ENGINE

    const role = e.auth.getString('role')
    if (role !== 'engenharia' && role !== 'admin') {
      return e.forbiddenError('Somente Engenharia ou Administrador podem rodar a prova do cálculo.')
    }

    const report = ENGINE.runSelfTest()
    return e.json(200, {
      modo: 'simulacao',
      aprovacao: false,
      aviso:
        'Simulação sintética para provar o motor no servidor. Não é cálculo real, não usa dados da Mercogeo e não aprova nenhuma solução técnica.',
      runtime: 'pocketbase-jsvm',
      executadoEm: new Date().toISOString(),
      versaoMotor: report.versaoMotor,
      resumo: report.resumo,
      casos: report.casos,
      memoria: report.memoria,
    })
  },
  $apis.requireAuth(),
)
