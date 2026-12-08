# Matriz de homologação

| Módulo | Evidência executada | Cobertura a completar |
| --- | --- | --- |
| Entrada e acesso | Cadastro e recuperação com GoTrue e Mailpit, e-mail não confirmado, pendência, autorização, revogação e restauração de acesso | Entrega, expiração e falhas no SMTP externo. Ativação do proprietário. |
| Painel e gráficos | Navegação e renderização em três temas. Sessão, totais e aproveitamento exercitados com dados de teste. | Conferir séries densas, mudança de período e totais em cenários extremos. |
| Ciclos e matérias | Criação, edição, exclusão e desfazer para matérias, ordem restaurada de JSON V1, persistência e disputa entre dispositivos | Reordenação e demais operações do ciclo. |
| Plano de assuntos | Criação e edição do plano com confirmação do banco | Assuntos aninhados, ordenação e exclusão com desfazer. |
| Sessões e questões | Registro de sessão, cronômetro e questões exibidas nas estatísticas da matéria | Editar e excluir sessão e validar todos os filtros. |
| Revisões e flashcards | Criação de baralho e cartão, avaliação e persistência após recarga. Revisão espaçada criada a partir de sessão e consultada no calendário. | Completar, reabrir, editar e remover todas as variantes de revisão. |
| Calendário | Criação, edição e remoção de evento com confirmação do banco | Lembretes, filtros por tipo e restauração na agenda. |
| Provas e simulados | Criação de ambos e reaparecimento na lista após recarga | Gabarito, pontuação ponderada, redação, ordenação e exclusão. |
| Configuração e aparência | Temas claro, escuro e preto, atualização de preferências, viewport móvel | Demais cores, movimento e preferências de notificações. |
| Importar, exportar e sincronizar | JSON V1, download, conflito, duas sessões, retenção e recuperação de versão no banco | Arquivos grandes próximos do limite e recuperação com interrupção de rede. |
| Administração | AAL2, listagem, revogação em duas sessões, recuperação de acesso, três temas, Axe e viewport 390 px | Ativação de produção com o titular. |

O ensaio de restauração e a suíte de homologação não usam dados de produção. Veja [auditoria](auditoria-publicacao.md), [SMTP](smtp-publicacao.md) e [backup](backup-e-restauracao.md).
