# Central de Implantação SIMER

A rota `/implantacao` usa o mesmo banco, tema, login e integrações do Hub. Administradores e coordenadores do Suporte têm acesso pelo próprio perfil. O módulo de documentos exige a migração `20261223120000_implementation_documents`. Atualize os servidores e instalações que compartilham o banco antes de habilitar os novos perfis. Versões antigas não conhecem as restrições da nova área.

## Atualização do banco

Na pasta `backend`, com as dependências da versão instaladas, confira o destino de `DATABASE_URL` e os backups. Execute `npm run prisma:migrate:deploy` uma vez por banco. O comando aplica todas as migrações pendentes. Em seguida, atualize os servidores e aplicativos conectados. Um editor antigo da carteira pode descartar os campos novos.

O Hub armazena as versões dos documentos em `ImplementationDocument` no PostgreSQL. Considere o volume de anexos nos backups. Para ambientes web com proxy, ajuste o limite de envio para comportar arquivos de até 10 MB e os campos do formulário. A verificação de formato no servidor não substitui uma análise antimalware. O módulo registra envios e downloads em `AuditLog`.

## Condução de um projeto

1. Em **Novo projeto**, informe a organização no Movidesk. Complete o contrato, os contatos, os módulos, o escopo, os critérios de aceite e as dependências. A liderança que cria um projeto fica vinculada como líder. A administração pode alterar esse vínculo.
2. Em **Equipe**, selecione as contas e confira os nomes no Movidesk. Em **Acompanhamento**, ajuste a data inicial, a previsão e o progresso informado pela liderança. O percentual é uma estimativa independente da quantidade de fases concluídas.
3. Use **Salvar e anexar** para registrar o projeto e abrir os documentos. Em projetos existentes, use **Projetos → Gerenciar → Documentos**. Selecione a fase e o título. Um novo envio com o mesmo título e fase preserva as versões anteriores. Cada arquivo é salvo imediatamente. São aceitos PDF, DOCX, XLSX, PPTX, JPG e PNG. Somente administração e liderança de Implantação podem listar, enviar ou baixar arquivos.
4. Em **Cronograma**, registre responsáveis, prazos, conclusões e decisões. Handoff, homologação e transição ao suporte exigem o nome de quem deu o aceite. Esse registro é declaratório. A evidência pode ser anexada à fase.
5. Em **Projetos**, acompanhe os atrasos e bloqueios, abra o plano de ação e consulte os atendimentos. O cronograma acompanha todo o projeto. Os filtros de período delimitam os atendimentos e as tarefas. A planilha da reunião inclui fases, responsáveis, prazos e situação. Os arquivos, o contato e o número do contrato ficam fora da exportação automática.
6. A administração confirma a data efetiva de go-live. Acompanhe o pós-go-live e registre a passagem para o suporte. Para marcar a etapa como **Encerrado**, é preciso concluir essa transição. O **Histórico** mantém as 100 alterações mais recentes da ficha. Projetos antigos preservam os vínculos e as datas existentes sem preenchimento retroativo de aceites.

## Ativação

1. Como administrador ou coordenador, abra **Gestão → Central de Implantação**. Também é possível usar o acesso rápido do início ou buscar “Implantação” com Ctrl+K. Confira CAMP, COAGRO, COOPERMUTUM e DEX SEEDS. A COOAZUL continua disponível para consulta individual em **Projeto → COOAZUL · A confirmar**. O administrador pode confirmar a participação em **Editar projeto**. A COMAG tem histórico de Implantação anterior a 23/10/2026.
2. Em **Configurações → Central de Implantação → Equipes e consultores**, informe os nomes exatos das equipes de Implantação no Movidesk, um por linha. Em **Usuários**, confira os vínculos com os responsáveis do Movidesk. A função organizacional é descritiva e não concede acesso.
3. Em **Novo projeto**, registre a organização com o nome exato do Movidesk. A liderança e o administrador podem cadastrar, alterar o início e a previsão, preencher etapa, impedimentos e próximos passos e vincular consultores em **Projetos → Editar projeto**. Dados já importados são recalculados ao salvar. A próxima sincronização incremental do Movidesk busca o histórico público de novas organizações nas fontes atual e arquivada, a partir de 2026. O botão Atualizar apenas consulta a base local.
4. Para quem vai trabalhar exclusivamente na Implantação, em **Configurações → Equipe e acessos → Permissões por usuário**, escolha uma conta não administradora e selecione **Área de trabalho**. A liderança vê a carteira inteira. O consultor vê só os projetos em que está vinculado como consultor. Uma conta sem vínculo vê a orientação para solicitar cadastro.
5. Para a liderança, habilite **Consultar a carteira SIMER em produção** para ver também os clientes que já estavam em produção no Hub. No perfil de consultor a permissão adicional continua limitada aos projetos vinculados após a virada. Teste o próximo login. Ao voltar ao Suporte, marque novamente as permissões das rotinas desejadas.

