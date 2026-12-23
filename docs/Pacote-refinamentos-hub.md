# Pacote de refinamentos do Hub

Candidato à homologação sobre a versão 2.1.0-rc.16. A entrega integra os PRs 86 a 90. A publicação do instalador e a mudança de versão são etapas separadas. Não há nova migração de banco.

## Regras para conferir os resultados

- No Início, as filas consideram atendimentos SIMER nos estados New, InAttendance e Stopped. Críticos, Parados e Prazo podem se sobrepor. Ao abrir uma fila, o Hub preserva a carteira e a hora de referência, sem aplicar o período de abertura nem o responsável padrão. Atualizações da fonte podem mudar os registros.
- O prazo considera primeiro a data de solução do SLA e, na ausência dela, o vencimento do ticket. O contador mostra tempo corrido. Tickets com SLA pausado ficam fora da fila de vencimentos. A classificação de atenção operacional continua separada.
- Em Tickets, a comparação usa o intervalo imediatamente anterior com a mesma quantidade de dias. Sem movimento anterior, o Hub evita calcular crescimento percentual sobre zero.
- Minha Operação considera o recorte carregado, limitado aos 500 atendimentos mais recentes e às tarefas vinculadas ou atribuídas conforme as regras da tela. O filtro de hoje reúne críticos, vencidos, prazos em até 24 horas e bloqueios ativos.
- Clientes agrupa assuntos iguais do mesmo cliente, ignorando acentos, maiúsculas e espaços repetidos. Mostra os cinco grupos com mais ocorrências. É um sinal para investigação. Assuntos semelhantes podem ter causas diferentes.
- Resultados da Equipe usa o responsável atual e compara entradas, resoluções e backlog. Para comparar duas pessoas, mantenha o filtro geral de responsável em Todos.
- Qualidade mede categoria e serviço nos tickets abertos. Inclui causa para problemas e motivo para dúvidas. O denominador soma apenas campos aplicáveis, inclusive em tickets sem falhas, antes da paginação.
- Usuários com acesso ao Dashboard veem a última sincronização bem-sucedida de cada fonte. Há aviso após três intervalos configurados ou se faltar registro de sucesso.

## Roteiro de homologação

1. Abra os indicadores com Produção e Implantação. Compare contagens com a lista sem filtros extras. Saia da fila, filtre por cliente, salve uma visão, redimensione uma coluna e volte à lista depois de abrir outra página.
2. Favorite um atendimento no detalhe. Teste o resumo para Teams, o link interno e o compartilhamento no chat. O link usa a origem atual e requer acesso ao Hub. Visões, larguras e favoritos ficam no dispositivo por conta e carteira. A lista de recentes e a posição duram a sessão.
3. Use duas contas de teste em conversas distintas. Confira o sino com o aplicativo minimizado na bandeja do Windows. Marcar lidas deve manter o chat pendente. Responda pelo sino, abra a conversa e confira a leitura no outro computador.
4. Silencie uma conversa e envie nova mensagem. O contador deve permanecer, sem alerta da conversa. Reative os alertas, marque como não lida e reabra. Confira a busca com um termo exclusivo de outra equipe e a persistência de uma mensagem fixada após mais de 100 mensagens.
5. Compare o painel de qualidade com os campos dos tickets da mesma carteira. Teste o gráfico mensal de SLA, o comparativo de analistas e uma seleção sem dados. Verifique tabelas e cabeçalhos nos temas claro e escuro e em tela pequena.
6. No desktop empacotado com backend local, valide o aviso com um serviço de desenvolvimento na porta do Hub. Nenhum processo deve ser encerrado automaticamente. Teste maximização normal, tela cheia pelo botão e F11, e saída por Esc.

Para reverter antes da publicação, volte à branch anterior e gere novamente os três componentes. Nenhuma dessas verificações exige publicar uma versão.
