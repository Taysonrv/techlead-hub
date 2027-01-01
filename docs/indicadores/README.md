# Indicadores do Suporte

Abra **Análises → Indicadores do Suporte** em desenvolvimento com backend e frontend desta branch. A rota é `/visao-operacional/indicadores`. Durante a homologação, a permissão `management` protege o menu, a página e a API. O acesso nominal da equipe depende de decisão da Coordenação.

## Navegação e escopo

**Indicadores** mantém os 11 quadros da coordenação. Use a expansão para alternar entre quadros, selecionar um valor e pesquisar nos campos da tabela. A exportação em Excel inclui todas as linhas do recorte atual, na ordem aplicada, inclusive as que estão fora da área visível. Ao trocar de quadro, a pesquisa e o destaque são limpos. Os filtros do topo permanecem.

A antiga rota de Resultados da Equipe redireciona para **Operação** nesta mesma tela, preservando os parâmetros de reunião. Links diretos para as seções operacionais começam na semana atual. O painel principal continua iniciando no mês corrente. Os menus de pessoas omitem os três nomes retirados da equipe, sem excluir chamados históricos dos totais.

| Seção | Conteúdo incorporado |
| --- | --- |
| Operação | Entradas, resoluções, pendências, backlog ativo, parados e pontos de atenção |
| Qualidade | SLAs operacionais, exclusões das medições e avaliações de satisfação |
| Equipe | Comparação de até dois responsáveis, barras por período, backlog, acumulados e comparativo de volume |
| Carteira | Distribuições por status, categoria, cliente e serviço |
| Entregas | Correções e evoluções no Azure, versões e vínculos com os chamados |

As cinco seções usam a consulta de atendimentos públicos da carteira operacional e mantêm os detalhes laterais, a cópia do resumo, a apresentação com consulta fixada e o PDF conjunto. Os recortes de produção compartilham período, cliente, equipe e responsável com os indicadores. Outras carteiras mantêm as seleções de pessoas, equipes e clientes separadas. A semana parcial compara os mesmos dias da semana anterior.

O backlog oficial reconstrói a posição do último dia selecionado. O backlog operacional mostra chamados ativos na última consulta, ainda que tenham sido abertos antes da seleção. As medições de qualidade operacionais continuam seguindo a regra da carteira e podem divergir dos indicadores oficiais.

## Consulta na tela expandida

- **Ampliar lista** oculta os gráficos temporariamente. **Mostrar gráficos** retorna ao quadro com o mesmo recorte, pesquisa e ordenação.
- No quadro e na lista, nomes longos são abreviados para leitura. Se houver coincidência de primeiro e último nome na mesma lista, os nomes originais são mantidos. Passe o mouse para conferir o nome completo. A pesquisa, os agrupamentos e a exportação usam os nomes originais.
- No Backlog, a tabela identifica o dia da posição. Ao selecionar um valor no Backlog ou no celular, a lista fica logo abaixo dos filtros. Nos demais quadros, em monitor, a tabela tem rolagem independente.
- Para investigar diferenças em relação ao pacote, confira a posição do Movidesk e exporte a lista sem termos de pesquisa e sem seleção de gráfico. Compare pelo número do ticket e pela coluna correspondente ao movimento no CSV. A referência é uma fotografia de 31/12/2026 às 08h56. A carteira atual pode conter aberturas posteriores e trocas de equipe.

## Dados e cobertura

O endpoint de leitura `GET /api/support-indicators` usa o banco já sincronizado pelo Hub. Não requer migração. O botão de atualização relê o banco. A posição vem da última importação bem-sucedida da API do Movidesk. Na ausência dela, a tela sinaliza o uso da última importação local. A data civil segue Brasília.

- O painel usa os clientes de produção da especificação e os analistas de Suporte do Hub por padrão. Para substituir as listas, configure `INDICATORS_CLIENTS` e `INDICATORS_MEMBERS` no ambiente do backend, separando nomes com ponto e vírgula. Reinicie o backend.
- Confira no ambiente de destino a cobertura dos tickets e dos históricos desde janeiro de 2025, as avaliações de tipo 2 e os apontamentos desde junho de 2026, inclusive em tickets internos e de outros clientes. A consulta não dispara carga retroativa. O aviso junto à posição indica lacunas detectáveis, sem garantir a completude da importação.
- Sem histórico não se reconstrói o backlog pelo status atual. Se faltar perfil do autor no evento, o painel sinaliza a limitação e não usa o perfil de hoje. Os horários úteis explicam o consumo. O prazo oficial define o resultado do SLA.
- A efetividade usa os totais publicados de setembro a novembro de 2026 nos meses completos sem filtro de responsável. Nos demais casos usa 8,8 h por pessoa e dia útil com apontamento, excluindo o dia em andamento. A linha de meta do aging permanece desativada.

