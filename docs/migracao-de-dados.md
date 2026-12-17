# Migração e sincronização

Abra a edição local na origem em que os dados foram criados. Entre na sua antiga conta e exporte o backup JSON. Se a origem antiga já foi substituída no mesmo navegador, um checkout local em outra origem tem outro armazenamento. Planeje a exportação antes da troca. Guarde o arquivo fora do Git.

Entre na sua própria conta autorizada na edição em nuvem. Exporte primeiro os dados atuais se já houver registros. Importe o JSON e confirme a associação à conta atual e a substituição do agregado. Os backups V1 e V2 passam pelo normalizador existente. Verificadores de senha, tokens e cadastros locais ficam fora do processo. A restauração substitui o documento inteiro e preserva as versões anteriores no banco. Repetir a importação não concatena coleções nem duplica registros.

O estado abre a partir do PostgreSQL. A aplicação agrupa mudanças curtas e só confirma sincronização após resposta bem-sucedida. Cada envio inclui a revisão lida e um UUID de mutação. O servidor impede sobrescrita concorrente. Em caso de conflito, baixe o rascunho e compare com o estado atual. A mesclagem é manual. Recarregar após descartar abre a revisão confirmada.

Sem conexão, os módulos já abertos podem manter a edição em memória e tentam guardar o rascunho em armazenamento da guia vinculado ao UUID. Não há abertura offline de dados privados. Antes de fechar a guia, exporte qualquer alteração pendente. O logout normal tenta concluir o envio primeiro. Temporizadores em execução são próprios da guia.
