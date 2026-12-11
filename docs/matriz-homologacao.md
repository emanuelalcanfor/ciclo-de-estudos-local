# Matriz de homologação

| Módulo | Evidência executada | Cobertura a completar |
| --- | --- | --- |
| Entrada e acesso | GoTrue e Mailpit em CI. Na homologação, o proprietário recebeu confirmação e recuperação pelo Gmail dedicado. O banco confirmou o endereço principal. Os modelos em português com código foram salvos após o painel confirmar o sucesso. | Conferir código no novo e-mail, redefinição e login com senha nova. Expiração e falhas no SMTP externo. |
| Painel e gráficos | Navegação e renderização em três temas. Sessão, totais e aproveitamento exercitados com dados de teste. | Conferir séries densas, mudança de período e totais em cenários extremos. |
| Ciclos e matérias | Criação, edição, exclusão e desfazer para matérias, ordem restaurada de JSON V1, persistência e disputa entre dispositivos | Reordenação e demais operações do ciclo. |
| Plano de assuntos | Criação e edição do plano com confirmação do banco | Assuntos aninhados, ordenação e exclusão com desfazer. |
| Sessões e questões | Registro de sessão, cronômetro e questões exibidas nas estatísticas da matéria | Editar e excluir sessão e validar todos os filtros. |
| Revisões e flashcards | Criação de baralho e cartão, avaliação e persistência após recarga. Revisão espaçada criada a partir de sessão e consultada no calendário. | Completar, reabrir, editar e remover todas as variantes de revisão. |
| Calendário | Criação, edição e remoção de evento com confirmação do banco | Lembretes, filtros por tipo e restauração na agenda. |
| Provas e simulados | Criação de ambos e reaparecimento na lista após recarga | Gabarito, pontuação ponderada, redação, ordenação e exclusão. |
| Configuração e aparência | Temas claro, escuro e preto, atualização de preferências, viewport móvel | Demais cores, movimento e preferências de notificações. |
| Importar, exportar e sincronizar | JSON V1, download, conflito, duas sessões, retenção e recuperação de versão no banco. Teste de contrato aceitou um corpo de 3.800.000 bytes e rejeitou um byte acima. | Validar importação completa próxima do limite e conferir o resultado em navegador do novo teste de reenvio após interrupção de rede. |
| Administração | O PostgreSQL de teste validou AAL2, proteção da conta principal, concorrência por estado, suspensão, reativação, revogação de sessões, exclusão com confirmação e TOTP recente e trilha. A conta confirmada do titular é a única administradora da homologação. | O titular ainda precisa cadastrar o TOTP. Validar em navegador a aba integrada e as paletas. Ativação de produção segue pendente. |
| Backup operacional | O ensaio anterior restaurou um dump criptografado em banco isolado. A simulação do agendamento aceitou o projeto de homologação e recusou um host divergente. | Definir o cofre, configurar retenção de 30 dias, executar um backup no destino e registrar o agendamento. |

O ensaio de restauração e a suíte de homologação não usam dados de produção. Veja [auditoria](auditoria-publicacao.md), [SMTP](smtp-publicacao.md) e [backup](backup-e-restauracao.md).
