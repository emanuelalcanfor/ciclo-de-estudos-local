# Auditoria de publicação do Privado

## Fronteiras e advisors

Foram consultados os advisors de produção e homologação e o catálogo PostgreSQL dos dois projetos. As seis RPCs públicas têm `SECURITY DEFINER`, `search_path` vazio, acesso `EXECUTE` para `authenticated` e ausência desse privilégio para `anon`. Toda função com privilégio elevado usa objetos qualificados.

| Aviso | Controle verificado |
| --- | --- |
| RLS sem política em `study_private.accounts` | Esquema privado sem USAGE para os papéis da API. A conta consulta apenas o próprio estado pela RPC. |
| RLS sem política em `study_private.access_history` | A gravação é interna à decisão administrativa. A leitura é paginada e exige administração AAL2. |
| RLS sem política em `study_private.document_revisions` | A retenção é feita pelo trigger. A leitura usa a identidade da sessão ativa e a aprovação. |
| `study_access_status` | Consulta apenas `auth.uid()` e vincula a consulta à sessão atual e ao e-mail confirmado. |
| `study_admin_decide` | Exige administrador aprovado com AAL2, bloqueia o alvo administrador e compara o estado esperado. Revogação e trilha compartilham transação. |
| `study_admin_list` | Exige a mesma autorização administrativa. Retorna dados da conta e decisões, com paginação e limite de pesquisa. |
| `study_previous_document` | Filtra por titular e revisão, com checagem de aprovação e sessão ativa. |
| `study_previous_revisions` | Lista somente revisões do próprio titular, com a mesma checagem. |
| `study_save` | Deriva o titular de `auth.uid()`, bloqueia concorrência pela linha da conta, compara a revisão e aplica limites de tamanho. |
| Senhas vazadas em homologação | A funcionalidade de detecção oferecida pelo Supabase exige Pro ou superior. O plano atual é Free. O piso de senha forte e MFA administrativo reduzem riscos distintos. [Política de senha](https://supabase.com/docs/guides/auth/password-security) |

`bootstrap_admin` é invoker em esquema privado. O catálogo não concedeu execução a `anon` ou `authenticated`. A função bloqueia a tabela durante a escolha, exige conta pendente e e-mail confirmado, e rejeita inicialização duplicada. Na revisão de produção, não havia administrador nem cadastro da identidade indicada. O bootstrap depende da confirmação do titular.

## HTTP, autenticação e persistência

- Cookies HTTP-only, `SameSite=Lax` e `Secure` em HTTPS. Sessão validada no Supabase e vinculada a `auth.sessions`. A aprovação e a revogação valem também para RPCs diretas.
- POST exige a origem autorizada e JSON. O corpo é lido com limite em bytes. Respostas privadas usam `no-store`, e os HTMLs legados protegidos redirecionam visitantes.
- O Auth tem limites compartilhados no provedor. Requisições mediadas pelo Next.js podem compartilhar IP de saída. Encaminhamento confiável por IP do visitante depende de configuração adicional. Avalie essa limitação com os resultados do teste externo.
- A CSP restringe scripts a nonce e bloqueia manipuladores inline. Estilos inline sustentam o layout legado. Permanecem riscos de renderização de conteúdo importado em componentes legados e de perda de rascunho quando o armazenamento da guia falha ou é encerrado.
- O agregado mantém coerência entre módulos e é regravado por revisão. O limite de 3.800.000 bytes vale para o corpo HTTP e o conteúdo JSONB medido no banco. O envelope e a serialização podem fazer a capacidade efetiva ficar abaixo do número nominal. O conflito impede sobrescrita e oferece exportação para comparação manual.
- A Vercel mostrou quatro variáveis de produção e três restritas à branch de preview. A inspeção usou nomes, tipos e destinos sem descriptografar valores.

Os avisos de RPC são aceitos pelos controles acima. O resultado de `npm audit` cobre dependências conhecidas. A revisão do banco, das fronteiras HTTP e dos fluxos hospedados foi executada separadamente.

## Operações administrativas em homologação · 11/12/2026

- A nova RPC `study_admin_account_action` exige conta aprovada, sessão ativa e AAL2. O catálogo confirmou execução para `authenticated` e bloqueio para `anon`. A função bloqueia a conta-alvo durante a operação e rejeita alvos administradores, a própria conta e decisões sobre estados desatualizados.
- A revogação de sessão elimina a sessão e o token de renovação, preserva a autorização e registra a operação. Suspensão e revogação de acesso também atualizam o estado da conta.
- A exclusão exige conta revogada, e-mail exato e verificação do autenticador nos últimos dez minutos, conferida pela declaração `amr` do JWT. A trilha guarda o UUID do alvo após a exclusão. O painel nunca consulta documentos de estudos das contas listadas.