## Regras de acesso e de operação

- Coordenadores do Suporte podem consultar toda a carteira de Implantação, sem trocar de área ou perder rotinas. Podem configurar a rotina, os critérios e os alertas. A edição de projetos, as permissões de contas e a consulta após a virada seguem as regras próprias. Uma conta com o perfil dedicado de consultor continua restrita aos projetos atribuídos, mesmo que tenha o cargo de coordenador.
- A administração define o líder, o perfil de acesso, a entrada efetiva em produção e as permissões de acesso. A liderança pode atualizar etapa, progresso, previsão, impedimento e próximos passos. Consultores têm acesso de leitura. Evite informações sensíveis em campos livres, pois todos os vinculados ao projeto podem lê-los.
- Os perfis de Implantação utilizam uma área própria, com perfil pessoal e chat do Hub. A API restringe o acesso às rotinas gerais e à resolução de contextos de incidentes. O chat mantém as permissões de participação das conversas. Revise os grupos existentes ao mudar um usuário de área.
- O servidor guarda a configuração no registro `implementation.simer.v1` de `SystemSetting`. O controle de revisão impede a substituição silenciosa de modificações simultâneas. Após conflito, atualize a Central e reaplique o ajuste. Outros processos consultam as alterações em até um minuto enquanto o banco está acessível.
- A previsão não muda a carteira. A entrada efetiva separa tickets pela criação no Movidesk e tasks pela criação no Azure a partir da meia-noite de Brasília. Registros anteriores à virada permanecem na Implantação. Ajustes na data efetiva afetam também os filtros de carteira do Suporte, mantendo suas regras de responsabilidade. A virada da COMAG é fixa.
- A Central visível acompanha os ciclos concluídos e verifica mudanças na base compartilhada a cada 20 segundos. Com os agendadores ativos e sem intervalo explícito, a cadência durante a consulta passa a um minuto, respeitando execuções em andamento e limites das APIs. Ao sair da tela, o Hub retoma os intervalos habituais. Um ciclo incremental bem-sucedido sem novos chamados também atualiza o horário do Movidesk.
- **Atualizar** relê o banco local. Os resultados dependem das últimas sincronizações de Movidesk e Azure e do enriquecimento dos históricos. As datas apresentadas na Central seguem Brasília. As regras de importação existentes iniciam em janeiro de 2026.

## Equipe e acompanhamento

- Em **Configurações → Central de Implantação → Equipes e consultores → Importar JSON**, a administração, a coordenação do Suporte e a liderança de Implantação podem carregar a lista privada de participantes, revisar os nomes e salvar. O arquivo contém `formato` igual a `hub-equipe-v1` e uma lista `equipe` com `name`, `email`, `owner` (nome exato no Movidesk), `client` (nome do projeto ou vazio para a carteira) e `goLive` (verdadeiro limita a participação à etapa Virada). Uma nova importação substitui a lista após confirmação. Não inclua dados pessoais no repositório.
- Quando o campo de responsável fica vazio, o Hub procura o usuário ativo pelo e-mail e usa o nome vinculado no Movidesk ou o nome da lista. A correspondência dos atendimentos é pelo nome completo, ignorando caixa e acentos. A lista não cria usuários e não concede permissões. Somente quem configura a rotina pode consultar a lista com os e-mails.
- Na **Visão geral**, a tabela cruza a categoria e o status atual do Movidesk. A contagem padrão usa a data de abertura. Em **Mais filtros**, é possível incluir pendências e soluções de chamados anteriores. Selecione uma célula ou total para consultar os atendimentos correspondentes.
- Em **Atendimentos** ou **Adequações e melhorias**, **CSV para Monday** gera uma tabela com uma linha por ticket filtrado. Na importação, use **Item** como nome e **ID Movidesk** como identificador para conferir duplicidades. Datas em AAAA-MM-DD. O Hub não envia dados ao Monday automaticamente.
- A DEX SEEDS também aceita DEX como nome exato. Na primeira sincronização após a atualização, o Movidesk recupera o histórico desse cliente. Uma previsão sem ano não confirma uma entrada em produção.

