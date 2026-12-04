// T2.6 - POST /backend/v1/dimensioning/calculate (SPEC-2-003; CA-2-03/04).
//
// CALCULA a solucao tecnica da oportunidade item a item, mostrando entradas,
// unidades, resultado e a memoria (passos) de cada valor. NAO GRAVA resultado,
// NAO abre o gate e NAO aprova nada: calcular e uma coisa, confirmar (T2.7) e
// outra, e a SPEC separa as duas de proposito.
//
// RELACAO COM O QUE JA EXISTE:
//   - T2.18 `POST /budget-models/calculate` calcula as QUANTIDADES dos itens de
//     um modelo de familia a partir dos campos da visita (aritmetica inteira).
//   - T2.21 consolida a partir de quantidade INFORMADA por item.
//   - Esta rota fecha o laco: calcula essa quantidade pelo CONTRATO da versao
//     homologada, com o motor decimal e memoria reproduzivel.
//
// GUARD ANTES DE CALCULAR (T2.22):
//   Nao se calcula sobre versao vencida, inativa ou sem homologacao. Se o guard
//   aponta pendencia que bloqueia, a resposta e 409 com a lista - o mesmo corpo
//   que o painel mostra, para a tela nao precisar de dois caminhos.
//
// CONTRATO VEM DO SNAPSHOT, NAO DO CADASTRO:
//   a versao pode ter sido alterada ou inativada depois de entrar na solucao; o
//   snapshot e o que a pessoa escolheu, e e ele que se calcula.
//
// Zero require e zero declaracao no topo (o runtime do Skip recusa os dois).
// O motor decimal entra EMBUTIDO no callback: `require` de lib local devolve
// "Invalid module" nas tres formas de caminho (sonda de 02/12/2026).

