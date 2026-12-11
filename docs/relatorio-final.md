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

## Homologação de 11/12/2026

A Administração usa a tela de perfil, a navegação e os tokens dos estudos. A interface consulta dados reais e exibe a atividade como logins nos últimos sete dias. A API e o PostgreSQL exigem AAL2 para listar contas ou aplicar ações. A exclusão também exige revogação prévia da conta, conferência do endereço e um TOTP recente. As duas novas migrações foram instaladas em homologação. A conta confirmada do proprietário tornou-se a única administradora desse ambiente.

O Gmail dedicado entregou confirmação e recuperação. O primeiro modelo usado nessas mensagens não apresentou o código. O Supabase confirmou o salvamento dos novos modelos com link e código, e uma nova confirmação foi solicitada para a caixa de teste secundária. A conclusão da recuperação na caixa principal, o código no novo e-mail e a inscrição TOTP do proprietário aguardam participação do titular.

A CI repetiu o ensaio de backup e restauração em banco isolado. Também aprovou nove cenários de navegador, incluindo o reenvio após queda de rede e a suspensão de uma conta quando há sessões abertas. O agendamento operacional passou por uma simulação no Windows. A gravação diária e a política de 30 dias dependem de um destino privado e de uma estação ou runner com acesso autorizado. A [matriz](matriz-homologacao.md) registra os casos de regressão legada ainda pendentes.

A aba integrada foi auditada com Axe em 27 combinações de tema e paleta, com dados sintéticos. As capturas de desktop e celular foram inspecionadas no Chrome. O anexo recebido continha a especificação em texto. A comparação com a imagem de proposta citada depende do envio dessa referência.

A release está em homologação privada. A promoção depende das verificações obrigatórias e da autorização expressa do proprietário. [Branch de modernização](https://github.com/emanuelalcanfor/ciclo-de-estudos-local/tree/codex/modernizacao-privada-segura) · [Publicação](deploy.md) · [Reversão](rollback.md)
