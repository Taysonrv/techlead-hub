# Central de Implantação

## Painel de atendimentos e tarefas

Em **Tarefas vinculadas**, o cartão de cada tarefa apresenta o andamento, o responsável e o SLA da tarefa. Quando cadastrados, a promessa e o prazo combinado aparecem ao lado. O SLA de solução do atendimento continua separado.

Selecione o cartão para abrir o detalhe no mesmo painel. **Voltar** ou **Esc** retorna um nível por vez, preservando a pesquisa da lista. O **X** fecha o painel inteiro. Selecione **Mais ações** para copiar o número, o link ou o resumo. Expanda as seções abaixo dos vínculos para consultar dados técnicos e histórico.

## Prazos e acompanhamento

Em **Prazos e prioridade → Editar**, a liderança de Implantação e a administração podem marcar a solicitação de prioridade, registrar a promessa do Desenvolvimento e informar o prazo negociado. O registro da solicitação é interno ao Hub. A prioridade e o SLA vindos do Azure permanecem intactos. Para antecipar uma data, altere o campo e salve. O Hub registra autor e valores anterior e novo em auditoria e recusa gravações sobre uma revisão desatualizada.

No calendário, a data de promessa aparece em roxo e o prazo combinado em azul. O SLA aparece em verde quando faltam mais de dois dias corridos, amarelo nos dois dias anteriores, laranja no dia e vermelho após o vencimento. O SLA respeita o horário de Brasília. Promessas e combinados valem até o fim do dia. Os eventos mostram a situação por escrito, o cliente e o responsável. Selecione a tarefa para abrir os detalhes. Tarefas inativas saem da agenda.

**Seguir ticket** e **Seguir tarefa** acompanham o registro no projeto e fase escolhidos. O sino compara a situação sincronizada à última consulta. As mudanças entre consultas podem ser agrupadas. O Hub identifica interações pelas datas de ação do Movidesk e por revisões e datas de alteração do Azure, sem copiar comentários. Acompanhamentos de itens sem acesso não geram avisos. Deixar de seguir encerra os avisos individuais. Alertas gerais e da liderança seguem suas próprias regras.

## Aberturas na SIAGRI

1. Confira o e-mail e os nomes de cada consultor em **Equipes e consultores** e nos perfis ativos. A sincronização recupera o histórico da SIAGRI ao incluir novos nomes ou alterar os e-mails. O Hub também consulta o e-mail do autor nos dados históricos já salvos.
2. Use **Aberto por (Opened By)** na Central para filtrar pelo consultor. Apenas uma identificação inequívoca atribui crédito individual.
3. Em **Vínculos SIAGRI**, revise os casos sem vínculo. A liderança também pode usar **Sem vínculo** na tabela de consultores para revisar as pendências de cada pessoa no período, sem filtrar por cliente ou participante. O Hub verifica o assunto e a primeira ação pública disponível, com nomes e apelidos cadastrados. Se houver mais de um cliente possível, o ticket fica fora da apuração até a revisão. O processamento depende da sincronização das ações.
4. Selecione um projeto disponível na data da abertura. Para corrigir uma associação, desmarque **Só sem vínculo**. É possível mudar o cliente, retirar o vínculo ou restaurar a identificação automática. O vínculo manual fica no Hub e prevalece nas próximas consultas.

## Acessos e homologação

| Perfil | Acesso |
| --- | --- |
| Todos | Perfil, chat, conhecimento, calendário, previsão por cidade, notificações e Sobre e atualizações |
| Consultor de Implantação | Consulta e acompanhamento nos projetos vinculados |
| Liderança de Implantação | Gestão da carteira de Implantação, prazos, vínculos, clientes, relatórios e alertas de prazos |
| Coordenação | Consulta à Central e rotinas de gestão conforme as permissões do perfil |
| Administrador | Gestão de contas, configuração e operação completa |

A consulta à produção continua dependendo da autorização específica para os perfis dedicados. Para receber os avisos exclusivos de operação e versões, confira o destinatário e os temas em **Configurações da Central**. As notificações pessoais e de acompanhamento funcionam independentemente desse destinatário.

