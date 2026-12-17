# Estado em 04/12/2026

- Base main 53ec77d, origem ciclo-de-estudos-local, checkout em ciclo-de-estudos-privado.
- Teste local sem dependências externas de build: na raiz, execute py -m http.server 8000 --bind 127.0.0.1 e acesse http://127.0.0.1:8000/ em perfil de teste. Encerre com Ctrl+C. Este projeto não declara build, lint ou suíte automatizada.
- Chrome headless capturou a entrada em três dimensões. Nenhuma conta ou dado real foi usado. As capturas não são aprovações. A captura estreita requer confirmação com emulação de viewport antes de atribuir o recorte ao CSS.
- Próximo passo: validar cadastro/login de teste e uma sessão fictícia nos temas claro, escuro e preto. Verificar exportação/importação e navegação por teclado.
- Hospedagem e integrações externas não foram confirmadas no repositório.

## Homologação local · 05/12/2026

Conta criada pelo módulo local em perfil isolado. Tema e sessão persistiram após reload. Matéria fictícia criada pelo formulário também persistiu. Acionados seis destinos de navegação e registrados três temas. Nenhuma exceção JavaScript observada. Contadores de largura confirmam ausência de overflow horizontal global no cenário inicial testado. Fluxos de importação, recuperação, questões, sessões de estudo e dashboards densamente preenchidos ainda precisam de cobertura específica. Veja references/homologacao-local/validacao.json.

## Modernização em 07/12/2026

- Desenvolvimento na branch `codex/modernizacao-privada-segura`, com a tag local de recuperação `restauracao/privado-pre-nuvem`.
- Next.js serve a entrada e os módulos existentes. Supabase Auth protege a sessão, e PostgreSQL guarda estudos por conta, decisões administrativas e revisões.
- Os projetos Supabase privado e privado de homologação existem em São Paulo e receberam as migrações. A Vercel tem variáveis separadas e um preview privado em validação. Veja [Execução e publicação](deploy.md).
- Testes anteriores à promoção confirmaram login, acesso pendente, isolamento, TOTP, revogação em duas sessões, sincronização e migração a partir de backup legado em ambiente de teste. Consulte [Relatório](relatorio-final.md).
- O GitHub Actions também confirmou cadastro, verificação e recuperação de senha usando GoTrue e Mailpit em ambiente isolado.
- Próxima ação de produção depende de SMTP, teste de entrega e configuração do administrador do proprietário. O fluxo de recuperação operacional integral do banco também requer um ensaio em ambiente descartável.

## Homologação final

- O ensaio de CI gerou um dump PostgreSQL criptografado, validou SHA-256 e restaurou em outro banco na pilha descartável. As verificações confirmaram contas e papéis da aplicação, documentos, revisões, histórico administrativo, RLS e funções. [Execução verificada](https://github.com/emanuelalcanfor/ciclo-de-estudos-local/actions/runs/47912272264)
- O proprietário escolheu um Gmail dedicado para o piloto. As credenciais devem ser inseridas pelo titular diretamente no Supabase de homologação. Consulte [SMTP](smtp-publicacao.md).
- A auditoria de publicação registrou os avisos dos dois projetos, os grants efetivos e as fronteiras de acesso. Consulte [Auditoria](auditoria-publicacao.md).
- Continuam pendentes a entrega SMTP externa, a ativação do administrador de produção, o destino e agendamento de backups operacionais, os cenários da matriz ainda sem evidência e a autorização final de publicação.

## Homologação de 11/12/2026

- A Administração passou para uma aba do perfil, com AAL2 nas operações, pesquisa alfabética, histórico e suspensão, revogação de sessões e exclusão protegida. As duas novas migrações foram aplicadas à homologação.
- O proprietário confirmou o endereço principal. O administrador sintético foi revogado com registro na trilha e o endereço do titular tornou-se o único administrador da homologação. A definição da senha e o TOTP dependem da participação do titular.
- O Gmail dedicado entregou mensagens de confirmação e recuperação. O titular relatou ausência de código nas mensagens anteriores. Os modelos com código e link foram salvos novamente e o painel confirmou a atualização.
- O agendamento de backup para Windows passou pela simulação e pela validação de destino de conexão. A ativação depende do cofre e da estação ou runner. Consulte a [matriz](matriz-homologacao.md) para distinguir evidências e verificações pendentes.

## Correção de autenticação em homologação · 11/12/2026

- A conta principal está confirmada e aprovada. A pilha anterior dependia do cookie PKCE no mesmo endereço e navegador e encaminhava qualquer retorno inválido à confirmação de cadastro. O fluxo novo verifica o link no servidor por uma ação explícita ou aceita o código do e-mail.
- O SMTP de homologação usa Gmail na porta 587 e intervalo de 60 segundos por destinatário. O Gmail recebeu cadastro, reenvio e recuperação com link e código para dois endereços fictícios autorizados. Os ensaios contra o Supabase de homologação confirmaram ambos os modos, rejeição de código substituído e de código vencido, redefinição, rejeição de senha errada, login com a senha nova e as barreiras para contas pendentes e comuns.
- O [preview corrigido](https://ciclo-de-estudos-local-4li3ixbbk-emanuelalcanfor01-6667.vercel.app/) também enviou pela interface uma recuperação com código e link apontando para o endereço exato cadastrado no Supabase.
- A redefinição da senha da conta principal cabe ao titular. O ensaio usou apenas as duas contas fictícias. Consulte [Autenticação](autenticacao.md).

## Ativação de produção · 12/12/2026

- O SMTP de produção entregou confirmação e recuperação com link e código. A conta fictícia confirmou o cadastro, redefiniu a senha e entrou com a nova senha. O intervalo do teste não registrou erro SMTP 535.
- O titular confirmou a própria conta. O provisionamento inicial registrou a aprovação e atribuiu a única função administrativa no Supabase de produção. A migração de proteção do administrador foi aplicada a esse banco. Os testes automatizados cobriram as operações administrativas e as restrições diretas sobre a autorização e a identidade.
- A ativação do TOTP pelo titular e a validação da sessão administrativa com segundo fator estão pendentes antes da promoção definitiva na Vercel.

## Referência visual oficial · 12/12/2026

- O `estudos.html` na raiz é a referência visual aprovada para a área de estudos. O Next.js gera essa área a partir do arquivo, com adaptações para sessão, sincronização e administração. O arquivo de referência foi preservado byte por byte.
- O aviso de sincronização em telas estreitas passou a aparecer acima da navegação inferior, na mesma região dos avisos da referência. Os textos sobre conta e armazenamento na edição Next.js descrevem o e-mail confirmado e a sincronização da edição privada.
- O Chromium comparou dez telas em seis combinações de largura e tema com dados fictícios. As capturas de painel, configuração e aparência coincidiram no estado sem avisos nas três dimensões de referência. O perfil tem textos próprios da conta em nuvem. O teste de reenvio mediu a posição do aviso no celular e confirmou a ação de tentar novamente.
- A validação no preview identificou um aviso que persistia ao desfazer uma preferência antes do envio. O aviso e o rascunho são limpos quando a alteração volta ao estado já confirmado e não há envio em andamento.
- Quando há dois avisos no celular, o aviso do aplicativo fica acima do de sincronização para manter o texto e os botões dos dois acessíveis.
