// T2.28 - modelos de orcamento corrigidos pela planilha real (10/12/2026).
//
// A 0055/0058 semearam `geotecnia` (um modelo com seis campos) e `poliureia`.
// Tres decisoes do Paulo na T2.28 mudaram o desenho:
//
//  1) AS TRES COMPOSICOES DO BLOCO A SAO INDEPENDENTES. Numa proposta real pode
//     existir so estaca, so preenchimento, so nivelamento, ou duas delas. Com um
//     modelo unico de seis campos, um obrigatorio vazio derrubava os outros tres
//     itens. Agora sao tres modelos, cada um com as SUAS entradas obrigatorias.
//     O `J11` da planilha (V2+V6+V10) continua sendo a soma que o orcamento faz
//     quando as tres entram na mesma proposta - nao e um item do sistema.
//
//  2) ESTAQUES POR METRO LINEAR. A entrada passa de (num_estacas, prof_estaca)
//     para `metros_estaca` em metros. E a mesma conta (n x prof = metros), mas
//     nao depende das celulas V7/V8 da planilha, que NAO EXISTEM e faziam
//     profundidade != 3 m devolver zero em silencio.
//
//  3) O DIVISOR DO TAMBOR DE POLIUREIA SAIU DE 369 PARA 375.
//     O "410" da planilha era aproximacao do kit real: 220 + 196 = 416 kg.
//     416 x 10% = 41,6 -> truncado 41 -> 416 - 41 = 375 kg uteis.
//     Com 369 a planilha comprava um tambor a mais em 124 de 495 combinacoes de
//     area x espessura (25,1%). O caso de referencia (1000 m2 / 2 mm) nao muda.
//
// E ainda: `altura_batidas_cm` (cm) era, na verdade, o NUMERO DE BATIDAS - a
// planilha chama a celula J10 de "h (cm)" mas o V10 a multiplica como contagem.
//
// `__hooks` NAO EXISTE EM MIGRATIONS: a arvore vai inline, e
// src/lib/budgetInlineSeeds.test.ts prova que ela e identica a
// lib/budget_seeds.js.
migrate(
  (app) => {
    let autor = null
    try {
      autor = app.findFirstRecordByData('users', 'role', 'admin')
    } catch (_) {
      autor = null
    }
    if (!autor) {
      const qualquer = app.findRecordsByFilter('users', '', '', 1, 0)
      autor = qualquer.length > 0 ? qualquer[0] : null
    }
    if (!autor) return

    const MODELOS = [
      {
        code: "geotecnia-nivelamento",
        family: "geotecnia",
        source: "Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V) - celula V2",
        fields: [
                  {
                            "name": "area",
                            "unit": "m2",
                            "required": true,
                            "min": "1",
                            "max": "50000"
                  },
                  {
                            "name": "altura_cm",
                            "unit": "cm",
                            "required": true,
                            "min": "1",
                            "max": "100"
                  }
        ],
        items: [
                  {
                            "code": "geotecnia-nivelamento",
                            "label": "Kits de nivelamento",
                            "source_cell": "V2",
                            "output_unit": "1",
                            "precision": 0,
                            "rounding": "up",
                            "rule": {
                                      "kind": "round",
                                      "op": "roundUp",
                                      "places": "0",
                                      "operand": {
                                                "kind": "op",
                                                "op": "div",
                                                "left": {
                                                          "kind": "op",
                                                          "op": "mul",
                                                          "left": {
                                                                    "kind": "op",
                                                                    "op": "mul",
                                                                    "left": {
                                                                              "kind": "field",
                                                                              "field": "area"
                                                                    },
                                                                    "right": {
                                                                              "kind": "op",
                                                                              "op": "mul",
                                                                              "left": {
                                                                                        "kind": "field",
                                                                                        "field": "altura_cm"
                                                                              },
                                                                              "right": {
                                                                                        "kind": "number",
                                                                                        "value": "0.01",
                                                                                        "unit": "m/cm"
                                                                              }
                                                                    }
                                                          },
                                                          "right": {
                                                                    "kind": "number",
                                                                    "value": "75",
                                                                    "unit": "kg/m3"
                                                          }
                                                },
                                                "right": {
                                                          "kind": "number",
                                                          "value": "450",
                                                          "unit": "kg"
                                                }
                                      }
                            }
                  }
        ],
      },
      {
        code: "geotecnia-estaqueamento",
        family: "geotecnia",
        source: "Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V) - celula V6",
        fields: [
                  {
                            "name": "metros_estaca",
                            "unit": "m",
                            "required": true,
                            "min": "1",
                            "max": "10000"
                  }
        ],
        items: [
                  {
                            "code": "geotecnia-estaqueamento",
                            "label": "Kits de estaca",
                            "source_cell": "V6",
                            "output_unit": "1",
                            "precision": 0,
                            "rounding": "up",
                            "rule": {
                                      "kind": "round",
                                      "op": "roundUp",
                                      "places": "0",
                                      "operand": {
                                                "kind": "op",
                                                "op": "div",
                                                "left": {
                                                          "kind": "field",
                                                          "field": "metros_estaca"
                                                },
                                                "right": {
                                                          "kind": "number",
                                                          "value": "36",
                                                          "unit": "m"
                                                }
                                      }
                            }
                  }
        ],
      },
      {
        code: "geotecnia-preenchimento",
        family: "geotecnia",
        source: "Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V) - celulas S10/T10/V10",
        fields: [
                  {
                            "name": "area",
                            "unit": "m2",
                            "required": true,
                            "min": "1",
                            "max": "50000"
                  },
                  {
                            "name": "batidas",
                            "unit": "1",
                            "required": true,
                            "min": "1",
                            "max": "20"
                  }
        ],
        items: [
                  {
                            "code": "geotecnia-preenchimento",
                            "label": "Kits de preenchimento",
                            "source_cell": "V10",
                            "output_unit": "1",
                            "precision": 0,
                            "rounding": "up",
                            "rule": {
                                      "kind": "round",
                                      "op": "roundUp",
                                      "places": "0",
                                      "operand": {
                                                "kind": "op",
                                                "op": "mul",
                                                "left": {
                                                          "kind": "op",
                                                          "op": "div",
                                                          "left": {
                                                                    "kind": "op",
                                                                    "op": "div",
                                                                    "left": {
                                                                              "kind": "op",
                                                                              "op": "mul",
                                                                              "left": {
                                                                                        "kind": "op",
                                                                                        "op": "mul",
                                                                                        "left": {
                                                                                                  "kind": "round",
                                                                                                  "op": "roundDown",
                                                                                                  "places": "0",
                                                                                                  "operand": {
                                                                                                            "kind": "op",
                                                                                                            "op": "div",
                                                                                                            "left": {
                                                                                                                      "kind": "sqrt",
                                                                                                                      "operand": {
                                                                                                                                "kind": "field",
                                                                                                                                "field": "area"
                                                                                                                      }
                                                                                                            },
                                                                                                            "right": {
                                                                                                                      "kind": "number",
                                                                                                                      "value": "1.5",
                                                                                                                      "unit": "m2"
                                                                                                            }
                                                                                                  }
                                                                                        },
                                                                                        "right": {
                                                                                                  "kind": "round",
                                                                                                  "op": "roundDown",
                                                                                                  "places": "0",
                                                                                                  "operand": {
                                                                                                            "kind": "op",
                                                                                                            "op": "div",
                                                                                                            "left": {
                                                                                                                      "kind": "sqrt",
                                                                                                                      "operand": {
                                                                                                                                "kind": "field",
                                                                                                                                "field": "area"
                                                                                                                      }
                                                                                                            },
                                                                                                            "right": {
                                                                                                                      "kind": "number",
                                                                                                                      "value": "1.5",
                                                                                                                      "unit": "m2"
                                                                                                            }
                                                                                                  }
                                                                                        }
                                                                              },
                                                                              "right": {
                                                                                        "kind": "number",
                                                                                        "value": "50",
                                                                                        "unit": "1"
                                                                              }
                                                                    },
                                                                    "right": {
                                                                              "kind": "number",
                                                                              "value": "4600",
                                                                              "unit": "1"
                                                                    }
                                                          },
                                                          "right": {
                                                                    "kind": "number",
                                                                    "value": "10",
                                                                    "unit": "1"
                                                          }
                                                },
                                                "right": {
                                                          "kind": "field",
                                                          "field": "batidas"
                                                }
                                      }
                            }
                  }
        ],
      },
      {
        code: "poliureia",
        family: "poliureia",
        source: "Planilha NR2026XXX - GEOTECNIA - 2027 CBS (aba ORCAMENTARIA, colunas J e V) - celulas V15/W15/V16/W16/V17/W17/W18",
        fields: [
                  {
                            "name": "area",
                            "unit": "m2",
                            "required": true,
                            "min": "1",
                            "max": "50000"
                  },
                  {
                            "name": "espessura_mm",
                            "unit": "mm",
                            "required": true,
                            "min": "0.5",
                            "max": "10"
                  },
                  {
                            "name": "area_primer_normal",
                            "unit": "m2",
                            "required": false,
                            "min": "0",
                            "max": "50000"
                  },
                  {
                            "name": "area_primer_metalico",
                            "unit": "m2",
                            "required": false,
                            "min": "0",
                            "max": "50000"
                  }
        ],
        items: [
                  {
                            "label": "Poliureia (kg)",
                            "source_cell": "V15",
                            "output_unit": "kg",
                            "precision": 2,
                            "rounding": "half-up",
                            "rule": {
                                      "kind": "op",
                                      "op": "mul",
                                      "left": {
                                                "kind": "op",
                                                "op": "mul",
                                                "left": {
                                                          "kind": "field",
                                                          "field": "area"
                                                },
                                                "right": {
                                                          "kind": "field",
                                                          "field": "espessura_mm"
                                                }
                                      },
                                      "right": {
                                                "kind": "number",
                                                "value": "1.1",
                                                "unit": "kg/m2.mm"
                                      }
                            }
                  },
                  {
                            "label": "Tambores de poliureia",
                            "source_cell": "W15",
                            "output_unit": "1",
                            "precision": 0,
                            "rounding": "up",
                            "rule": {
                                      "kind": "round",
                                      "op": "roundUp",
                                      "places": "0",
                                      "operand": {
                                                "kind": "op",
                                                "op": "div",
                                                "left": {
                                                          "kind": "op",
                                                          "op": "mul",
                                                          "left": {
                                                                    "kind": "op",
                                                                    "op": "mul",
                                                                    "left": {
                                                                              "kind": "field",
                                                                              "field": "area"
                                                                    },
                                                                    "right": {
                                                                              "kind": "field",
                                                                              "field": "espessura_mm"
                                                                    }
                                                          },
                                                          "right": {
                                                                    "kind": "number",
                                                                    "value": "1.1",
                                                                    "unit": "kg/m2.mm"
                                                          }
                                                },
                                                "right": {
                                                          "kind": "number",
                                                          "value": "375",
                                                          "unit": "kg"
                                                }
                                      }
                            }
                  },
                  {
                            "label": "Primer normal (kg)",
                            "source_cell": "V16",
                            "output_unit": "kg",
                            "precision": 2,
                            "rounding": "half-up",
                            "rule": {
                                      "kind": "op",
                                      "op": "mul",
                                      "left": {
                                                "kind": "field",
                                                "field": "area_primer_normal"
                                      },
                                      "right": {
                                                "kind": "number",
                                                "value": "0.4",
                                                "unit": "kg/m2"
                                      }
                            }
                  },
                  {
                            "label": "Embalagens de primer normal",
                            "source_cell": "W16",
                            "output_unit": "1",
                            "precision": 0,
                            "rounding": "up",
                            "rule": {
                                      "kind": "round",
                                      "op": "roundUp",
                                      "places": "0",
                                      "operand": {
                                                "kind": "op",
                                                "op": "div",
                                                "left": {
                                                          "kind": "op",
                                                          "op": "mul",
                                                          "left": {
                                                                    "kind": "field",
                                                                    "field": "area_primer_normal"
                                                          },
                                                          "right": {
                                                                    "kind": "number",
                                                                    "value": "0.4",
                                                                    "unit": "kg/m2"
                                                          }
                                                },
                                                "right": {
                                                          "kind": "number",
                                                          "value": "15",
                                                          "unit": "kg"
                                                }
                                      }
                            }
                  },
                  {
                            "label": "Primer metalico (kg)",
                            "source_cell": "V17",
                            "output_unit": "kg",
                            "precision": 2,
                            "rounding": "half-up",
                            "rule": {
                                      "kind": "op",
                                      "op": "div",
                                      "left": {
                                                "kind": "field",
                                                "field": "area_primer_metalico"
                                      },
                                      "right": {
                                                "kind": "number",
                                                "value": "18",
                                                "unit": "m2/kg"
                                      }
                            }
                  },
                  {
                            "label": "Embalagens de primer metalico",
                            "source_cell": "W17",
                            "output_unit": "1",
                            "precision": 0,
                            "rounding": "up",
                            "rule": {
                                      "kind": "round",
                                      "op": "roundUp",
                                      "places": "0",
                                      "operand": {
                                                "kind": "op",
                                                "op": "div",
                                                "left": {
                                                          "kind": "op",
                                                          "op": "div",
                                                          "left": {
                                                                    "kind": "field",
                                                                    "field": "area_primer_metalico"
                                                          },
                                                          "right": {
                                                                    "kind": "number",
                                                                    "value": "18",
                                                                    "unit": "m2/kg"
                                                          }
                                                },
                                                "right": {
                                                          "kind": "number",
                                                          "value": "6.16",
                                                          "unit": "kg"
                                                }
                                      }
                            }
                  }
        ],
      },    ]

    const collection = app.findCollectionByNameOrId('budget_models')

    // O modelo `geotecnia` da 0058 NAO e apagado, de proposito.
    //
    // Ele carrega os itens do caso de referencia obrigatorio da T2.19 (Furos,
    // Injecao, Fechamentos de furo, Limpeza - planilha de teste de 1.000 m2 com
    // 10 cm), e `budget_reference_cases` aponta para `model_code = 'geotecnia'`.
    // Apagar o modelo derrubaria o caso e, com ele, a unica homologacao possivel
    // da familia. Fica como LEGADO de homologacao; quem orca usa os tres modelos
    // por composicao abaixo. A decisao de aposentar o legado e da T2.19.
    //
    // O que este migration NAO faz: mexer no legado. Nem em fields, nem em items,
    // nem em status.

    for (const modelo of MODELOS) {
      let existente = null
      try {
        existente = app.findFirstRecordByData('budget_models', 'code', modelo.code)
      } catch (_) {
        existente = null
      }

      // Rascunho existente e atualizado (o seed mudou); homologado e preservado.
      if (existente) {
        if (existente.getString('status') !== 'rascunho') continue
        existente.set('family', modelo.family)
        existente.set('source', modelo.source)
        existente.set('fields', modelo.fields)
        existente.set('items', modelo.items)
        app.save(existente)
        continue
      }

      const record = new Record(collection)
      record.set('code', modelo.code)
      record.set('family', modelo.family)
      record.set('version', 1)
      record.set('status', 'rascunho')
      record.set('source', modelo.source)
      record.set('fields', modelo.fields)
      record.set('items', modelo.items)
      record.set('created_by', autor.id)
      app.save(record)
    }
  },
  (app) => {
    for (const code of [
      'geotecnia-nivelamento',
      'geotecnia-estaqueamento',
      'geotecnia-preenchimento',
    ]) {
      try {
        const records = app.findRecordsByFilter('budget_models', 'code = {:code}', '', 100, 0, {
          code: code,
        })
        for (const record of records) app.delete(record)
      } catch (_) {}
    }
  },
)
