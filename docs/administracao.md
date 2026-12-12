# Administração

## Primeira conta

1. Em produção, o proprietário realiza o cadastro com o e-mail que definiu para administração e confirma a mensagem recebida.
2. No SQL Editor **do projeto Ciclo de Estudos Privado de produção**, o operador verifica a conta e executa, usando o e-mail definido pelo proprietário e sem gravá-lo no repositório:

   ```sql
   select study_private.bootstrap_admin('EMAIL-DA-CONTA-CONFIRMADA');
   ```

3. Entre novamente, abra **Perfil → Administração** e cadastre o autenticador com o QR ou a chave exibida. Valide um código para abrir o painel.
4. Conserve a recuperação do autenticador em local controlado pelo administrador. Em caso de perda, a recuperação do acesso exige intervenção do proprietário do projeto no Supabase após validação da identidade.

O provisionamento é feito uma única vez. O banco limita a função administrativa a uma conta e protege a autorização e a identidade dessa conta contra alterações que suspendam, revoguem, excluam ou removam seus privilégios. O painel também bloqueia essas operações e a revogação administrativa de sessões para a conta inicial. A saída voluntária da própria sessão continua disponível.

## Gestão de acessos

Em **Perfil → Administração**, abra **Solicitações** para revisar pendências ou **Contas** para pesquisar e filtrar todas as contas. A aprovação exige e-mail confirmado. O histórico e a segurança administrativa têm seções próprias. As rotas antigas redirecionam administradores ao perfil.

| Operação | Efeito |
| --- | --- |
| Suspender | Bloqueia o acesso, encerra as sessões e preserva os estudos. |
| Reativar | Restaura a autorização de uma conta suspensa. Exige novo login. |
| Revogar acesso | Retira a autorização e encerra as sessões. Preserva os estudos. |
| Revogar sessões | Encerra as sessões e preserva a situação da conta. |
| Excluir conta | Disponível para contas revogadas. Exige digitar o e-mail da conta e verificar um código atual do autenticador. Remove a conta e seus estudos. Preserva a trilha administrativa. |

O indicador de atividade conta contas autorizadas com login nos últimos sete dias. O número de sessões válidas reflete as sessões registradas e ainda não expiradas no banco. O painel não indica presença online.

A trilha contém dados necessários à gestão. Evite incluir informações pessoais no campo de motivo. A revogação impede novos acessos, mas não recolhe arquivos ou informações já entregues ao titular.