Antes da distribuição, validar no Windows com uma conta de liderança sem privilégios de administrador. Conferir a verificação de atualizações, a consulta do clima por cidade e UF, a abertura de tarefas pelo calendário e a entrega de notificações após uma sincronização real. A previsão usa a credencial central quando disponível e recorre ao IBGE e ao INMET sem chave individual. A consulta depende de conectividade com esses serviços.

## Rotina diária da liderança

As melhorias usam as abas existentes. A liderança de implantação e a administração podem registrar contatos e revisar o checklist. A coordenação com acesso à carteira pode consultar os indicadores. Os consultores mantêm o recorte autorizado.

- **Visão geral** reúne os compromissos de hoje, dos três próximos dias corridos e os atrasos em Minha Central. A agenda respeita o período, o cliente, a fase, a visão e as pessoas selecionadas. Ative **Incluir pendências anteriores** para considerar também tickets abertos e tarefas ativas que começaram antes do período. O Hub avalia os vencimentos em relação à data de hoje. Os três cards de prazos discriminam tickets do Movidesk e tarefas do Azure. Tickets abertos com SLA pausado ficam fora da contagem de vencimentos. A agenda também mostra bloqueios e tickets críticos. Cada registro conta uma vez por projeto em cada indicador e uma única vez na lista de prioridades, mesmo quando reúne mais de um motivo. Um SLA vencido hoje aparece tanto em **Para hoje** quanto em **SLA vencido**. Quando um card reúne os dois tipos, selecione **Tickets** ou **Tarefas** na lateral para consultar e exportar o grupo desejado. Nos compromissos das tarefas, o traço indica ausência de registro para o indicador e o zero indica que há dados, mas nenhuma ocorrência corresponde à condição. A referência de leitura é local e separada por usuário e seleção, incluindo o período e a opção de incluir pendências anteriores. No primeiro acesso são mostradas as mudanças do dia.
- **Entregas** permite filtrar cobranças e selecionar tarefas ativas para copiar uma mensagem para o Teams. Revise a mensagem antes de enviar. Ela inclui o impacto registrado. O texto do contato fica no Hub. A cópia não registra uma cobrança nem envia mensagens. Para manter o histórico, abra a tarefa e expanda **Cobranças e retornos**. O último contato define a próxima data. Um retorno retira a tarefa do filtro sem retorno. A contagem de reprogramações compara alterações entre duas datas de promessa preenchidas.
- **Projetos** reúne os marcos, as tarefas do Azure, os atendimentos do Movidesk e as movimentações do Hub. Salve as nove verificações de prontidão durante a preparação. O percentual indica itens conferidos e a virada continua sujeita ao processo de confirmação. Acompanhe também as janelas após a virada em **Estabilização**, com acesso à produção.
- **Consultores** compara a carga no recorte. A barra representa a proporção em relação ao maior total da equipe. Cada projeto ativo, projeto crítico, virada próxima, tarefa ativa ligada aos atendimentos do consultor e chamado crítico soma um ponto. A comparação indica concentração de trabalho e não mede horas trabalhadas.
- **Riscos e qualidade** permite revisar possíveis divergências de vínculos, fontes, liderança, autoria, SLA e situação entre ticket e tarefa. Ausência de abertura identificada não comprova falha de sincronização. Os casos SIAGRI sem cliente aparecem na visão de carteira ou equipe, sem restringir a um projeto ou participante.
- **Resultados** traz o resumo para copiar, o comparativo semanal e os dados mensais na reunião. Use **Apresentar** no próprio relatório. Excel e impressão/PDF usam o relatório completo. O cumprimento da promessa considera as entregas concluídas no período com previsão registrada, excluindo cancelamentos e remoções, comparadas com a última promessa cadastrada.

Em **Configurações → Central de Implantação** os pesos iniciais são 4 por impacto, 2 por atraso e 1 por dependência. O limite crítico inicial é de 4 pontos. Os fatores se acumulam. Uma fase bloqueada é crítica. Para projetos em implantação, uma virada vencida ou em janela crítica com pendências também indica risco crítico. A pontuação orienta a triagem e preserva as datas oficiais.
