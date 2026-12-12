# Backup e restauração

## Dados por conta

Use a exportação JSON do aplicativo. Os backups novos podem incluir preferências. Em Perfil, Versões anteriores baixa uma das cinco revisões anteriores mantidas pelo banco. Escolha o arquivo e siga o fluxo de importação para restaurar. A revisão corrente é retida quando uma substituição é confirmada.

## Cópia operacional

Projetos sem backup automático precisam de cópia fora do Supabase. A documentação do Supabase recomenda cópia lógica para o plano gratuito. Pro, Team e Enterprise têm retenções distintas. Confira o plano antes de definir o compromisso de recuperação. [Backups do Supabase](https://supabase.com/docs/guides/platform/backups)

Proposta para a operação inicial: backup diário e antes de cada release, retenção de 30 dias em cofre com criptografia e acesso restrito, teste trimestral de restauração em projeto isolado. O proprietário responde pela guarda e pelo teste. A rotina diária externa ainda precisa ser configurada.

## Gerar e verificar a cópia criptografada

Instale um cliente PostgreSQL compatível com a versão do servidor e o `age`. Configure um serviço libpq exclusivo para o Privado em `PGSERVICEFILE`, com TLS, e disponibilize a senha por `PGPASSFILE` com acesso restrito. Mantenha a identidade privada do `age` em cofre separado. Na estação ou runner com acesso ao banco:

```powershell
$env:PGSERVICE = 'ciclo-privado-producao'
$env:CICLO_BACKUP_DIR = 'C:\Cofre\ciclo-privado'
$env:CICLO_BACKUP_RECIPIENT = 'age1CHAVE-PUBLICA-DO-COFRE'
node scripts/backup-db.mjs
```

O script transmite a saída de `pg_dump` ao `age` e cria o arquivo criptografado e o manifesto SHA-256. Compare o hash com `Get-FileHash -Algorithm SHA256`. Use o mesmo comando antes de promover; configure execução diária em uma estação ou runner que permaneça disponível. Configure a expiração de 30 dias no cofre. O script não remove arquivos de retenção nem publica arquivos automaticamente.

## Agendamento no Windows

Guarde um JSON de configuração fora do repositório. Restrinja os arquivos libpq à conta do Windows que executa o backup. Exemplo de estrutura com valores fictícios:

```json
{
  "ambiente": "homologacao",
  "arquivoServico": "C:\\Cofre\\ciclo\\pg_service.conf",
  "arquivoSenha": "C:\\Cofre\\ciclo\\pgpass.conf",
  "destino": "C:\\Cofre\\ciclo\\homologacao",
  "destinatarioAge": "age1CHAVE-PUBLICA-DO-COFRE"
}
```

O serviço libpq deve se chamar `ciclo-privado-homologacao` ou `ciclo-privado-producao`, usar `dbname=postgres` e `sslmode=verify-full`. Configure a CA confiável em `sslrootcert`, conforme a conexão do projeto. Instale `node`, `pg_dump` e `age` no PATH da conta que executará a tarefa. Teste a execução e verifique a presença do arquivo criptografado e do manifesto no cofre antes de registrar o agendamento.

```powershell
.\scripts\backup-agendado.ps1 -Config C:\Cofre\ciclo\config.json -Registrar -WhatIf
.\scripts\backup-agendado.ps1 -Config C:\Cofre\ciclo\config.json
.\scripts\backup-agendado.ps1 -Config C:\Cofre\ciclo\config.json -Registrar -Horario 02:30
```

A tarefa usa o fuso da estação, exige uma sessão do Windows aberta e depende de conectividade. Para execução desassistida, a dependência operacional é um runner sempre disponível, com acesso restrito à conexão e ao cofre. A ativação permanece pendente até que haja destino, identidade de recuperação e estação de execução definidos.

## Escopo da restauração

O ensaio de CI restaura o dump em um banco PostgreSQL separado, dentro de uma pilha Supabase descartável que fornece os papéis gerenciados. O dump integral inclui os esquemas e dados acessíveis à conexão usada. Papéis de cluster, credenciais externas, configuração de Auth, chaves de assinatura, SMTP, DNS e configurações da Vercel exigem inventário e recuperação separados. Um restore em outro Supabase gerenciado exige o procedimento suportado pelo provedor, inclusive os esquemas reservados, e nova validação de login e MFA. Em recuperação operacional, invalide sessões restauradas e verifique a possibilidade de reinscrição TOTP. Não copie dumps reais para homologação.

No ensaio aprovado, o arquivo criptografado passou na verificação SHA-256. O restore em banco separado preservou os proprietários, recuperou contas, autorizações, documento corrente, revisão anterior, histórico de acesso e funções com RLS. O ensaio também confirmou que um estudante restaurado lê seus dados e continua impedido de abrir a lista administrativa. A rotina de produção continua dependente de uma conexão segura, estação ou runner e destino de backup sob controle do proprietário. [Execução do ensaio](https://github.com/emanuelalcanfor/ciclo-de-estudos-local/actions/runs/47912272264)

No Windows, em estação com Supabase CLI e Docker ou com cliente PostgreSQL compatível, siga o procedimento oficial de cópia de roles, schema e dados. Use uma conexão do projeto selecionado, configurada por meio seguro, e registre os hashes das cópias. Restaure primeiro em ambiente descartável, compare contagens e teste sessões, permissões e dados restaurados. Evite copiar dados de produção para a homologação de desenvolvimento. [Backup lógico e restauração](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
