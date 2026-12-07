# Backup e restauração

## Dados por conta

Use a exportação JSON do aplicativo. Os backups novos podem incluir preferências. Em Perfil, Versões anteriores baixa uma das cinco revisões anteriores mantidas pelo banco. Escolha o arquivo e siga o fluxo de importação para restaurar. A revisão corrente é retida quando uma substituição é confirmada.

## Cópia operacional

Projetos sem backup automático precisam de cópia fora do Supabase. A documentação do Supabase recomenda cópia lógica para o plano gratuito. Pro, Team e Enterprise têm retenções distintas. Confira o plano antes de definir o compromisso de recuperação. [Backups do Supabase](https://supabase.com/docs/guides/platform/backups)

Proposta para a operação inicial: backup diário e antes de cada release, retenção de 30 dias em cofre com criptografia e acesso restrito, teste trimestral de restauração em projeto isolado. O proprietário responde pela guarda e pelo teste. A rotina diária externa ainda precisa ser configurada.

No Windows, em estação com Supabase CLI e Docker ou com cliente PostgreSQL compatível, siga o procedimento oficial de cópia de roles, schema e dados. Use uma conexão do projeto selecionado, configurada por meio seguro, e registre os hashes das cópias. Restaure primeiro em ambiente descartável, compare contagens e teste sessões, permissões e dados restaurados. Evite copiar dados de produção para a homologação de desenvolvimento. [Backup lógico e restauração](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