## Reproduzir a conferência com a referência de 31/12/2026

Mantenha o pacote interno extraído e o JSON gerado fora do repositório. Execute com Node 24, Python 3.10 ou superior, Playwright para Python e Chromium. Inicie o Vite em um terminal com `npm run dev --prefix frontend`. No outro, na raiz do repositório, ajuste a pasta local do pacote.

```powershell
$pacote = "$HOME\Documents\indicadores"
$dados = Join-Path $env:TEMP ("indicadores-" + [guid]::NewGuid() + ".json")
python frontend/scripts/check-indicator-clicks.py "$pacote\referencia" $dados
node frontend/scripts/check-indicators.mjs $dados "$pacote\conferencia\numeros-de-referencia.json"
node frontend/scripts/check-indicator-tickets.mjs $dados "$pacote\conferencia"
```

Se o Vite escolher outra porta, ajuste `VITE_PORT`. A conferência carrega a referência offline, lê os conjuntos já preparados pelo protótipo e injeta a resposta apenas na página de teste. O primeiro teste verifica o destaque, o total lógico da tabela virtualizada, a primeira linha, a reversão por segundo clique e por **Ver todos**, e a última linha anual. Os testes do domínio validam separadamente a transformação de eventos brutos. A conferência da base da Coordenação exige comparar a resposta autorizada do Hub no mesmo instante de corte.

## Critérios para a validação com a Coordenação

| Critério | Evidência local |
| --- | --- |
| 1 e 2. Totais e filtros | Dez cenários de referência, incluindo cliente, equipe e combinação. Conferência por ticket em novembro e dezembro. |
| 3. Seleções | Teste de 696 seleções nos 11 quadros, incluindo ida e volta da lista ampliada com pesquisa ativa. Em SLA de Solução, **Fora do prazo** retorna 19 registros de 173. |
| 4. Somas | Soma por agente, total por faixa e posse de Suporte e cliente conferidos nos cenários. |
| 5. Escopo | Testes de domínio para exclusões, transições de status e exceções. Ticket interno contribui apenas nas horas. |
| 6. Períodos | Testes dos dez períodos, dia útil, limites e comparações. |
| 7. Retorno | X e Esc, preservação do período e do cliente, limpeza seletiva. |
| 8. Volume | Consulta anual de 4.096 movimentos, rolagem até a última linha e inversão da ordem. |
| 9. Layout | O teste de cliques verifica a altura da tabela e a largura da página nos 11 quadros a 1920 × 1080, 1366 × 768 e 390 × 844. A revisão com nomes longos também incluiu 1536 × 695 e 1024 × 640 no Chromium. Conferir também no aplicativo instalado. |
| 10. Homologação | Pendente de validação lado a lado com a Coordenação e definição de visibilidade nominal antes da liberação. |

### Contagem esperada e obtida na base de conferência

| Período ou filtro | Abertos | Resolvidos | Backlog |
| --- | ---: | ---: | ---: |
| Setembro | 203 / 203 | 214 / 214 | 78 / 78 |
| Outubro | 173 / 173 | 178 / 178 | 63 / 63 |
| Novembro | 159 / 159 | 143 / 143 | 71 / 71 |
| Dezembro | 203 / 203 | 198 / 198 | 67 / 67 |
| Ano de 2026 | 2.101 / 2.101 | 1.995 / 1.995 | 67 / 67 |
| 25 a 31/12 | 36 / 36 | 38 / 38 | 67 / 67 |
| 30/12 | 10 / 10 | 15 / 15 | 67 / 67 |
| Novembro, COAP | 59 / 59 | 51 / 51 | 23 / 23 |
| Novembro, N1 | 63 / 63 | 59 / 59 | 7 / 7 |
| Novembro, Bom Jesus e N2 | 21 / 21 | 17 / 17 | 12 / 12 |

O cenário de 30/12 traz 67 no fechamento desse dia e 73 no dia anterior. Para investigar os 69 vistos no Hub, comparar horário de atualização, filtros e IDs das duas listas no mesmo instante. Checar primeiro mudanças de equipe e responsável, corte de produção, exclusões e último evento até o corte.