## Indicadores

Na barra de filtros, escolha o projeto e abra **Período geral** para selecionar um intervalo ou datas personalizadas. A opção **Carteira** aparece para quem pode consultar Produção. Em **Mais filtros**, escolha a visão e o participante. Ao recolher os campos, os filtros ativos ficam visíveis e podem ser removidos individualmente. **Limpar filtros** restaura a visão inicial do mês.

O aviso de mapeamento parcial aparece em **Consultores**. A aba **Riscos e qualidade** informa quantos projetos precisam de atenção. Use o ícone de informação dos indicadores para consultar as regras de contagem.

- **Coopermutum** também inclui tickets públicos de SIAGRI SISTEMAS e da matriz de Rio Verde quando o título contém a palavra inteira Coopermutum ou Copermutum. O vínculo independe do responsável e da marcação SIMER. Produtos excluídos e AGROSYS ficam fora da Central. A organização original aparece nos detalhes e no CSV. Na primeira sincronização incremental após a atualização, o Hub recupera os títulos atuais e históricos desde 01/01/2026. A data de início e a virada do projeto continuam limitando os resultados visíveis.
- **Carteira** inclui tickets públicos não excluídos de clientes do projeto com SIMER identificado no serviço ou equipe, sem AGB, Clover ou Siagri Web. O início informado restringe os registros do projeto. A Central usa o cadastro de projetos como limite de acesso em todas as visões.
- **Equipe** conta cada ticket uma vez se houve vínculo da equipe atual ou anterior, ou participação de um integrante pela criação, responsabilidade ou ação. A identificação usa o responsável vinculado no Movidesk ou o nome do usuário se não houver vínculo. Acentos e caixa são ignorados. As participações individuais não devem ser somadas para obter o total.
- **Compartilhados** exige participação da Implantação e equipe atual de Suporte ou task ativa vinculada. **Minha operação** usa o responsável atual vinculado ao projeto.
- **Tasks** mostra Correção Clientes, Evolução e APOIO do cliente e da fase selecionada. Os vínculos usam o número da task ou os IDs de ticket, sem expor outros clientes. Fora da visão geral da carteira, entram apenas tasks vinculadas a tickets do recorte.
- O período filtra aberturas e soluções separadamente. O saldo mostra quais chamados do recorte continuam em aberto. As tarefas entram pela criação ou conclusão no intervalo. A opção de incluir anteriores também considera tarefas anteriores ainda ativas. O tempo médio considera horas corridas até solução ou fechamento, com duração válida. O SLA usa finalizados com data e resultado reconhecido do Movidesk. Um traço indica ausência de medição.
- Alertas na Central destacam impedimentos, previsão ultrapassada, chamados críticos ou vencidos e tasks bloqueadas. O vencimento considera o prazo de solução ou o prazo geral na ausência dele, exceto SLA pausado. Nenhum alerta é enviado externamente.
- O CSV inclui resumo dos projetos, evolução do período, tickets e tasks. A busca local filtra a respectiva lista na aba ativa. O arquivo contém dados dos clientes autorizados e deve ser compartilhado apenas com destinatários autorizados.

## Adequações e melhorias

Em **Gestão → Central de Implantação → Adequações e melhorias**, filtre por projeto, período, natureza, status do Movidesk ou situação das tarefas. A busca também aceita número da tarefa, responsável e versão. Os cartões contam atendimentos únicos. Um atendimento com tarefa ativa faz parte do total com tarefa. Pendências do Azure continuam visíveis mesmo quando o atendimento foi encerrado em outro mês, sem alterar os indicadores gerais do Movidesk.

