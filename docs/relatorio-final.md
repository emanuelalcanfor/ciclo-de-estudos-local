# Relatório de entrega e homologação

## Estado da modernização

A edição original persistia contas e estudos no navegador. A branch de modernização entrega Next.js, Supabase Auth e PostgreSQL sem reescrever os módulos de estudo. O esquema foi aplicado em dois projetos privados independentes na região de São Paulo. A Vercel recebeu um preview com configuração exclusiva de homologação. A produção definitiva depende das verificações abaixo.

## Implementação e decisões

- `app/`, `server/` e `client/` implementam rotas e APIs protegidas, login, aprovação, sincronização, MFA administrativo e auditoria. Os HTML originais continuam sendo as fontes visuais.
- `supabase/` contém as migrações, o esquema de autorização e as mensagens de e-mail. O agregado preserva os dados legados e evita gravar separadamente partes dependentes da mesma preparação.
- A sincronização usa revisão e mutação, com exportação após conflito e cinco revisões anteriores. Os conflitos exigem comparação manual. A edição já aberta pode manter alterações temporárias na guia, e novas operações protegidas exigem autorização no servidor.
- Os 47 ativos de marca reaproveitados reduziram o documento gerado de aproximadamente 7,0 MB para 2,5 MB. Os arquivos de imagem são servidos separadamente e podem ser reutilizados pelo navegador.

## Validação

- Cinco testes de navegador passaram contra o Supabase real de homologação. Cobriram acesso pendente, bloqueio sem confirmação, navegação de módulos, três temas, outro dispositivo, conflito de revisão, backup V1, TOTP, revogação de duas sessões e restauração.
- No GitHub Actions, os testes contra GoTrue, PostgreSQL e Mailpit confirmaram entrega local de mensagens, confirmação de cadastro, recuperação e login com a senha redefinida. O teste usa caixas sintéticas e não comprova entrega pelo SMTP externo.
- A checagem adicional no navegador confirmou criação de evento, criação e revisão de flashcard, acionamento do cronômetro e registro de sessão de 25 minutos. O preview da Vercel respondeu com o aplicativo Next.js, CSP e redirecionamento da rota legada para a entrada quando visitada sem sessão.
- A comparação Chrome antes/depois verificou seis pares com a mesma resolução e estado. O conteúdo mediu a largura do viewport nos três tamanhos verificados. Entre as capturas de painel e entrada, a proporção de pixels com diferença RGB acima do limiar variou de 0,106% a 0,656%, incluindo diferenças transitórias de notificações. As capturas sintéticas estão em `evidencias-modernizacao/` no checkout local.
- A auditoria de dependências retornou zero vulnerabilidades. A busca por padrões de chaves no diff e histórico não encontrou correspondências. O advisor de segurança informou RLS sem políticas em três tabelas privadas, cujo acesso ordinário é bloqueado, e alertou sobre seis RPCs intencionalmente acessíveis a autenticados. Elas exigem vínculo de sessão, propriedade ou MFA conforme a operação. O advisor de desempenho da homologação não reportou achados na consulta.

## Critérios em aberto

Faltam configuração do SMTP externo, confirmação e recuperação em caixas reais, inicialização e TOTP do administrador escolhido pelo proprietário e um ensaio integral de backup e restauração do banco. A validação visual cobre os estados capturados e a navegação disponível na suíte. Permanecem pendentes a matriz completa de operações dos módulos legados e a inspeção de todos os temas do painel administrativo e estados densos. A publicação fica condicionada à conclusão das verificações exigidas.

O repositório oficial permaneceu público, com `main` preservada. A branch de modernização pode ser avaliada em [GitHub](https://github.com/emanuelalcanfor/ciclo-de-estudos-local/tree/codex/modernizacao-privada-segura). Os procedimentos para o proprietário estão em [Administração](administracao.md), [Execução e publicação](deploy.md), [Backup e restauração](backup-e-restauracao.md) e [Reversão](rollback.md).
