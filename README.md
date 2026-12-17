<div align="center">

<a href="https://th3usbit.github.io/mosaico/"><img src="docs/capa.jpg" width="100%" alt="Mosaico: a bolsa brasileira de hoje, bloco a bloco. Tela real do site com o mapa das ações, FIIs, ETFs e BDRs."></a>

O mapa da bolsa brasileira (B3): ações, FIIs, ETFs e BDRs numa tela só. O tamanho de cada bloco é quanto foi negociado, a cor é a variação do dia, e cada ativo tem um resumo de quem ele é. Atualizado sozinho durante o pregão, sem servidor, chave de API ou banco de dados.

<a href="https://th3usbit.github.io/mosaico/"><img src="docs/botao.svg" height="52" alt="Abrir o mosaico"></a>

[O que tem no site](#o-que-tem-no-site) · [Como funciona](#como-fica-no-ar-sem-servidor) · [Quais ativos aparecem](#quais-ativos-aparecem-no-mapa) · [Testes](#testes)

</div>

## O que tem no site

| Parte | Para quê |
|---|---|
| **Mapa** | Um bloco por ativo, agrupado por tipo e setor. A variação vem escrita dentro do bloco, então a leitura não depende só da cor. |
| **Resumo do dia** | Quantos ativos sobem, caem ou ficam estáveis, e as maiores altas e quedas entre os que têm negociação relevante. |
| **Ativo** | Preço, variação, quanto foi negociado, valor de mercado e posição no ranking do tipo. Embaixo, o **Sobre**: um resumo da empresa ou do fundo, com a ficha e a fonte. |
| **Tabela e busca** | Os mesmos dados, ordenáveis e navegáveis pelo teclado. A busca acha por código, nome ou nome popular ("Google" acha a Alphabet), sem se importar com acento (atalho `/`). |

Em português, inglês e espanhol. O horário é sempre o de Brasília, com o fuso escrito. A tela também diz se o pregão está aberto e a que horas fecha ou abre, já contando os feriados da B3 e o horário de verão dos Estados Unidos, que muda o fechamento.
Tem paleta para daltonismo (azul e laranja), tema claro e escuro (no botão do topo) e movimento reduzido para quem pede.

## Como fica no ar sem servidor

```
GitHub Actions                                        GitHub Pages
────────────────────────────────────────────         ─────────────────────────
todo dia útil, antes do pregão (carga completa):
  testa, compila o Java e a tela
  baixa a lista da B3, o histórico de 21 pregões,
  logos e o "Sobre" de cada ativo             ──────►  site estático: a tela e os
a cada 15 min no pregão (só preços):                   arquivos de dados do momento
  reaproveita logos, perfis e histórico do cache       (data/*.json, logos/*.svg)
```

- **O Java não é um servidor**: roda no Actions, grava os arquivos e termina. Quem abre o site só baixa arquivos; nenhum pedido sai do navegador para a B3, a CVM ou a Wikipédia.
- **O repositório não guarda dados.** Tudo é gerado a cada execução e vai direto para o Pages.
- **Se o mercado não carregar, a publicação para e o site anterior continua no ar.** A tela mostra a hora dos dados e avisa quando não conseguiu atualizar.
- **O mapa abre primeiro.** A tela baixa `data/map.json`, só com os ativos que entram no mapa, e depois o arquivo completo, usado na busca, na tabela e no resumo do dia. Em 4G lento, é o que faz o mapa aparecer antes.
- **Os preços podem ter até 15 minutos de atraso** (a lista pública da brapi), e o site avisa isso durante o pregão. Depois das 18:15 eles são finais, e o aviso some.

O agendamento do GitHub não é garantido: em horário cheio ele descarta execuções. Por isso o pregão é disparado de fora, com `gh workflow run "Publicar no Pages"` a cada 15 minutos, e o agendamento do próprio workflow fica de reserva, de hora em hora. Repositório público sem atividade por 60 dias tem o agendamento desligado; para religar, `gh workflow enable "Publicar no Pages"`. A carga completa leva uns 20 minutos: se o GitHub a entregar atrasada, com o pregão aberto, ela vira só preços, e a da noite (20:17) refaz o resto.

## Quais ativos aparecem no mapa

O mercado fracionário (PETR4F) fica de fora de tudo: é a mesma ação do lote padrão e contaria duas vezes nos totais. Também ficam fora os códigos só de letras (BOVA), que são o valor de referência de um ETF, sem negócios.

O mapa mostra os **ativos de maior negociação** de cada tipo; os demais ficam na tabela e na busca. O critério (`LiquidityScorer`) segue a lógica do Índice de Negociabilidade da B3:

1. Lê os arquivos diários públicos das séries históricas da B3 (COTAHIST) dos **últimos 21 pregões**, só mercado à vista e sem fracionário.
2. Em cada pregão, o peso do ativo é `(negócios / total de negócios)^(1/3) × (volume / volume total)^(2/3)`. O índice é a média dos pregões (dia sem negócio conta como zero).
3. Só entra quem negociou em pelo menos **95% dos pregões**, como no Ibovespa e no IBrA.
4. Dentro de cada tipo, ficam os mais negociáveis até somar **99% do índice** (corte do IBrA).
5. Se o histórico não puder ser lido, vale o volume financeiro do dia, com o mesmo corte de 99% e mínimo de R$ 1 mi.

O mapa ainda tira os blocos pequenos demais para logo, código e variação, sempre os menos negociados primeiro. Cada tipo mantém ao menos seu ativo mais negociado.

## O "Sobre" de cada ativo

Todo ativo tem um resumo, montado só com fontes públicas, gratuitas e sem chave:

| Tipo | Texto | Ficha |
|---|---|---|
| Ações | Introdução do artigo da **Wikipédia**; sem artigo, a atividade que a empresa declara à **B3**, com a escrita corrigida (`B3Text`) | Nome oficial, fundação, setor, segmento de listagem, site |
| BDRs | Wikipédia da empresa estrangeira, achada pelo nome oficial na lista de BDRs da B3 | Origem, fundação, site |
| FIIs | Montado com o informe mensal da **CVM**: segmento, gestão, início, cotistas e patrimônio | Nome oficial, segmento, administrador, patrimônio, cotistas |
| ETFs | Texto do tipo (ações, renda fixa, cripto ou FII, pelas listas da B3) | Tipo, administrador, gestor e patrimônio, do cadastro da CVM |

Do texto da Wikipédia saem só as sobras da página: códigos de bolsa e pronúncia entre parênteses, e avisos como "Este artigo é sobre…" (`WikiText`).

A **Wikidata** liga cada empresa aos seus códigos na B3 e dá o artigo em pt, en e es, o ano de fundação e o site. Quando o código não está lá, a empresa é procurada pelo nome oficial e pelo nome de pregão, e só vale um resultado que seja empresa, tenha o mesmo nome (ou apelido) e, para ações, seja do Brasil. Para BDRs, quem tem ações em bolsa na Wikidata vem primeiro: sem isso, "Rollins" trazia a faculdade, e não a empresa. Os poucos nomes que a busca não resolve têm o item certo anotado e conferido à mão (`artigos.json`). O texto acompanha o idioma do site: quando a fonte não tem a descrição no idioma da pessoa, entra uma versão curta escrita a partir do texto que ela tem, com o link para o original (`traducoes.json`). Se o artigo surgir na Wikipédia naquele idioma, ele passa a valer. Empresa nova, ainda sem essa versão, mostra o português, depois o inglês ou o espanhol. Para as poucas empresas sem artigo e sem atividade na B3, o texto é nosso, escrito a partir do site oficial delas (`sobre.json`). Se uma fonte não responder, fica o texto da carga anterior, e cada carga completa lista na página da execução quem ficou sem descrição ou sem versão em algum idioma. Ativo que não aparece em nenhuma lista ganha o texto geral do seu tipo, sem dado inventado.

## Rodando localmente

Precisa de JDK 21 e Node 22.

```bash
npm install
cd backend && ./mvnw -q package -DskipTests && cd ..
java -jar backend/target/mosaico-api-*.jar --mosaico.export.dir=frontend/public   # baixa os dados de verdade
npm run dev                                                                       # abra http://localhost:5173
```

Sem internet: acrescente `--mosaico.source=fixture` (dados de exemplo). Só os preços, aproveitando logos e perfis já gravados: `--mosaico.export.parts=market`.

## Testes

```bash
npm install && npx playwright install      # uma vez
npm run test:unit                          # Vitest: cores, layout, busca, formatação, URL, traduções
cd backend && ./mvnw -q test               # JUnit: normalização, liquidez, fontes do "Sobre", exportador
npm run test:e2e                           # Playwright em Chromium, Firefox e WebKit
```

Os testes de tela montam o site exatamente como no ar (a tela compilada e os arquivos gerados pelo exportador, com os dados de exemplo) e não usam a internet. Eles cobrem filtros, busca só com teclado, tabela, troca de idioma, paleta, estados de erro e de dados antigos, movimento reduzido, telas de 320 a 1920 px, acessibilidade (axe, WCAG 2.2 AA) e a coerência dos mesmos números em todas as partes.
`cd tests && npm run verify:live -- <endereço do site>` confere o site gerado com dados reais campo a campo contra a origem.

## Estrutura

```
backend/            Java 21 + Spring Boot: busca os dados, calcula a liquidez, monta o "Sobre" e grava os arquivos
frontend/           React + TypeScript + Vite: a tela (textos em src/i18n, iguais nos 3 idiomas)
tests/              backend (JUnit), unit (Vitest), e2e (Playwright), scripts (verificação ao vivo)
brand/              símbolo, logo e ícone
.github/workflows/  publicação no Pages e testes
```

## Marca

O símbolo é um quadrado dividido em peças pelo mesmo cálculo do mapa, com uma peça em âmbar: o ativo em foco. Tinta `#101a2b` e âmbar `#e0a100`. O nome é desenhado em curvas com IBM Plex Sans Condensed Bold. As imagens PNG saem de `cd frontend && npm run brand`.

## Aviso

Projeto educativo. Não é recomendação de investimento.

Dados: lista pública da [brapi](https://brapi.dev) (até 15 minutos de atraso), séries históricas e cadastros de empresas e fundos da [B3](https://www.b3.com.br), dados abertos da [CVM](https://dados.cvm.gov.br), [Wikidata](https://www.wikidata.org) (CC0) e resumos da [Wikipédia](https://www.wikipedia.org) (CC BY-SA 4.0, com link para o artigo em cada resumo). Tipografia IBM Plex (OFL). O botão de gráfico abre o ativo no [TradingView](https://br.tradingview.com). O projeto não tem relação com nenhuma dessas organizações.

Licença MIT.
