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
