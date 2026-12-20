-- Reverte 20261220060000_folha_ia_bases_dev.sql: tira as ferramentas folha_ia_* das bases de homologação.
delete from public.ai_base_tools
 where tool_id in (select id from public.ai_tools where key like 'folha\_ia\_%' escape '\')
   and base_id in (select id from public.ai_bases
                    where base_code in ('natcorp-dev', 'incor-dev', 'leadec-dev', 'saude-dev', 'stefanini-dev',
                                        'redeflex-dev', 'c100-dev'));