A categoria explícita de Adequação ou Melhoria do Movidesk tem prioridade. Na ausência dela, a Central considera o tipo da tarefa, o rótulo inicial do assunto e as etiquetas e o título das Evoluções vinculadas. Uma Evolução genérica ou sinais contraditórios ficam em **A classificar**. O registro de origem permanece inalterado.

- **Sem tarefa** indica que o Hub não encontrou número nem vínculo no recorte autorizado. **Só no Movidesk** indica que existe número, mas nenhum status do Azure está disponível na carteira.
- O vínculo usa o número da tarefa, o ticket de origem ou o número exato entre os participantes. O Azure prevalece para a situação de cada tarefa. Em demandas compartilhadas, o cliente participante precisa estar identificado e o vínculo precisa ser explícito. Para registros da matriz SIAGRI na Coopermutum ou sem cliente no Azure, exige-se o vínculo explícito. Nesses casos a Central mostra o andamento, sem o título nem os demais tickets da tarefa.
- Abra o número do atendimento ou o indicador da tarefa para ver os vínculos, o responsável, a última alteração disponível, os bloqueios e a versão entregue. Encerrar uma tarefa não encerra automaticamente o atendimento. O CSV inclui uma linha por vínculo e preserva os atendimentos sem tarefa.

## Gráficos de Resultados

Os filtros da Central se aplicam aos gráficos. Períodos de até 45 dias mostram cada dia. Para comparar meses, escolha **Este semestre** ou **Este ano**.

- O fluxo de atendimentos usa a data de abertura e a data de solução do Movidesk separadamente. Um atendimento aberto antes do período pode contar como resolvido no período.
- Correções contam tarefas únicas do Azure pela criação e pela conclusão registrada. Adequações e melhorias contam aberturas de tickets, mesmo sem tarefa.
- O SLA de solução considera apenas resolvidos com medição. Lacunas indicam falta de medição.
- Pendências anteriores só entram quando a opção correspondente está marcada. Selecione um cliente para investigar os vencidos.

## Alertas exclusivos da liderança

1. Confirme que a conta está ativa, aprovada e não é administradora. Só a administração pode trocar o perfil da conta. Pesquise por nome ou e-mail. Se a pessoa ainda não usa a liderança de Implantação, confira o aviso e confirme a troca de área somente se puder substituir o acesso às rotinas gerais. A confirmação preserva acesso à produção e ao conhecimento quando já concedidos. Após a troca, faça novo login.
2. Em **Configurações → Central de Implantação**, ative **Habilitar notificações**, escolha uma liderança e marque os tipos de aviso. Clique em **Salvar configurações**. A engrenagem na Central leva à mesma seção. Na área exclusiva de Implantação, a liderança acessa apenas as configurações da rotina.
3. Na conta escolhida, use o sino para consultar os avisos e ajustar as preferências. Para receber avisos do Windows, mantenha o Hub Desktop em execução, inclusive na bandeja, e permita as notificações do aplicativo.

Para pausar os avisos, desligue **Habilitar notificações** e salve. O Hub mantém o destinatário e os tipos escolhidos. Ao reativar os alertas ou trocar de destinatário, o acompanhamento começa naquele momento. Alterar só um tipo de aviso filtra os eventos da janela atual. As preferências pessoais da liderança continuam valendo.

A lista considera os últimos 100 avisos dos 45 dias mais recentes a partir da ativação. Os alertas de tarefas, entregas e riscos e os resumos usam projetos ativos em implantação. Com permissão de produção, a destinatária também recebe aberturas públicas na carteira SIMER em produção quando o autor é um consultor identificado. Aberturas, soluções, novas tarefas, mudanças de status, responsável, bloqueio, priorização e versões dependem da sincronização do Movidesk e do Azure. O aviso de versão usa a entrega informada na tarefa do Azure e agrupa a mesma versão por cliente. Não consulta a execução do pipeline. A instalação no cliente exige confirmação separada.

Os avisos recentes podem aparecer na tela enquanto o aplicativo está em execução. Ao voltar, consulte o sino para ver os eventos disponíveis. Não há disparo de e-mail ou Teams.

## Validação antes da liberação

Compare um cliente no Movidesk com a Central. Confira um chamado transferido de Implantação para Suporte, uma task vinculada, a data de virada e o total mensal. Entre com um consultor sem projeto e depois com apenas um projeto. Verifique que a troca de URL não abre as telas gerais de Suporte. Confirme com a liderança a carteira, os nomes das equipes, os vínculos e as datas pendentes antes de usar os resultados como avaliação individual.

