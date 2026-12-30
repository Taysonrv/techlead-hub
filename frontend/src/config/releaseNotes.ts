export type ReleaseNoteItem = {
  title: string;
  description: string;
};

export type ReleaseNote = {
  version: string;
  title?: string;
  items: readonly ReleaseNoteItem[];
};

export const FALLBACK_APP_VERSION = import.meta.env.VITE_APP_VERSION || (import.meta.env.PROD ? "2.1.0-rc.19" : "development");

export const releaseNotes: Record<string, ReleaseNote> = {
  "2.1.0-rc.19": {
    version: "2.1.0-rc.19",
    title: "Implantação, entregas e resultados da equipe",
    items: [
      { title: "Minha Central", description: "Acompanhe prioridades e bloqueios no período escolhido. Confira SLA, promessa do Desenvolvimento e prazo combinado também no calendário." },
      { title: "Consultores e clientes", description: "Filtre por quem abriu o atendimento. Revise as solicitações da SIAGRI sem cliente identificado e ajuste os vínculos na Central." },
      { title: "Do ticket à tarefa", description: "Consulte a tarefa e volte ao ticket no mesmo painel. Siga registros para receber avisos. Nas evoluções, a previsão vem da Iteration do Azure." },
      { title: "Fluxos do Teams", description: "Configure até três grupos de implantação por cliente para receber cards de abertura e de conclusão com a versão entregue." },
      { title: "Busca e problemas conhecidos", description: "Pesquise atendimentos, tarefas, evoluções e problemas conhecidos juntos. Revise os problemas sugeridos a partir das tarefas do Azure." },
      { title: "Resultados da Equipe", description: "Compare responsáveis por barras horizontais. Filtre pela legenda e abra os registros pelo gráfico. Os cards de qualidade, carteira e alertas ficam alinhados." },
    ],
  },
  "2.1.0-rc.18": {
    version: "2.1.0-rc.18",
    title: "Atualização do Hub Suporte SIMER",
    items: [
      { title: "Atualização pelo canal beta", description: "Esta publicação reúne as melhorias da rc.17 em uma versão que o atualizador consegue oferecer a quem já tinha essa numeração." },
      { title: "Backlog e resolução por agente", description: "Selecione um dia da curva ou o valor de um agente para consultar os tickets. O backlog de dias anteriores é estimado." },
      { title: "Filtros e cards", description: "Escolha Dia para analisar uma única data. Os cards seguem o mesmo padrão visual e o fundo do modo claro ganhou contraste." },
      { title: "Resultados da Equipe", description: "Compare semanas e imprima os resultados da reunião. Em Desempenho e SLA, acompanhe a evolução mensal." },
      { title: "Central de Implantação", description: "Acompanhe fases, prazos e aceites. A administração e a liderança de Implantação podem consultar as versões dos documentos por fase." },
      { title: "Navegação e chat", description: "Acesse Clientes e Analistas em Análises. Use F11 para alternar a tela cheia e acompanhe as mensagens pelos avisos do chat." },
    ],
  },
  "2.1.0-rc.17": {
    version: "2.1.0-rc.17",
    title: "Novo Dashboard e Central de Implantação",
    items: [
      { title: "Backlog dia a dia", description: "Compare a posição atual com a média e o pico do período. Selecione um ponto para abrir os tickets. Os dias anteriores são estimativas." },
      { title: "Resolução por agente", description: "Compare resolvidos, fechados e avaliações. Escolha as séries pelos totais e abra os atendimentos pelo valor de cada agente." },
      { title: "Filtros e cards", description: "Escolha Dia para consultar uma única data. Os cards seguem um padrão visual e o modo claro ganhou mais contraste." },
      { title: "Resultados da Equipe", description: "Use os comparativos semanais na reunião, consulte os detalhes e imprima o relatório. Em Desempenho e SLA, veja a evolução mensal." },
      { title: "Projetos de Implantação", description: "Acompanhe fases, responsáveis, aceites e estabilização. A administração e a liderança de Implantação podem anexar documentos por fase." },
      { title: "Navegação e chat", description: "Encontre Clientes e Analistas em Análises. Use F11 no Desktop. A contagem de mensagens e os avisos do chat foram corrigidos." },
    ],
  },
  "2.1.0-rc.16": {
    version: "2.1.0-rc.16",
    title: "Carteiras, prazos e avisos da equipe",
    items: [
      { title: "Carteira nos indicadores", description: "No Dashboard e em Desempenho & SLA, escolha Produção, Implantação ou as duas carteiras juntas. Em Resultados da Equipe, combine carteira, período e responsável." },
      { title: "André Dias no Suporte N1", description: "Os filtros, resultados e relatórios da equipe passaram a incluir André Luis de Lima Dias." },
      { title: "Avisos de tarefas no Teams", description: "Quando o número do Movidesk é preenchido depois da abertura de um apoio ou correção, o Hub volta a avaliar o envio. A identificação de autores foi ajustada para reconhecer também as variações do nome de Luiz Antônio." },
      { title: "Prazos e revisão de pendências", description: "Consulte os atendimentos com risco de vencer o SLA de solução e os casos em N1 que precisam de acompanhamento. Analistas podem programar seus lembretes de qualidade. A revisão considera tarefas concluídas ou canceladas ao identificar pendências." },
      { title: "Conversas no Hub", description: "O chat diferencia arquivar um canal da equipe e remover uma conversa da sua lista. A busca e os rascunhos também foram ajustados." },
    ],
  },
  "2.1.0-rc.15": {
    version: "2.1.0-rc.15",
    title: "Relatórios por setor, revisão de pendências e uso do Hub",
    items: [
      {
        title: "Relatórios por cliente e setor",
        description: "Escolha o período no card e confira o resultado em tela, no Excel ou no PDF executivo. O diagnóstico reúne recorrências, correções, versões e ajustes solicitados ao Produto.",
      },
      {
        title: "Clientes, Evoluções e Dashboard",
        description: "Os cards de Clientes acompanham o período geral e aceitam um intervalo próprio. Evoluções considera toda a carteira SIMER e tarefas de qualquer criador. O Dashboard compara as resoluções por agente em colunas.",
      },
      {
        title: "Coordenação e prazos",
        description: "Os filtros ficaram visíveis e os gráficos usam melhor o espaço. O cumprimento da OLA de Fábrica considera as tarefas concluídas e o painel detalha os vínculos que faltam para o cálculo.",
      },
      {
        title: "Qualidade e investigação",
        description: "Programe os dias de revisão das pendências de cada analista e abra os atendimentos pela fila prioritária. A Central de Investigação reúne evidências para orientar a análise.",
      },
      {
        title: "Alertas da equipe e clima",
        description: "O fluxo do Teams reconhece as tarefas de apoio e correção abertas pelos quatro analistas da equipe. A previsão do tempo usa a configuração compartilhada no navegador e no Desktop.",
      },
      {
        title: "Configurações e uso do Hub",
        description: "As configurações estão organizadas por assunto. Em Uso do Hub, administradores podem consultar dias, tempo ativo e rotinas por usuário desde o início da coleta.",
      },
    ],
  },
  "2.1.0-rc.14": {
    version: "2.1.0-rc.14",
    title: "Resultados por cliente, entregas e experiência Desktop",
    items: [
      {title:"Resultados da Equipe",description:"Gráficos com renderização SVG/HTML independente de dimensões automáticas, cards proporcionais e consulta por ponto; cards padronizados, CSAT por data de pesquisa, rankings completos e entregas filtradas por responsável e período."},
      {title:"Clientes e comparações",description:"Tela integrada com indicadores padronizados, comparação entre períodos, evolução mensal, métricas de qualidade e exportação em PDF no cabeçalho."},
      {title:"Correções e versões",description:"Entregas por data oficial de conclusão no Azure, deduplicação de Tasks, evolução de seis meses e rastreabilidade por versão e atendimento."},
      {title:"Gráficos mais diretos",description:"Legendas clicáveis para ocultar séries e consulta por mês ao clicar nos pontos; participação por cliente oculta no foco individual."},
      {title:"Liderança e coordenação",description:"Acompanhamento de resolutividade, evidências de OKRs e espaço semanal de coordenação com controle de acesso."},
      {title:"Pendências e favoritos",description:"Pendências públicas com critérios temporais revisados e atalhos de cards e rotinas favoritos."},
      {title:"Popups de notificações",description:"Avisos recentes habilitados aparecem na interface; a fila preserva excedentes e avisos do Windows não dependem da permissão do navegador Electron."},
      {title:"Clima no aplicativo",description:"Chave WeatherAPI central, criptografada e configurável por administrador; a política de segurança permite os ícones oficiais do provedor."},
      {title:"Confiabilidade",description:"Revisão de denominadores de SLA, resolução no primeiro contato, CSAT pela data da pesquisa e distinção entre entrega registrada e instalação no cliente."},
    ],
  },
  "2.1.0-rc.11": {
    version: "2.1.0-rc.11",
    title: "Recuperação de integrações mais confiável",
    items: [
      { title: "Importação de .env do Windows", description: "Arquivos com BOM UTF-8 agora são lidos corretamente ao recuperar a SYSTEM_CONFIG_KEY." },
      { title: "Prioridade da chave recuperada", description: "No Desktop instalado, a chave protegida pelo Windows prevalece sobre uma variável de ambiente antiga após reiniciar." },
      { title: "Diagnóstico mais claro", description: "A conectividade do banco é informada separadamente da compatibilidade da chave de criptografia." },
    ],
  },
  "2.1.0-rc.10": {
    version: "2.1.0-rc.10",
    title: "Configuração central protegida e instalação mais confiável",
    items: [
      { title: "Configurações somente para administradores", description: "Todos podem consultar o estado das integrações; apenas administradores podem alterar credenciais, fluxos e parâmetros do sistema." },
      { title: "Compatibilidade com credenciais legadas", description: "Na recuperação confirmada, configurações antigas que ainda possam ser lidas na instalação de origem podem ser migradas para a chave compartilhada." },
      { title: "Diagnóstico de versão", description: "O diagnóstico do Desktop exibe a versão instalada corretamente." },
      { title: "Publicação sem certificado obrigatório", description: "A assinatura do instalador é opcional. Sem ela, o Windows pode exibir um aviso do SmartScreen ao instalar." },
    ],
  },
  "2.1.0-rc.9": {
    version: "2.1.0-rc.9",
    title: "Operação mais confiável, notificações e experiência renovada",
    items: [
      { title: "Dashboard executivo", description: "Cards, gráficos, filtros e indicadores foram padronizados; as séries temporais usam linhas retas e as regras de leitura operacional foram revisadas." },
      { title: "Pendências por analista", description: "Filtros e indicadores foram alinhados à finalidade da tela, com correções para evitar tarefas concluídas como pendências e melhorar a leitura da dívida operacional." },
      { title: "Alertas no Teams", description: "Novos fluxos podem avisar sobre tickets Novos encaminhados ao Suporte e Tasks Azure abertas pelo N3 ou retornadas a Registro, com controle individual nas configurações." },
      { title: "Notificações no Desktop", description: "Avisos podem aparecer com som quando o aplicativo está minimizado; eles desaparecem após alguns segundos e permanecem no sino para leitura posterior." },
      { title: "Acompanhamento de Tasks", description: "O painel lateral prioriza a última alteração registrada e organiza as ações rápidas em uma área mais compacta." },
      { title: "Calendário com previsão", description: "A cidade de previsão fica associada ao usuário, com localização brasileira mais precisa e informações meteorológicas resumidas nos dias disponíveis." },
      { title: "Navegação e identidade visual", description: "Ícones, cards, sidebar e gráficos receberam ajustes de consistência, responsividade e apresentação nos temas claro e escuro." },
      { title: "Atualização e recuperação", description: "A inicialização do Desktop cria estruturas compatíveis do banco local, preservando configurações e notificações após a atualização." },
      { title: "Sincronizações mais seguras", description: "Importações completas e históricas não são tratadas como eventos novos para alertas, evitando notificações antigas em massa no Teams." },
    ],
  },
  "2.1.0-rc.8": {
    version: "2.1.0-rc.8",
    title: "Detalhamento operacional e acompanhamento Azure",
    items: [
      { title: "Central da Coordenação", description: "Tickets, vínculos de Tasks, Work Items e Serviços abrem listas de registros operacionais consultados no backend." },
      { title: "Detalhes por período", description: "Os detalhamentos acompanham o período selecionado e aplicam limites para preservar o desempenho das consultas." },
      { title: "Acompanhamento Azure", description: "MVP para seguir Work Items por usuário e receber notificações de alterações sincronizadas na carteira SIMER." },
      { title: "Investigação de SLA", description: "Visão contextual para entender os componentes dos indicadores e apoiar a análise operacional." },
      { title: "Auditoria e experiência", description: "Polimento de filtros, indicadores, tabelas e painéis laterais para facilitar a investigação dos registros." },
    ],
  },
  "2.1.0-rc.7": {
    version: "2.1.0-rc.7",
    title: "Inteligência operacional e estabilidade Web/Desktop",
    items: [
      { title: "Visão de clientes", description: "Indicadores e tendências mensais com coortes alinhadas aos relatórios operacionais." },
      { title: "Encerramentos da carteira", description: "Auditoria de pedidos de baixa e conclusão por cliente SIMER, equipe e evidências com exportação." },
      { title: "Chat e notificações", description: "Reconexão mais resiliente e avisos uniformes, com histórico no sino." },
      { title: "Desktop e integrações", description: "Recuperação controlada do backend local e disponibilidade do PostgreSQL independente de chave de integração incompatível." },
      { title: "Configurações e relatórios", description: "Diagnósticos avançados organizados e legibilidade das Tasks de Correções no modo claro." },
    ],
  },
  "2.1.0-rc.6": {
    version: "2.1.0-rc.6",
    title: "Recuperação protegida das credenciais no Desktop",
    items: [
      { title: "Recuperação administrativa", description: "Validar uma chave original de integração sem regravar os registros criptografados do banco." },
      { title: "Proteção Windows", description: "Chave validada armazenada pelo safeStorage do Electron após confirmação local e reinicialização controlada." },
      { title: "Diagnóstico de incompatibilidade", description: "Configurações identifica quando a instalação Desktop não consegue ler as credenciais existentes." },
      { title: "Migração preservada", description: "Nenhuma migração dos registros do PostgreSQL é executada automaticamente; a migração definitiva permanece separada." },
    ],
  },
  "2.1.0-rc.5": {
    version: "2.1.0-rc.5",
    title: "Diagnóstico de credenciais e notificações sem duplicidade",
    items: [
      { title: "Diagnosticar credenciais", description: "Botão autenticado em Configurações para verificar a leitura segura das integrações, sem copiar tokens." },
      { title: "Chave da instalação", description: "Diagnóstico somente leitura distingue credenciais legíveis, incompatíveis e indisponibilidade sem expor segredos." },
      { title: "Notificações Windows", description: "Alertas nativos restritos ao aplicativo Desktop para evitar duplicidade com o navegador." },
      { title: "Homologação Desktop e Web", description: "Verificação preparada para comparar os ambientes, sem regravar ou substituir credenciais existentes." },
    ],
  },
  "2.1.0-rc.4": {
    version: "2.1.0-rc.4",
    title: "Estabilidade do Desktop, Chat e Docker Web",
    items: [
      { title: "Docker e PostgreSQL", description: "Prisma Client gerado para Debian/OpenSSL 3, corrigindo a inicialização do backend na imagem Docker." },
      { title: "Chat e presença online", description: "Correção da chamada de advisory lock PostgreSQL que provocava erros ao atualizar presença." },
      { title: "Diagnóstico das integrações", description: "Falhas de leitura de credenciais são tratadas separadamente da disponibilidade do banco e não aparecem como configuração ausente." },
      { title: "Configurações protegidas", description: "Leitura atômica dos segredos armazenados, com mensagens de diagnóstico sem exposição de senhas ou tokens." },
    ],
  },
  "2.1.0-rc.3": {
    version: "2.1.0-rc.3",
    title: "Confiabilidade dos dados, colaboração e implantação simplificada",
    items: [
      { title: "Dados confiáveis da operação", description: "Revisão do escopo SIMER em Movidesk e Azure, filtros e detalhamentos consistentes para evitar registros externos na carteira." },
      { title: "Histórico mensal mais preciso", description: "Relatório de Correções consolida movimentos e backlog com evidências históricas Azure e sinaliza quando uma leitura ainda é parcial." },
      { title: "Sincronização resiliente", description: "Reconciliação incremental Movidesk, retomada de metadados, tratamento de falhas de autenticação Azure e diagnósticos de cobertura." },
      { title: "Dashboard atualizado", description: "Novo botão Atualizar dados, com indicador de carregamento e horário da última leitura do Hub, sem confundir consulta local com sincronização remota." },
      { title: "Colegas online", description: "O sino de notificações avisa quando outro usuário entra online, sem alertas repetidos de heartbeat; clique para abrir o Chat." },
      { title: "Chat e notificações", description: "Melhorias de estabilidade, leitura de notificações e consistência entre atualizações." },
      { title: "Visual e navegação", description: "Cards, filtros e áreas operacionais revisados para notebooks e temas claro e escuro." },
      { title: "Docker para banco externo", description: "Compose dedicado e validação de configuração antecipada facilitam a instalação com PostgreSQL gerenciado pela infraestrutura." },
    ],
  },
  "2.1.0-rc.2": {
    version: "2.1.0-rc.2",
    title: "Operação personalizada, performance e inteligência por analista",
    items: [
      { title: "Minha carteira ao entrar", description: "Tickets e Analistas reconhecem o usuário autenticado e iniciam no recorte correspondente, mantendo liberdade para limpar ou trocar o filtro." },
      { title: "Analistas mais acionável", description: "Leitura rápida, equilíbrio de carteira e tendência contra o período anterior ajudam a identificar carga, críticos, parados e evolução operacional." },
      { title: "Inteligência de recorrência", description: "Problemas Conhecidos, Pontos de Atenção e Dashboard passam a destacar recorrências, tendências, anomalias e correlação com Azure para acelerar a identificação de padrões." },
      { title: "DNA Técnico e investigação", description: "A Central de Investigação e Problemas Conhecidos conectam serviço, cliente, causa, versão, evidências e histórico técnico para orientar o diagnóstico." },
      { title: "Chat com deep-link", description: "Atendimentos e Tasks compartilhados no Chat passam a abrir diretamente no registro correspondente, reduzindo passos entre colaboração e atuação." },
      { title: "Minha Operação ampliada", description: "O Kanban recebe maior área útil para visualizar mais tickets e Tasks com menos rolagem interna." },
      { title: "Experiência visual revisada", description: "Dashboard, Atenção, Investigação, Versões, Azure, Tickets, Coordenação, Performance, Qualidade, Clientes e Analistas recebem proporções e responsividade refinadas." },
      { title: "Navegação mais rápida", description: "Rotas frequentes são pré-carregadas progressivamente, o conteúdo é preservado durante atualizações e a primeira carga usa feedback visual em vez de tela branca." },
      { title: "Atualização visível", description: "Quando uma versão Desktop estiver disponível, um aviso no topo permite iniciar o download e instalar assim que estiver pronta." },
      { title: "Desktop mais enxuto", description: "O empacotamento exclui artefatos de desenvolvimento desnecessários do runtime para reduzir trabalho do instalador e da atualização." },
    ],
  },
  "2.1.0": {
    version: "2.1.0",
    title: "Inteligência operacional, recorrência e investigação assistida",
    items: [
      { title: "Central de Inteligência", description: "Novo cockpit reúne volume, cobertura Azure, qualidade de classificação, anomalias e clusters recorrentes em uma leitura acionável." },
      { title: "Motor de recorrência", description: "Serviço dedicado correlaciona serviço, cliente e versão para destacar padrões repetidos sem substituir a análise técnica do analista." },
      { title: "Detecção de anomalias", description: "A demanda por serviço é comparada com uma janela anterior equivalente para destacar aumentos relevantes e abrir a investigação contextual." },
      { title: "Investigação conectada", description: "Sinais, serviços e clusters levam diretamente à Central de Investigação, aproveitando tickets, Azure, versões, regras e evidências já disponíveis." },
      { title: "Qualidade acionável", description: "Cobertura de vínculo Azure, classificação e versão passam a compor o cockpit e direcionam o usuário para higienização quando necessário." },
      { title: "Experiência visual 2.1", description: "Cards compactos, radar de sinais, gráficos responsivos, hierarquia visual refinada e superfícies consistentes em light e dark mode." },
      { title: "Busca global ampliada", description: "A Central de Inteligência passa a ser localizada pela pesquisa global por inteligência, recorrência, anomalias, clusters e DNA técnico." },
      { title: "DNA Técnico explicável", description: "A operação ganha assinatura por serviços, clientes e versões, índice de recorrência e qualidade das evidências com drill-down para investigação." },
      { title: "Timeline Ticket → Azure → versão", description: "A investigação organiza eventos persistidos do Movidesk e Azure em ordem cronológica, incluindo criação, ativação, movimentação, conclusão e versão quando disponível." },
      { title: "Problemas Conhecidos assistidos", description: "Recorrências dos últimos 180 dias geram candidatos para revisão, sem publicação automática e com rastreabilidade dos casos que originaram o sinal." },
      { title: "SLA × OLA 2.0", description: "Suporte, Fábrica e SLA total recebem cockpit explicável, alertas de risco em aberto, composição por P1–P4, analista, cliente e tendência mensal." },
      { title: "Observabilidade das fontes", description: "A Central diferencia sinais operacionais de falhas de dados exibindo estado, última sincronização, volume e erros de Movidesk, Azure, catálogo de serviços e CSAT." },
    ],
  },
  "1.0.0-rc.20": {
    version: "1.0.0-rc.20",
    title: "Polimento final, Dashboard consistente e escopo SIMER",
    items: [
      { title: "Dashboard de classificação corrigido", description: "Causas de Problema e Motivos de Dúvida passam a ser calculados no backend pelo período selecionado, com drill-down usando exatamente a mesma população do indicador." },
      { title: "Dimensões Movidesk separadas", description: "Áreas de negócio deixam de reutilizar Serviço como fallback, eliminando rankings duplicados e preservando o significado de cada dimensão." },
      { title: "Squad SIMER consistente", description: "Filtros e análises de responsáveis nas telas revisadas ficam restritos aos analistas oficiais do Suporte SIMER, evitando contaminação por Produto e outras squads." },
      { title: "Produtividade por apontamentos", description: "Horas registradas utilizam os apontamentos estruturados do Movidesk e o mesmo quadro operacional aplicado aos demais indicadores." },
      { title: "Sincronização auditável", description: "Cobertura, enriquecimento, causas e motivos permanecem centralizados em Dados e Sincronizações, com processamento incremental e diagnóstico de pendências." },
      { title: "Serviços SIMER ampliado", description: "A análise recebe Este mês, Mês passado, janelas de até 24 meses e período personalizado, além de corrigir o cruzamento Categoria × Serviço." },
      { title: "Desempenho operacional", description: "A tela passa a destacar Abertos, Fechados, Pendentes, Efetividade e TMR junto aos indicadores de SLA, OLA e CSAT já existentes." },
      { title: "Estrutura do Mapa SIMER", description: "A Árvore do Sistema passa a usar os mapas técnicos .mm como fallback quando o catálogo funcional Bizagi ainda não estiver disponível." },
      { title: "Entrega Web segura", description: "Atualização Web mantém imagem versionada, migration antes da troca da aplicação e validação automática de readiness." },
    ],
  },
  "1.0.0-rc.19": {
    version: "1.0.0-rc.19",
    title: "Coordenação, Movidesk auditável e operação Web",
    items: [
      { title: "SLA × OLA revisado", description: "A Central da Coordenação passa a separar tempo de Suporte, Desenvolvimento e SLA total, com leitura por prioridade, riscos em aberto e tratamento de linhas temporais inválidas." },
      { title: "Categoria, Causa e Motivo", description: "O Dashboard diferencia Categoria do atendimento, Causa exclusiva de Problema e Motivo exclusivo de Dúvida, sempre respeitando o período global selecionado." },
      { title: "Diagnóstico de classificação", description: "Dados e Sincronizações passa a medir cobertura de causas e motivos e identificar campos Movidesk candidatos nos tickets ainda não classificados." },
      { title: "Movidesk enriquecido", description: "Ações, apontamentos, históricos de responsável e status passam a ser persistidos de forma estruturada para produtividade, capacidade e investigação." },
      { title: "Produtividade estruturada", description: "Análises de produtividade e capacidade deixam de depender da leitura de payload bruto quando existem apontamentos estruturados do Movidesk." },
      { title: "Release Web rastreável", description: "A versão Web recebe fluxo operacional de atualização por imagem versionada, migrations antes da aplicação e validação de readiness após a troca." },
    ],
  },
  "1.0.0-rc.17": {
    version: "1.0.0-rc.17",
    title: "Identidade do produto e entrega Web para infraestrutura",
    items: [
      { title: "Autoria do TechLead Hub", description: "A aplicação passa a exibir de forma permanente a identificação Criado por Tayson na interface e nas informações do sistema." },
      { title: "Imagem Web versionada", description: "A publicação gera uma imagem Docker imutável da RC.17 para implantação controlada pelo time de infraestrutura e BDs." },
      { title: "Implantação rastreável", description: "A versão Web mantém health checks, migrations controladas e documentação operacional, permitindo implantação e rollback por versão." },
      { title: "Experiência Web multiaba", description: "A navegação Web mantém a abertura das rotinas em novas abas para preservar o contexto de trabalho durante análises simultâneas." },
    ],
  },
  "1.0.0-rc.16": {
    version: "1.0.0-rc.16",
    title: "Web Production Readiness e experiência multiaba",
    items: [
      { title: "Implantação Web via Docker", description: "Stack oficial com aplicação, PostgreSQL persistente, migrations controladas, health checks e runbook de implantação para infraestrutura." },
      { title: "Prontidão e diagnóstico", description: "Liveness e readiness separados, diagnóstico ampliado e feedback global de indisponibilidade e reconexão." },
      { title: "Navegação multiaba", description: "Na versão Web, as rotinas da navegação principal podem ser abertas em novas abas, preservando o contexto de trabalho do analista." },
      { title: "Segurança de autenticação", description: "O fluxo de login reduz diferenças temporais na validação de credenciais e mantém mensagens de autenticação uniformes." },
      { title: "Erros de API padronizados", description: "Mensagens de erro do frontend passam a utilizar tratamento compartilhado para respostas mais consistentes." },
      { title: "SLA × OLA preparado para PSG", description: "Indicadores ainda sem fonte completa deixam de apresentar métricas parciais e sinalizam explicitamente a dependência da integração PSG." },
      { title: "Autoria", description: "O sistema passa a identificar Tayson como criador do TechLead Hub." },
    ],
  },
  "1.0.0-rc.15": {
    version: "1.0.0-rc.15",
    title: "Cockpit de Liderança e inteligência operacional",
    items: [
      { title: "Central de Liderança modernizada", description: "A visão executiva recebe cards padronizados, interativos e navegáveis, com acabamento visual mais moderno e consistente com o restante do TechLead Hub." },
      { title: "Cockpit operacional", description: "Nova área consolida entradas, resoluções, reaberturas, backlog, aging e balanço de fluxo para leitura gerencial da operação." },
      { title: "SLA de solução e primeira resposta", description: "Indicadores do Movidesk passam a ser apresentados em visualizações modernas, com percentuais, distribuição e recorte por analista." },
      { title: "Resolução por analista", description: "Nova análise compara resoluções, reaberturas e ocorrências fora do SLA por responsável, sem depender dos painéis externos do Movidesk." },
      { title: "Categorias, clientes e solicitantes", description: "Distribuições operacionais mostram concentração por categoria, cliente e contato no mesmo período e filtros da Central." },
      { title: "Aging e antecipação de risco", description: "O backlog é segmentado por idade, destacando atendimentos com mais de 15 dias e permitindo abrir diretamente as evidências." },
      { title: "Indicadores acionáveis", description: "Cards de backlog, SLA, bloqueios, reaberturas e aging abrem os atendimentos relacionados para investigação, reduzindo a distância entre indicador e ação." },
      { title: "Inteligência além do Movidesk", description: "Taxa de reabertura, resolução no primeiro contato e balanço entre entradas e resoluções complementam os relatórios tradicionais com sinais de saúde operacional." },
      { title: "Cockpit como visão inicial", description: "A Central passa a abrir diretamente nos indicadores operacionais, priorizando leitura executiva e investigação antes das análises especializadas." },
      { title: "Exportação das evidências", description: "Listagens abertas a partir dos indicadores da liderança podem ser exportadas para Excel para conciliação, acompanhamento e comparação com o Movidesk." },
      { title: "Relatórios interativos", description: "Séries, categorias e segmentos dos gráficos podem ser marcados ou desmarcados; o relatório recalcula e reorganiza automaticamente a visualização mantendo pelo menos uma dimensão ativa." },
    ],
  },
  "1.0.0-rc.14": {
    version: "1.0.0-rc.14",
    title: "Mapa SIMER, experiência unificada e Desktop mais leve",
    items: [
      { title: "Mapa e Fluxo SIMER", description: "Nova experiência integrada para navegar pela árvore do sistema, regras Bizagi, mapas técnicos, rotinas relacionadas e investigação contextual." },
      { title: "Design System unificado", description: "Cards, cabeçalhos, botões, chips, abas, tabelas e superfícies passam a compartilhar o mesmo padrão visual moderno em toda a aplicação." },
      { title: "Interface mais fluida", description: "Efeitos gráficos globais mais pesados foram removidos e o carregamento do frontend foi dividido em pacotes menores para reduzir trabalho desnecessário na abertura e navegação." },
      { title: "Instalação e atualização otimizadas", description: "O runtime Desktop é higienizado antes do empacotamento, removendo dependências de desenvolvimento, caches e resíduos que não precisam acompanhar o instalador." },
      { title: "Builds mais confiáveis", description: "Backend e Desktop passam a limpar saídas antigas antes da compilação, evitando arquivos obsoletos entre versões." },
      { title: "Novidades após atualizar", description: "Ao abrir uma nova versão pela primeira vez, o TechLead Hub apresenta as principais mudanças e permite seguir para a aplicação ou consultar todos os detalhes." },
    ],
  },
  "1.0.0-rc.8": {
    version: "1.0.0-rc.8",
    title: "Colaboração operacional e menções",
    items: [
      { title: "Canais com participantes", description: "O chat permite selecionar usuários ativos e aprovados ao criar um canal da equipe." },
      { title: "Menções integradas", description: "Mensagens com @usuario geram notificações navegáveis para o canal relacionado." },
      { title: "Não lidas precisas", description: "Cada canal passa a exibir a quantidade real de mensagens ainda não visualizadas pelo usuário." },
      { title: "Segurança preservada", description: "Menções respeitam os membros do canal e continuam protegidas contra envio de credenciais." },
    ],
  },
  "1.0.0-rc.7": {
    version: "1.0.0-rc.7",
    title: "Colaboração, coordenação e proteção de dados",
    items: [
      { title: "Chat interno seguro", description: "Canais da equipe com controle de membros, histórico auditável e bloqueio de padrões de credenciais." },
      { title: "Central de Coordenação", description: "Backlog, criticidade, vencimentos, bloqueios e carga combinada de tickets e Work Items por analista." },
      { title: "Microsoft 365", description: "Leitura delegada de Planner, calendário Outlook e equipes do Teams sobre a conexão corporativa existente." },
      { title: "Proteção contra vazamento", description: "Cabeçalhos defensivos, respostas sem cache, token por sessão do navegador e verificação de segredos no CI." },
      { title: "Documentação completa", description: "Requisitos, arquitetura, banco, API, segurança, integrações e runbook de operação e publicação." },
    ],
  },
  "1.0.0-rc.6": {
    version: "1.0.0-rc.6",
    title: "Sincronizações auditáveis, desempenho e dados enriquecidos",
    items: [
      {
        title: "Central de Sincronizações",
        description:
          "Movidesk, importações e Azure DevOps passam a compartilhar histórico, ações manuais, situação, duração e resultados em uma única visão.",
      },
      {
        title: "Importação validada",
        description:
          "Arquivos Excel e JSON são inspecionados antes da confirmação, com quantidade de registros, formato e aviso de arquivo já processado.",
      },
      {
        title: "Auditoria e ocorrências",
        description:
          "As importações registram o responsável, a assinatura do arquivo e as ocorrências, que podem ser baixadas em CSV pelo resultado ou histórico.",
      },
      {
        title: "Movidesk enriquecido",
        description:
          "Linha do tempo, reaberturas, resolução no primeiro contato, satisfação e payload completo apoiam análises operacionais e executivas.",
      },
      {
        title: "Pendências e desempenho",
        description:
          "Consultas compartilhadas, índices em memória, cache curto e carregamento sob demanda reduzem o tempo das telas e restauram Pendências com a base completa.",
      },
      {
        title: "Carregamento por tela",
        description:
          "As páginas são carregadas sob demanda, reduzindo o pacote inicial e acelerando a abertura do aplicativo Web e Desktop.",
      },
    ],
  },
  "1.0.0-rc.5": {
    version: "1.0.0-rc.5",
    title: "Consolidação executiva e operacional",
    items: [
      {
        title: "Gestão integrada",
        description:
          "Consolidação das melhorias executivas, operacionais, de relatórios, notificações, usuários e experiência das telas principais.",
      },
    ],
  },
  "1.0.0-rc.4": {
    version: "1.0.0-rc.4",
    title: "Saúde do cliente e higienização operacional",
    items: [
      {
        title: "Histórico e Saúde do Cliente",
        description:
          "O relatório executivo passa a considerar até dez anos de histórico e reúne atendimentos, SLA, categorias, analistas, desenvolvimento e versões para visitas e reuniões.",
      },
      {
        title: "Higienização de atendimentos",
        description:
          "A Qualidade dos Dados identifica tickets ainda abertos quando a Correção, Evolução ou APOIO relacionado já foi concluído com versão ou cancelado.",
      },
      {
        title: "Navegação para ação",
        description:
          "Os registros de higienização exibem Ticket, Task, situação e versão, com acesso direto aos detalhes do atendimento.",
      },
      {
        title: "Atualizador corrigido",
        description:
          "Versões anteriores deixam de ser apresentadas como novas quando o aplicativo instalado já está em uma versão superior.",
      },
    ],
  },
  "1.0.0-rc.3": {
    version: "1.0.0-rc.3",
    title: "Desktop resiliente e atualização corrigida",
    items: [
      {
        title: "Inicialização do Desktop",
        description:
          "O aplicativo volta a iniciar com o backend local empacotado enquanto o servidor Web central ainda não estiver configurado.",
      },
      {
        title: "Servidor Web opcional",
        description:
          "A conexão com https://techlead-hub.aliare.co somente é ativada quando TECHLEAD_HUB_SERVER_URL for definida na implantação.",
      },
      {
        title: "Atualizações Beta e RC",
        description:
          "O canal Beta aceita novas versões de pré-lançamento, impede downgrade e consulta os artefatos publicados em techlead-hub-releases.",
      },
      {
        title: "Publicação mais segura",
        description:
          "O workflow publica apenas o instalador, o blockmap e o manifesto do canal, sem enviar arquivos internos do electron-builder.",
      },
      {
        title: "Minha Operação",
        description:
          "Kanban compacto em uma única linha, cartões mais legíveis, status na listagem e abertura dos atendimentos com os mesmos detalhes da tela de Tickets.",
      },
      {
        title: "Versão Web",
        description:
          "A imagem Docker continua sendo gerada junto com a versão Desktop, pronta para implantação e validação pela infraestrutura.",
      },
    ],
  },
    "1.0.0-rc.1": {
    version: "1.0.0-rc.1",
    title: "TechLead Hub Web e operação centralizada",
    items: [
      {
        title: "Versão Web",
        description:
          "O TechLead Hub agora pode ser disponibilizado via Docker e acessado pelo navegador em um endereço centralizado.",
      },
      {
        title: "Desktop conectado à Web",
        description:
          "A versão Desktop 1.x passa a utilizar o mesmo servidor, banco de dados e configurações da aplicação Web.",
      },
      {
        title: "Configuração administrativa central",
        description:
          "Azure DevOps, Wiki, Microsoft 365, SharePoint e BPMN são configurados uma única vez pelo administrador e compartilhados com todos os usuários.",
      },
      {
        title: "Segurança das integrações",
        description:
          "As configurações sensíveis são criptografadas no PostgreSQL e não são incluídas na imagem Docker.",
      },
      {
        title: "Implantação e monitoramento",
        description:
          "Nova imagem Docker com health checks, documentação de implantação, atualização e rollback.",
      },
      {
        title: "Publicação coordenada",
        description:
          "O processo de release passa a gerar versões correspondentes da aplicação Web e do instalador Desktop.",
      },
    ],
  },
  "0.2.0-beta.4": {
    version: "0.2.0-beta.4",
    title: "Inteligência operacional e conhecimento integrado",
    items: [
      {
        title: "Base de Conhecimento",
        description:
          "Pesquisa integrada à Wiki do Azure DevOps, com resultados contextualizados, links diretos e preparação para integração com SharePoint e fluxos BPMN.",
      },
      {
        title: "Versões e entregas relacionadas",
        description:
          "A pesquisa por assunto agora relaciona versões recentes, correções e evoluções, permitindo consultar detalhes e abrir a entrega diretamente no Azure DevOps.",
      },
      {
        title: "Análise executiva de clientes",
        description:
          "Tela de clientes aprimorada com indicadores, categorias, insights, filtros, visão de Backoffice e apresentação em tela cheia.",
      },
      {
        title: "Relatórios gerenciais",
        description:
          "Novos filtros específicos por relatório, incluindo cliente, analista, período, SLA, categoria, status e demais dimensões operacionais.",
      },
      {
        title: "Operação e SLA",
        description:
          "Indicadores de prazo unificados, melhorias no Kanban da Minha Operação e movimentação operacional local dos atendimentos.",
      },
      {
        title: "Experiência padronizada",
        description:
          "Telas, cartões, títulos, painéis laterais, cabeçalho, pesquisa global, calendário e sidebar revisados seguindo o padrão visual do Dashboard.",
      },
      {
        title: "Integrações Microsoft",
        description:
          "Configuração administrativa preparada para Tenant ID e Client ID, permitindo ativar futuramente SharePoint e fontes Microsoft 365.",
      },
      {
        title: "Segurança e estabilidade",
        description:
          "Correções preventivas, atualização de dependências, validações de dados e melhorias no processo automatizado de publicação.",
      },
    ],
  },

  "0.2.0-beta.3": {
    version: "0.2.0-beta.3",
    items: [
      {
        title: "Configuração integrada",
        description:
          "A primeira instalação permite informar a conexão PostgreSQL diretamente no aplicativo, sem exigir um arquivo .env.",
      },
      {
        title: "Importação opcional do .env",
        description:
          "O provisionamento por arquivo continua disponível e importa banco e Azure DevOps para o armazenamento seguro do Windows.",
      },
      {
        title: "Azure DevOps protegido",
        description:
          "Organização, projeto, Wiki e PAT são armazenados de forma criptografada e repassados somente ao backend local.",
      },
      {
        title: "Inicialização resiliente",
        description:
          "A ausência de configuração do Azure não impede mais o TechLead Hub de iniciar.",
      },
    ],
  },

  "0.1.4-beta.1": {
    version: "0.1.4-beta.1",
    items: [
      {
        title: "Banco de dados compartilhado",
        description:
          "O TechLead Hub passa a utilizar a base PostgreSQL compartilhada, permitindo que usuários autorizados trabalhem sobre o mesmo conjunto de dados.",
      },
      {
        title: "Cadastro e aprovação de usuários",
        description:
          "Novo fluxo de criação de conta com aprovação administrativa, ativação, desativação e controle de acesso.",
      },
      {
        title: "Segurança reforçada",
        description:
          "APIs operacionais protegidas por autenticação e validação de sessão, usuário ativo e aprovação administrativa.",
      },
      {
        title: "Configuração segura do desktop",
        description:
          "Credenciais locais de conexão passam a ser armazenadas de forma criptografada pelo Windows no aplicativo desktop.",
      },
      {
        title: "Importação e snapshots",
        description:
          "Aprimoramentos na importação do Movidesk e uso do último snapshot válido para manter os indicadores consistentes.",
      },
      {
        title: "SLA e indicadores",
        description:
          "Indicadores oficiais do Movidesk e regras centralizadas de prazo passam a compor a análise histórica e operacional.",
      },
      {
        title: "Atualizações do aplicativo",
        description:
          "Fluxo de verificação, download e instalação de versões Beta pelo próprio TechLead Hub.",
      },
      {
        title: "Prontidão do backend",
        description:
          "Nova validação de disponibilidade do backend e da conexão com o banco antes da abertura da aplicação.",
      },
    ],
  },

  "0.1.3-beta.1": {
    version: "0.1.3-beta.1",
    items: [
      {
        title: "Atualização automática",
        description:
          "Estrutura de atualização Beta via GitHub Releases integrada ao aplicativo desktop.",
      },
      {
        title: "Sobre e Atualizações",
        description:
          "Tela dedicada para consultar a versão instalada e gerenciar atualizações.",
      },
    ],
  },

  "0.1.2-beta.1": {
    version: "0.1.2-beta.1",
    items: [
      {
        title: "Prazos oficiais do Movidesk",
        description:
          "Primeira resposta e solução passam a priorizar os vencimentos oficiais importados do Movidesk.",
      },
      {
        title: "Tickets em pausa",
        description:
          'Casos com "Vencimento em = Em pausa" deixam de gerar alertas incorretos de prazo vencido.',
      },
      {
        title: "Importação aprimorada",
        description:
          "Reconhecimento de Serviço (2º Nível), Vencimento em, Tempo de vida (Horas úteis), Versão Entregue Task e Número Task.",
      },
      {
        title: "Indicadores de desempenho",
        description:
          "Ajustes nos indicadores históricos de primeira resposta, resolução e desempenho por analista.",
      },
      {
        title: "Motor central de prazo",
        description:
          "Performance, Tickets e Pontos de Atenção passam a consumir a mesma regra centralizada.",
      },
      {
        title: "Sobre e Atualizações",
        description:
          "Nova experiência para consultar versão, verificar, baixar e instalar atualizações.",
      },
    ],
  },
};

export function getReleaseNote(
  version: string | null | undefined,
): ReleaseNote | null {
  if (!version) return null;

  return releaseNotes[version] ?? null;
}
