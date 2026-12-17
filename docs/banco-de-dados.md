# Banco de dados

O Privado usa dois projetos Supabase em São Paulo. O projeto `ciclo-de-estudos-privado` destina-se à produção e `ciclo-de-estudos-privado-hml` à homologação. O segundo recebe somente contas e registros sintéticos. Nenhum projeto do Comercial integra esta arquitetura.

| Objeto | Papel |
| --- | --- |
| `auth.users`, `auth.sessions` e `auth.refresh_tokens` | Identidade, confirmação de e-mail e ciclo de sessão geridos pelo Supabase |
| `study_private.accounts` | Uma linha vinculada a cada conta Auth, com UUID, nome, papel, situação e data de decisão |
| `public.study_documents` | Agregado V2 da conta, preferências, revisão monotônica e identificador da última gravação |
| `study_private.document_revisions` | Cinco versões anteriores por conta, gravadas na mesma transação do documento |
| `study_private.access_history` | Ações administrativas, estados, identificadores, motivo e data |

Os dados de estudos usam o agregado porque preparações, posição no ciclo, sessões, planos, avaliações e revisões já são persistidos juntos e têm dependências internas. Preservar esse contrato permite migração incremental e restauração da mesma unidade transacional. Chaves UUID relacionam a conta, o documento e as revisões. Consultas administrativas paginam em 25 contas, e a trilha recente retorna até 20 decisões.

A leitura do documento exige RLS com sessão atual, aprovação e propriedade. Gravação e recuperação passam por funções que verificam a identidade; nenhuma operação administrativa expõe o conteúdo pessoal de estudos. O documento é limitado a 3.800.000 bytes antes da API e no banco. Foram mantidos os limites de compatibilidade do normalizador de backups.

As migrações SQL ficam em `supabase/migrations`. Aplique primeiro em um projeto vazio de homologação. Depois consulte os advisors de segurança e desempenho. Os avisos para RPCs `SECURITY DEFINER` são esperados nos pontos explícitos de autorização. Verifique grants, `search_path` fixado, checagem de sessão e a operação exata de cada função ao editar.
