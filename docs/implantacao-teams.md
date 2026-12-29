# Cards de tarefas nos grupos de Implantação

O Hub aceita até três vínculos independentes. Cada cliente usa **um único fluxo do Teams** para abertura e conclusão. O fluxo do Suporte continua com a configuração própria.

## Ativação

1. No Teams, crie uma cópia do fluxo que já publica os cards do Suporte para cada grupo de Implantação. Em cada cópia, confira a conexão e altere o chat de destino para o grupo correto. Cada fluxo deve ter sua própria URL HTTPS assinada. O Hub envia o objeto Adaptive Card 1.4 diretamente no corpo do POST, como no Suporte.
2. Entre no Hub com o perfil de liderança de Implantação, coordenação ou administração. Abra **Configurações → Central de Implantação → Fluxos do Teams por cliente**.
3. Para o grupo da CAMP, selecione **CAMP - PRUDENTOPOLIS-PR** e cole a URL do fluxo que publica no chat da CAMP. Confira o destino no Teams, ative o grupo e clique em **Salvar fluxos do Teams**. Repita para os outros dois clientes. Os campos podem ser preenchidos em momentos diferentes.
4. Confira a primeira abertura e a primeira conclusão com versão no histórico de execução do fluxo e no grupo. O Hub valida o formato da URL e impede o reaproveitamento do mesmo fluxo entre os três vínculos. Só o Teams mostra qual chat foi selecionado em cada fluxo.

A URL é uma credencial. Use apenas o campo protegido no Hub. O servidor precisa da mesma `SYSTEM_CONFIG_KEY` das demais integrações. Ao editar, deixe a URL em branco para conservar o endereço do mesmo cliente. Para pausar, desligue o grupo e salve. Para excluir a configuração, use **Remover vínculo** e salve. A troca de cliente exige outra URL.

## Funcionamento

- O Hub observa as tarefas de Correção Clientes, APOIO e Evolução sincronizadas do Azure. Uma instância do backend com a sincronização e a fila ativas precisa estar em execução. A Central pode ficar fechada.
- A tarefa precisa pertencer ao cliente principal do Azure e à fase de implantação. O Hub reconhece os apelidos cadastrados. Título, clientes participantes e menções de terceiros não autorizam um envio.
- Na abertura, o card mostra número, título, autor, cliente e link para a tarefa. Para Evolução, inclui o escopo da Iteration. Quando o atendimento do Movidesk já está sincronizado e pertence ao mesmo cliente, o card inclui o número e o botão para abri-lo.
- A conclusão exige uma versão entregue no Azure. Se ela chegar em uma sincronização posterior, o Hub aguarda. A versão de registro e a previsão de entrega não substituem a versão entregue.
- Uma tarefa aberta antes da ativação pode gerar o card de conclusão se for concluída depois da ativação. Cancelamentos e eventos anteriores à ativação ficam de fora. Reativar ou trocar o destino inicia uma nova janela sem reenvio do histórico.
- A fila registra uma abertura e uma conclusão por tarefa. Se a abertura estiver aguardando nova tentativa, a conclusão espera. Antes do envio, o Hub confere de novo o vínculo e a tarefa. Em falhas de rede, a fila tenta novamente até o limite de oito tentativas. O aceite HTTP pelo fluxo não confirma a publicação no chat.
