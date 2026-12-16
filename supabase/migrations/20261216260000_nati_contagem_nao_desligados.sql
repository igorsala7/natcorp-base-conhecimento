-- Desligados por período NÃO vão para a contagem (16/12/2026): mesmo com a regra no fim da descrição, a IA
-- usou consultar_quantidade_colaboradores duas vezes (144) para "desligados da Cyber em 2026". A regra vai
-- para o INÍCIO. Só onde a base tem consultar_sql (o executor da contagem não muda).
-- Idempotente (marcador "[desligados-inicio]"). Reversão: tirar o prefixo pelo marcador.
update public.ai_tools
set description = '[desligados-inicio] SE a ferramenta consultar_sql estiver disponível neste turno, NÃO use esta para DESLIGADOS, '
  || 'ADMITIDOS ou TRANSFERIDOS num período nem para ROTATIVIDADE: use consultar_sql com IA_PAINEL_MOVIMENTACAO / IA_PAINEL_QUADRO '
  || '(separam a transferência entre empresas). Sem consultar_sql, esta ferramenta continua valendo para tudo. ' || description
where key = 'consultar_quantidade_colaboradores' and description not like '%[desligados-inicio]%';
-- (versão anterior desta migration, aplicada às 18h40, dizia "NÃO USE" sem condição: troca pelo texto condicional)
update public.ai_tools
set description = regexp_replace(description, '^\[desligados-inicio\] NÃO USE esta ferramenta.*?por empresa, filial, cargo ou situação\. ', '[desligados-inicio] SE a ferramenta consultar_sql estiver disponível neste turno, NÃO use esta para DESLIGADOS, ADMITIDOS ou TRANSFERIDOS num período nem para ROTATIVIDADE: use consultar_sql com IA_PAINEL_MOVIMENTACAO / IA_PAINEL_QUADRO (separam a transferência entre empresas). Sem consultar_sql, esta ferramenta continua valendo para tudo. ')
where key = 'consultar_quantidade_colaboradores';
