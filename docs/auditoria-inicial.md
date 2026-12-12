# Auditoria inicial

A versão de referência é o diretório de trabalho em 06/12/2026. O primeiro commit é 95b4d3e e o ponto de partida remoto é 53ec77df86d394fc4c5fecf194b2b6774370da27. HEAD e main remoto coincidiram. Ao iniciar, estudos.html continha 126 inclusões e 31 remoções locais, além de .gitignore, AGENTS.md, docs e referências ainda sem versionamento.

## Funcionalidades

| Área | Funcionalidades observadas |
| --- | --- |
| Entrada | Cadastro, login, senha, opção de sessão persistente e vinculação voluntária da versão legada |
| Preparações | Criação, troca, edição e exclusão, com cópias de estado por preparação |
| Painel | Ciclo e posição corrente, registro e cronômetro, histórico, desfazer/refazer, meta semanal, indicadores e gráficos |
| Configuração | Matérias, ordem e duração de etapas, reinício, configurações e tema |
| Planos | Planos, assuntos, subassuntos, progresso, links e filtros |
| Questões | Registro de desempenho e estatísticas, filtros e ordenação |
| Calendários | Eventos, agenda de revisões, intervalos, conclusão/reagendamento, lembretes e log |
| Avaliações | Provas e simulados globais, metadados, distribuição, gabaritos, respostas, histórico e indicadores |
| Flashcards | Baralhos, cartões e revisão com histórico |
| Perfil | Nome, e-mail e foto recortada |
| Manutenção | Importação e exportação JSON, limite de tamanho, normalização, recuperação, cópias e exclusão confirmada |
| Aparência | Temas claro, escuro e preto, acentos, movimento, barra lateral compacta, modais e layouts responsivos |

## Persistência

- Registro local de contas e verificadores PBKDF2-SHA-256. Sessão local composta por registro, token ativo e marcador de aba para o modo sem persistência.
- Estado principal versionado V2 sob chave por conta. O próximo ciclo, preparações, revisões, metas, provas, notificações e perfil são gravados como um agregado. A V1 pode ser normalizada na leitura.
- Prefixos isolados por conta para preferências, perfil auxiliar, cópias de recuperação e data do último backup. A concessão de edição entre guias tem prazo e comparação com a última gravação.
- Cronômetro e marcador transitório de troca de tema são por aba. Não foram identificados IndexedDB, service worker ou uploads externos. Foto tem representação de dados local.
- Backup JSON valida e normaliza o agregado, pode transportar preferências e preserva compatibilidade legada. Os verificadores locais ficam fora do formato de estudos. Alterações da origem do navegador isolam o armazenamento.
- O documento de estudos tem aproximadamente 7 MB, 22 scripts e 93 blocos de estilo, com ativos embutidos e camadas sucessivas. A entrada tem aproximadamente 729 KB. O histórico não declara dependências, build ou CI na base. As referências existentes cobrem a entrada e três temas com dados fictícios.

## Riscos e escopo da mudança

O fluxo local permite proteção de conveniência no navegador. As permissões de nuvem precisam ser verificadas pelo servidor e por RLS, com revogação independente da expiração do JWT. A concorrência entre dispositivos precisa de uma revisão transacional. A distribuição da Vercel precisa de roteamento explícito para impedir acesso direto ao HTML sem autorização. A interface legada usa inserções HTML e alguns manipuladores inline, o que exige CSP compatível e verificação visual. O projeto Vercel identificado pela consulta filtrada pelo repositório oficial é ciclo-de-estudos-local.