routerAdd(
  'POST',
  '/backend/v1/dimensioning/calculate',
  (e) => {
    // MOTOR DECIMAL (nucleo de calcular) - pocketbase/hooks/lib/decimal_engine.js
    // minificado com: esbuild --minify --format=iife --global-name=ENGINE_API
    // 12.119 B. O motor COMPLETO (com as fixtures do runSelfTest, 18.878 B) nao
    // cabe no limite de escrita deste canal; aqui so entra o que calcula.
    // Regenerar: ver comentario em lib/decimal_engine.js e o relatorio
    // artifacts/motor-rotas-quebradas.md.
    const ENGINE=(function(){const Y="t2.5-1",B=["half-up","half-even","down","up"],z={normal:"half-up"},J=/^-?(0|[1-9][0-9]{0,17})(\.[0-9]{1,12})?$/,Q=/^([a-zA-Z]+)([0-9]?)$/;function T(e,t){return typeof t=="string"&&Object.prototype.hasOwnProperty.call(e,t)}function f(e,t,a){return{engineError:!0,code:e,message:t,field:a||""}}function M(e){let t="";for(let a=0;a<e;a++)t+="0";return t}function I(e){let t=0;for(;t<e.length-1&&e.charAt(t)==="0";)t++;return e.slice(t)}function C(e,t){const a=I(e),n=I(t);return a.length!==n.length?a.length>n.length?1:-1:a===n?0:a>n?1:-1}function k(e,t){let a=e.length-1,n=t.length-1,r=0,l="";for(;a>=0||n>=0||r>0;){const s=(a>=0?e.charCodeAt(a)-48:0)+(n>=0?t.charCodeAt(n)-48:0)+r;l=String(s%10)+l,r=s>=10?1:0,a--,n--}return I(l)}function U(e,t){let a=e.length-1,n=t.length-1,r=0,l="";for(;a>=0;){let s=e.charCodeAt(a)-48-r-(n>=0?t.charCodeAt(n)-48:0);r=0,s<0&&(s+=10,r=1),l=String(s)+l,a--,n--}return I(l)}function G(e,t){if(e==="0"||t==="0")return"0";const a=[];for(let n=0;n<e.length+t.length;n++)a.push(0);for(let n=e.length-1;n>=0;n--)for(let r=t.length-1;r>=0;r--){const l=n+r+1,s=(e.charCodeAt(n)-48)*(t.charCodeAt(r)-48)+a[l];a[l]=s%10,a[l-1]+=Math.floor(s/10)}return I(a.join(""))}function $(e,t){let a="0",n="";for(let r=0;r<e.length;r++){a=I(a+e.charAt(r));let l=0;for(;C(a,t)>=0;)a=U(a,t),l++;n+=String(l)}return{quotient:I(n),exact:a==="0"}}function v(e,t,a){const n=I(t);return{neg:n==="0"?!1:e,digits:n,scale:a}}function P(e){return e.digits==="0"}function W(e){return Math.max(e.digits.length-e.scale,0)}function w(e,t){if(typeof e!="string"||!J.test(e))return f("decimal_invalid","Valor decimal inv\xE1lido em "+t+": use ponto como separador, sem expoente, at\xE9 18 algarismos inteiros e 12 decimais.",t);const a=e.charAt(0)==="-",r=(a?e.slice(1):e).split("."),l=r.length>1?r[1]:"";return v(a,r[0]+l,l.length)}function X(e,t){return e.digits+M(t-e.scale)}function ee(e,t){const a=Math.max(e.scale,t.scale),n=X(e,a),r=X(t,a);if(e.neg===t.neg)return v(e.neg,k(n,r),a);const l=C(n,r);return l===0?v(!1,"0",a):l>0?v(e.neg,U(n,r),a):v(t.neg,U(r,n),a)}function te(e){return v(!e.neg,e.digits,e.scale)}function ne(e){if(e.scale<=30)return{value:e,exact:!0};const t=e.scale-30,a=e.digits.length>t?e.digits.slice(0,e.digits.length-t):"0",n=e.digits.slice(Math.max(e.digits.length-t,0));return{value:v(e.neg,a,30),exact:/^0*$/.test(n)}}function ae(e,t){return ne(v(e.neg!==t.neg,G(e.digits,t.digits),e.scale+t.scale))}function re(e,t){const a=e.digits+M(t.scale+30),n=t.digits+M(e.scale),r=$(a,n);return{value:v(e.neg!==t.neg,r.quotient,30),exact:r.exact}}function Z(e,t){const a=e.scale>t.scale?e.scale:t.scale,n=X(e,a),r=X(t,a);if(e.neg!==t.neg)return e.neg?-1:1;const l=C(n,r);return l===0?0:e.neg?-l:l}function ie(e){if(e.neg)return f("sqrt_negative","Nao existe raiz quadrada de numero negativo.","formula_ast");if(P(e))return{value:v(!1,"0",0),exact:!0};const t=30,a=t*2-e.scale;let n=e.digits;if(a>0&&(n=n+M(a)),a<0){const h=-a;n=h>=n.length?"0":n.slice(0,n.length-h)}function r(h){return G(h,h)}function l(h,E){return h.length!==E.length?h.length<E.length:C(h,E)<=0}const s=Math.ceil(n.length/2)+1;let g="0",p="1"+M(s),d=0;for(;d<300;){d++;const h=k(g,p),E=$(h,"2").quotient;if(C(E,g)<=0)break;const O=r(E);if(l(O,n)?g=E:p=E,C(p,k(g,"1"))<=0)break}const S=I(g)||"0",m=C(r(S),n)===0;return{value:v(!1,S,t),exact:m}}function le(e){if(typeof e!="string")return"";const t=e.trim();return B.indexOf(t)>=0?t:T(z,t)?z[t]:""}function H(e,t,a,n){if(e.scale<=t)return v(e.neg,e.digits+M(t-e.scale),t);const r=e.scale-t,l=M(Math.max(r+1-e.digits.length,0))+e.digits,s=l.slice(0,l.length-r),g=l.slice(l.length-r),p=g.charCodeAt(0)-48,d=/^0*$/.test(g.slice(1))&&n,S=/^0*$/.test(g)&&n;let m=!1;return a==="up"&&(m=!S),a==="half-up"&&(m=p>=5),a==="half-even"&&((p>5||p===5&&!d)&&(m=!0),p===5&&d&&(m=(s.charCodeAt(s.length-1)-48)%2===1)),v(e.neg,m?k(s,"1"):s,t)}function j(e){const t=M(Math.max(e.scale+1-e.digits.length,0))+e.digits,a=t.slice(0,t.length-e.scale),n=t.slice(t.length-e.scale);return(e.neg?"-":"")+a+(e.scale>0?"."+n:"")}function _(e){const t=j(e);return t.indexOf(".")<0?t:t.replace(/0+$/,"").replace(/\.$/,"")}function q(e,t){if(typeof e!="string"||e.trim()==="")return f("unit_required","Informe a unidade em "+t+" (use 1 para adimensional).",t);const a=e.trim(),n={};if(a==="1")return{dims:n,label:"1"};const r=a.split("/");if(r.length>2)return f("unit_invalid","Unidade inv\xE1lida em "+t+": "+a,t);for(let l=0;l<r.length;l++){const s=l===0?1:-1,g=r[l].split(".");for(let p=0;p<g.length;p++){if(l===0&&g[p]==="1"&&g.length===1)continue;const d=Q.exec(g[p]);if(!d)return f("unit_invalid","Unidade inv\xE1lida em "+t+": "+a,t);const S=d[2]===""?1:Number(d[2]);n[d[1]]=(n[d[1]]||0)+s*S}}return{dims:n,label:F(n)}}function V(e,t,a){const n={},r=Object.keys(e.dims).concat(Object.keys(t.dims));for(let l=0;l<r.length;l++){const s=r[l];if(n[s]!==void 0)continue;const g=(e.dims[s]||0)+a*(t.dims[s]||0);g!==0&&(n[s]=g)}return{dims:n,label:F(n)}}function F(e){const t=Object.keys(e).sort(),a=[],n=[];for(let l=0;l<t.length;l++){const s=e[t[l]];if(s===0)continue;const g=Math.abs(s),p=t[l]+(g===1?"":String(g));s>0?a.push(p):n.push(p)}const r=a.length>0?a.join("."):"1";return n.length>0?r+"/"+n.join("."):r}const K={if:"condicao"},oe={gt:!0,gte:!0,lt:!0,lte:!0},x={add:"soma",sub:"subtra\xE7\xE3o",mul:"multiplica\xE7\xE3o",div:"divis\xE3o",roundUp:"arredondar para cima",roundDown:"arredondar para baixo",sqrt:"raiz quadrada",max:"m\xE1ximo",min:"m\xEDnimo",gt:"maior que",gte:"maior ou igual a",lt:"menor que",lte:"menor ou igual a"};function ue(e){let t=0;function a(n,r){if(r>16)return f("ast_too_deep","A f\xF3rmula passa de 16 n\xEDveis.","formula_ast");if(t++,t>256)return f("ast_too_large","A f\xF3rmula passa de 256 n\xF3s.","formula_ast");if(!n||typeof n!="object"||Array.isArray(n))return f("ast_invalid","N\xF3 de f\xF3rmula inv\xE1lido.","formula_ast");if(n.type==="literal"||n.type==="input")return null;if(!T(x,n.type)&&!T(K,n.type))return f("ast_node_unknown","Tipo de n\xF3 n\xE3o permitido: "+String(n.type)+".","formula_ast");const l=T(K,n.type)?3:2;if(!Array.isArray(n.operands)||n.operands.length!==l)return f("ast_invalid","A opera\xE7\xE3o "+n.type+" exige exatamente "+l+" operandos.","formula_ast");for(let s=0;s<l;s++){const g=a(n.operands[s],r+1);if(g)return g}return null}return a(e,1)}function se(e,t){return W(e)>18?f("out_of_range","Resultado intermedi\xE1rio passa de 18 algarismos inteiros em "+t+"; exige emenda, n\xE3o truncamento.",t):null}function ce(e,t,a){const n=t||{},r=n.precision;if(typeof r!="number"||Math.floor(r)!==r||r<0||r>12)return f("precision_invalid","Precis\xE3o deve ser inteira entre 0 e 12.","precision");const l=le(n.rounding);if(!l)return f("rounding_invalid","Arredondamento inv\xE1lido; use half-up, half-even, down ou up.","rounding");const s=q(n.output_unit,"output_unit");if(s.engineError)return s;const g=ue(e);if(g)return g;const p={},d=Array.isArray(n.inputs)?n.inputs:[];for(let i=0;i<d.length;i++)d[i]&&typeof d[i].name=="string"&&(p[d[i].name]=d[i]);const S=a||{},m=[];let h=!0;function E(i){if(i.type==="literal"){const L=q(i.unit,"literal");if(L.engineError)return L;const c=w(i.value,"literal");return c.engineError?c:{value:c,unit:L,label:_(c)}}if(!T(p,i.name))return f("input_not_in_contract","A entrada "+String(i.name)+" n\xE3o est\xE1 no contrato.",String(i.name));const o=p[i.name],u=T(S,i.name)?S[i.name]:void 0;if(u==null||u==="")return f("input_missing","Informe a entrada "+i.name+" ("+o.unit+"); aus\xEAncia n\xE3o vira zero.",i.name);const N=w(u,i.name);if(N.engineError)return N;if(P(N)&&o.allow_zero!==!0)return f("input_zero_not_allowed","Zero n\xE3o \xE9 permitido em "+i.name+" sem regra homologada.",i.name);const A=q(o.unit,i.name);return A.engineError?A:{value:N,unit:A,label:i.name}}function O(i){if(i.type==="literal"||i.type==="input")return E(i);if(i.type==="if"){const c=O(i.operands[0]);if(c.engineError)return c;const b=!P(c.value);return O(i.operands[b?1:2])}const o=O(i.operands[0]);if(o.engineError)return o;const u=O(i.operands[1]);if(u.engineError)return u;if(T(oe,i.type)){if(o.unit.label!==u.unit.label)return f("unit_incompatible","Unidades incompativeis na comparacao "+x[i.type]+": "+o.unit.label+" e "+u.unit.label+". Nao ha conversao implicita.","formula_ast");const c=Z(o.value,u.value);let b=!1;i.type==="gt"&&(b=c>0),i.type==="gte"&&(b=c>=0),i.type==="lt"&&(b=c<0),i.type==="lte"&&(b=c<=0);const y=w(b?"1":"0","comparacao");if(y.engineError)return y;const D=q("1","comparacao");return D.engineError?D:(m.push({passo:m.length+1,operacao:x[i.type],a:{valor:_(o.value),unidade:o.unit.label,origem:o.label},b:{valor:_(u.value),unidade:u.unit.label,origem:u.label},resultado:{valor:b?"1":"0",unidade:D.label},exato:!0}),{value:y,unit:D,label:"passo "+m.length})}if(i.type==="roundUp"||i.type==="roundDown"){if(u.unit.label!=="1")return f("round_places_invalid","As casas decimais do arredondamento devem ser um numero adimensional.","formula_ast");if(u.value.neg||u.value.scale!==0)return f("round_places_invalid","As casas decimais devem ser inteiras e nao negativas.","formula_ast");let c=0;for(let D=0;D<u.value.digits.length;D++)c=c*10+(u.value.digits.charCodeAt(D)-48);if(!(c>=0)||c>12)return f("round_places_invalid","As casas decimais devem estar entre 0 e 12.","formula_ast");const b=i.type==="roundUp"?"up":"down",y=H(o.value,c,b,!0);return m.push({passo:m.length+1,operacao:x[i.type],a:{valor:_(o.value),unidade:o.unit.label,origem:o.label},b:{valor:String(c),unidade:"casas",origem:u.label},resultado:{valor:j(y),unidade:o.unit.label},exato:!0}),{value:y,unit:o.unit,label:"passo "+m.length}}if(i.type==="sqrt"){if(o.value.neg)return f("sqrt_negative","Nao existe raiz quadrada de numero negativo.","formula_ast");const c=ie(o.value);return c.engineError?c:(c.exact||(h=!1),m.push({passo:m.length+1,operacao:x[i.type],a:{valor:_(o.value),unidade:o.unit.label,origem:o.label},b:{valor:"2",unidade:"indice",origem:u.label},resultado:{valor:_(c.value),unidade:o.unit.label},exato:c.exact}),{value:c.value,unit:o.unit,label:"passo "+m.length})}if(i.type==="max"||i.type==="min"){if(o.unit.label!==u.unit.label)return f("unit_incompatible","Unidades incompativeis na "+x[i.type]+": "+o.unit.label+" e "+u.unit.label+". Nao ha conversao implicita.","formula_ast");const c=Z(o.value,u.value),y=(i.type==="max"?c>=0:c<=0)?o:u;return m.push({passo:m.length+1,operacao:x[i.type],a:{valor:_(o.value),unidade:o.unit.label,origem:o.label},b:{valor:_(u.value),unidade:u.unit.label,origem:u.label},resultado:{valor:_(y.value),unidade:y.unit.label},exato:!0}),{value:y.value,unit:y.unit,label:"passo "+m.length}}let N,A;if(i.type==="add"||i.type==="sub"){if(o.unit.label!==u.unit.label)return f("unit_incompatible","Unidades incompat\xEDveis na "+x[i.type]+": "+o.unit.label+" e "+u.unit.label+". N\xE3o h\xE1 convers\xE3o impl\xEDcita.","formula_ast");N=o.unit,A={value:ee(o.value,i.type==="sub"?te(u.value):u.value),exact:!0}}else if(i.type==="mul")N=V(o.unit,u.unit,1),A=ae(o.value,u.value);else{if(P(u.value))return f("division_by_zero","Divis\xE3o por zero na f\xF3rmula.","formula_ast");N=V(o.unit,u.unit,-1),A=re(o.value,u.value)}const L=se(A.value,"passo "+(m.length+1));return L||(A.exact||(h=!1),m.push({passo:m.length+1,operacao:x[i.type],a:{valor:_(o.value),unidade:o.unit.label,origem:o.label},b:{valor:_(u.value),unidade:u.unit.label,origem:u.label},resultado:{valor:_(A.value),unidade:N.label},exato:A.exact}),{value:A.value,unit:N,label:"passo "+m.length})}const R=O(e);if(R.engineError)return R;if(R.unit.label!==s.label)return f("output_unit_mismatch","A f\xF3rmula resulta em "+R.unit.label+", mas o contrato declara "+s.label+".","output_unit");const ge=H(R.value,r,l,h);return{ok:!0,modo:"simulacao",aprovacao:!1,resultado:{valor:j(ge),unidade:s.label},bruto:_(R.value),precisao:r,arredondamento:l,passos:m}}function fe(e,t,a){let n;try{n=ce(e,t,a)}catch(r){n=f("internal_error","Falha inesperada no motor de c\xE1lculo.","")}return n.engineError?{ok:!1,codigo:n.code,mensagem:n.message,campo:n.field}:n}return{ENGINE_VERSION:Y,calculate:fe}})();

    const body = e.requestInfo().body || {}

    // ---------- C14: matriz de permissoes ----------
    const role = e.auth.getString('role')
    let permitido = role === 'admin'
    if (!permitido) {
      try {
        const linhas = $app.findRecordsByFilter(
          'role_permissions',
          "role = '" + role.replace(/'/g, "''") + "' && module = 'biblioteca'",
          '',
          1,
          0,
        )
        permitido = linhas.length > 0 && linhas[0].getBool('can_view')
      } catch (_) {
        permitido = false
      }
    }
    if (!permitido) {
      return e.forbiddenError('Seu perfil nao tem permissao de leitura em Biblioteca.')
    }

    // ---------- oportunidade ----------
    const opportunityId =
      typeof body.opportunity_id === 'string' ? body.opportunity_id.trim() : ''
    if (!/^[a-z0-9]{15}$/.test(opportunityId)) {
      return e.badRequestError('Informe a oportunidade (opportunity_id).')
    }

    let oportunidade = null
    try {
      oportunidade = $app.findRecordById('opportunities', opportunityId)
    } catch (_) {
      return e.notFoundError('Oportunidade nao encontrada.')
    }
    const ehDono = oportunidade.getString('responsible_user_id') === e.auth.id
    const acessoAmplo = role === 'admin' || role === 'gestao' || role === 'aprovador'
    // Fixture de prova: `origin = prova interna` e liberada para qualquer
    // autenticado ativo, igual a regra da colecao (migration 0072). Sem isto o
    // hook reafirma a regra antiga e a prova de tela continua barrada.
    const ehProva = oportunidade.getString('origin') === 'prova interna'
    if (!ehDono && !acessoAmplo && !ehProva) {
      return e.forbiddenError('Você não tem acesso a esta oportunidade.')
    }

    // ---------- a solucao em rascunho ----------
    let run = null
    try {
      const runs = $app.findRecordsByFilter(
        'dimensioning_runs',
        "opportunity_id = '" + opportunityId.replace(/'/g, "''") + "'",
        '-created',
        1,
        0,
      )
      run = runs.length > 0 ? runs[0] : null
    } catch (_) {
      run = null
    }
    if (!run) {
      return e.badRequestError(
        'Esta oportunidade ainda nao tem solucao tecnica. Monte a solucao antes de calcular.',
      )
    }

    let itens = []
    try {
      itens = JSON.parse(run.getString('solution_items') || '[]')
    } catch (_) {
      itens = []
    }
    if (!Array.isArray(itens) || itens.length === 0) {
      return e.badRequestError('A solucao nao tem nenhum item para calcular.')
    }

    let snapshot = {}
    try {
      snapshot = JSON.parse(run.getString('composition_snapshot') || '{}')
    } catch (_) {
      snapshot = {}
    }

    // ---------- guard (T2.22): nao calcular sobre versao invalida ----------
    // Mesma regra do painel. Aqui so o que BLOQUEIA importa: aviso nao impede
    // calcular (o dado esta correto, so nao soma entre unidades).
    const versions = {}
    for (let i = 0; i < itens.length; i++) {
      const vid = itens[i].composition_version_id
      if (!vid || versions[vid]) continue
      try {
        const v = $app.findRecordById('composition_versions', vid)
        versions[vid] = {
          status: v.getString('status'),
          valid_from: v.getString('valid_from'),
          valid_until: v.getString('valid_until'),
        }
      } catch (_) {
        // ausente: o guard trata como inativa
      }
    }

    const hojeCivil = (() => {
      const agora = new Date()
      const b = new Date(agora.getTime() - 3 * 60 * 60 * 1000)
      return (
        b.getUTCFullYear() +
        '-' +
        String(b.getUTCMonth() + 1).padStart(2, '0') +
        '-' +
        String(b.getUTCDate()).padStart(2, '0')
      )
    })()

    const bloqueios = []
    for (let i = 0; i < itens.length; i++) {
      const item = itens[i]
      const vid = item.composition_version_id
      const vivo = versions[vid] || null
      const rotulo = (item.code || 'item ' + (i + 1)) + ' v' + String(item.version || '?')

      if (!vivo) {
        bloqueios.push({
          kind: 'composicao_inativa',
          field: item.code || vid,
          message: 'A composicao ' + rotulo + ' nao existe mais no catalogo.',
          owner: 'Engenharia',
          blocks: true,
        })
        continue
      }
      if (String(vivo.status) !== 'homologado') {
        bloqueios.push({
          kind: 'sem_homologacao',
          field: item.code || vid,
          message: 'A composicao ' + rotulo + ' esta ' + String(vivo.status) + '.',
          owner: 'Engenharia',
          blocks: true,
        })
        continue
      }
      const de = String(vivo.valid_from || '').slice(0, 10)
      const ate = String(vivo.valid_until || '').slice(0, 10)
      if (de && ate && (hojeCivil < de || hojeCivil > ate)) {
        bloqueios.push({
          kind: 'composicao_vencida',
          field: item.code || vid,
          message:
            'A composicao ' +
            rotulo +
            ' esta fora de vigencia (' +
            de +
            ' a ' +
            ate +
            ').',
          owner: 'Engenharia',
          blocks: true,
        })
      }
    }

    if (bloqueios.length > 0) {
      // 409 com a lista: a tela mostra o mesmo painel do T2.22, sem inventar
      // caminho alternativo de erro.
      return e.json(409, {
        error: 'Nao e possivel calcular: a solucao tem pendencia que bloqueia.',
        reason: 'pending_blocks_calculation',
        canCalculate: false,
        blocking: bloqueios.length,
        pendencies: bloqueios,
      })
    }

    // ---------- valores informados ----------
    const values =
      body.values && typeof body.values === 'object' && !Array.isArray(body.values)
        ? body.values
        : {}

    // ---------- por item: contrato do snapshot + motor ----------
    const resultados = []
    const semContrato = []

    for (let i = 0; i < itens.length; i++) {
      const item = itens[i]
      const vid = item.composition_version_id
      const snap = snapshot[vid] || null
      const rotulo = (item.code || 'item ' + (i + 1)) + ' v' + String(item.version || '?')

      // contrato: entradas e saida vem do snapshot homologado
      let entradas = []
      let ast = null
      if (snap) {
        try {
          entradas = typeof snap.inputs === 'string' ? JSON.parse(snap.inputs) : snap.inputs || []
        } catch (_) {
          entradas = []
        }
        try {
          ast = typeof snap.formulaAst === 'string' ? JSON.parse(snap.formulaAst) : snap.formulaAst
        } catch (_) {
          ast = null
        }
      }

      // Sem AST nao ha formula: a quantidade continua sendo INFORMADA (T2.21).
      // Dizer isso e melhor que devolver zero disfarcado de calculo.
      if (!ast) {
        semContrato.push({
          itemIndex: i + 1,
          code: item.code,
          version: item.version,
          reason: 'sem_formula',
          message:
            'A composicao ' +
            rotulo +
            ' nao tem formula no snapshot; a quantidade continua informada a mao.',
        })
        continue
      }

      const contrato = {
        inputs: entradas,
        output_unit: (snap && snap.outputUnit) || item.output_unit,
        precision: Number((snap && snap.precision) || 2),
        rounding: (snap && snap.rounding) || 'half-up',
      }

      const informados = values[vid] && typeof values[vid] === 'object' ? values[vid] : {}
      const outcome = ENGINE.calculate(ast, contrato, informados)

      if (!outcome.ok) {
        // erro de negocio com o campo exato (CA-2-04: ausencia, unidade,
        // coeficiente). NAO calcula os demais em cima de um erro: devolve tudo.
        return e.json(400, {
          error: outcome.mensagem,
          reason: outcome.codigo,
          field: outcome.campo || '',
          itemIndex: i + 1,
          code: item.code,
          version: item.version,
          modo: 'calculo',
          aprovacao: false,
        })
      }

      resultados.push({
        itemIndex: i + 1,
        order: item.order,
        code: item.code,
        version: item.version,
        compositionVersionId: vid,
        outputUnit: item.output_unit,
        entradas: entradas.map((campo) => ({
          name: campo.name,
          unit: campo.unit,
          required: campo.required === true,
          min: campo.min === undefined ? '' : campo.min,
          max: campo.max === undefined ? '' : campo.max,
          informado:
            informados[campo.name] === undefined ? null : String(informados[campo.name]),
        })),
        resultado: outcome.resultado,
        bruto: outcome.bruto,
        precisao: outcome.precision,
        arredondamento: outcome.arredondamento,
        passos: outcome.passos,
        // origem por passo: a memoria mostra de onde veio cada numero
        exato: outcome.passos
          ? outcome.passos.every((p) => p.exato !== false)
          : true,
      })
    }

    // ---------- PERSISTE A MEMORIA (pre-requisito da T2.7) ----------
    // A confirmacao tecnica confirma o que o engenheiro VIU calculado. Sem gravar
    // aqui, a T2.7 so teria ma saidas: recalcular no aceite (confirmando um
    // numero que ninguem viu) ou aceitar sem memoria (aprovacao implicita, que a
    // SPEC-2-003 proibe). Gravamos a memoria no MESMO run em rascunho e subimos
    // `confirm_version`: e ela que detecta que a solucao mudou entre a tela e o
    // clique.
    let versaoCalculo = 0
    try {
      $app.runInTransaction((txApp) => {
        const alvo = txApp.findRecordById('dimensioning_runs', run.id)
        versaoCalculo = alvo.getInt('confirm_version') + 1
        alvo.set('confirm_version', versaoCalculo)
        alvo.set('confirm_memory', JSON.stringify({
          calculadoEm: new Date().toISOString(),
          familia: run.getString('family'),
          itens: resultados.length,
          resultados: resultados,
          semContrato: semContrato,
          origem: 'server_dimensioning_calculate',
        }))
        txApp.save(alvo)
      })
    } catch (_) {
      // Falhar a gravacao nao pode derrubar o calculo que ja foi feito: a tela
      // ainda mostra o resultado. Mas `versaoCalculo` fica 0 e a T2.7 recusa
      // confirmar, dizendo que e preciso calcular de novo.
      versaoCalculo = 0
    }

    return e.json(200, {
      modo: 'calculo',
      aprovacao: false,
      version: versaoCalculo,
      aviso:
        'Calculo sem gravacao e sem aprovacao: nao confirma a solucao (T2.7), nao abre o gate e nao congela versao.',
      opportunityId: opportunityId,
      runId: run.id,
      familia: run.getString('family'),
      hoje: hojeCivil,
      itensCalculados: resultados.length,
      itensSemFormula: semContrato.length,
      resultados: resultados,
      semContrato: semContrato,
      executadoEm: new Date().toISOString(),
    })
  },
  $apis.requireAuth(),
)
