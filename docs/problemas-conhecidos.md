# Problemas conhecidos no Hub

## Como consultar

Use a busca do Hub (Ctrl+K) para pesquisar por assunto, rotina, versão, número do ticket ou da tarefa. A pesquisa de problemas aceita palavras em qualquer ordem e ignora acentos. Para números, o Hub mantém os atalhos de ticket e tarefa antes dos problemas relacionados. Cada resultado de problema abre seu cartão expandido em **Problemas conhecidos**.

No quadro, use **A revisar** para ver os registros gerados a partir do Azure. Confira o sintoma e os vínculos, diferencie o paliativo da solução e use **Revisar** para publicar a orientação conferida. Uma tarefa concluída pode estar sem solução documentada. O registro só deixa a fila de revisão quando a equipe publica a atualização com a orientação preenchida.

## Alimentação e proteção da base

- A inicialização do backend atualiza o esquema automaticamente e inicia a leitura do histórico já sincronizado. A tela também solicita essa carga e reconcilia vínculos atrasados do Movidesk após 30 minutos de intervalo.
- Ao concluir uma sincronização do Azure com alterações, o Hub processa as tarefas do lote. A carteira de produção SIMER e as regras de origem do suporte continuam valendo para Correção Clientes, APOIO e Evolução. A consulta exige acesso à rotina de problemas conhecidos.
- O identificador da tarefa define a origem do registro. A carga respeita publicações manuais com a mesma tarefa ou apenas o mesmo ticket. Tarefas distintas de um ticket podem gerar registros distintos.
- O texto é extraído dos campos da tarefa e do assunto de um ticket da mesma carteira e cliente. O Hub remove marcação HTML, limita o tamanho dos textos e descarta campos com indícios de credenciais. Não há geração de respostas por modelo externo.
- Enquanto aguarda revisão, o registro acompanha a tarefa. Se houver cancelamento, ele é arquivado e pode voltar com a reabertura. Após a publicação pela equipe ou o arquivamento manual, a sincronização preserva a decisão da equipe.
- As importações pendentes ficam fora dos alertas de publicação e do contador de não lidos. Uma atualização publicada segue as regras normais do Hub.