## Projetos e acompanhamento

- A tela concentra as datas e a equipe em **Projetos**. Os dados da escala anterior continuam salvos. O cadastro não modifica a entrada efetiva em produção automaticamente.
- **Consultores com conta no Hub** permite à liderança vincular contas aprovadas com perfil de consultor, liberando a consulta ao projeto. **Consultores pelo nome no Movidesk** serve apenas para identificar pessoas nos indicadores. Use o nome completo. A correspondência ignora caixa, acentuação e espaços repetidos. Se duas pessoas tiverem o mesmo nome, confirme o vínculo antes de atribuir autoria.
- **Criado por** usa o autor da abertura no Movidesk. Em **Consultores**, clique em **Criados no período** para ver apenas essas aberturas. Participações consideram também ações, atribuições e histórico do projeto. Uma alteração posterior de responsável não muda o autor.
- A busca com **Ctrl+K** aceita cliente, título e número com ou sem #. A administração e a coordenação encontram a Implantação no menu principal. A área da liderança e dos consultores tem busca restrita aos seus próprios projetos e às carteiras permitidas. Um vínculo compartilhado dá acesso ao andamento da tarefa, preservando os detalhes do outro cliente.
- Em **Resultados**, as barras de aberturas e soluções abrem os chamados do dia ou do mês selecionado. Os gráficos respeitam o período geral sem ampliar o intervalo. A diferença entre os volumes não representa o total em aberto.

A carteira reconhece COOPERMUTUM e a grafia COPERMUTUM como um único cliente. Ao atualizar uma carteira anterior sem o cliente, a Central inclui o projeto e aproveita a previsão completa da escala SIMER, se disponível. A frente AGROSYS continua somente no planejamento. A inclusão não concede acesso a consultores nem confirma a entrada em produção.

## Piloto 2.1.0-rc.17

- Na visão geral, confira as últimas sincronizações concluídas do Movidesk e do Azure. O botão Atualizar relê o banco. Uma fonte atrasada exige conferir a sincronização antes da reunião. Os limites iniciais são 120 minutos de defasagem, 48 horas sem movimento, 4 horas para o SLA e janelas de atenção e crítica de 15 e 3 dias até a virada. A administração, a coordenação do Suporte e a liderança de Implantação podem ajustá-los em **Configurações → Central de Implantação → Critérios de acompanhamento**.
- Em **Plano de ação**, registre responsável, prazo e vínculo opcional com ticket ou tarefa. A alteração alimenta o histórico. Se outra pessoa já tiver salvo, atualize a Central e confira os dados antes de repetir a edição.
- Em **Entregas**, a versão encontrada indica uma entrega técnica. Registre o resultado da homologação e a validação do cliente separadamente para cada projeto. Uma tarefa compartilhada pode ter decisões diferentes em cada cliente. Os registros ficam no Hub e não alteram Movidesk nem Azure.
- Em **Resultados**, compare as duas semanas que terminam na data final selecionada. Confira pendências por idade e setor, reaberturas e adequações ainda sem classificação. Para a reunião, exporte Excel XML ou use a impressão para salvar em PDF. O CSV para o Monday é uma importação manual.
- **Estabilização** usa a entrada efetiva em produção e requer acesso à produção. Escolha 7, 15, 30, 60 ou 90 dias. A janela termina, no máximo, hoje.
- Configure o destinatário exclusivo em **Configurações → Central de Implantação**. Confira no sino os avisos de abertura, impedimento, mudança de prazo, versão e go-live. Os resumos diário e semanal (segunda-feira) têm referência às 8h de Brasília e dependem da atualização dos avisos no Hub. Para receber avisos na área de trabalho, mantenha o aplicativo em execução, inclusive na bandeja.

Antes da distribuição, valide em Windows com uma base de homologação. Compare os totais com as origens, confira uma tarefa bloqueada da COOPERMUTUM aberta em nome da SIAGRI e uma entrega compartilhada entre dois projetos. Teste a validação em apenas um deles. Confira a ausência de alertas exclusivos na conta de outro usuário e o acesso restrito de um consultor. Mantenha o piloto separado do canal geral até o aceite.
