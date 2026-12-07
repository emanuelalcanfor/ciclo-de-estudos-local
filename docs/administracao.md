# Administração

## Primeira conta

1. Em produção, o proprietário realiza o cadastro com o e-mail que definiu para administração e confirma a mensagem recebida.
2. No SQL Editor **do projeto Ciclo de Estudos Privado de produção**, o operador verifica a conta e executa, usando o e-mail definido pelo proprietário e sem gravá-lo no repositório:

   ```sql
   select study_private.bootstrap_admin('EMAIL-DA-CONTA-CONFIRMADA');
   ```

3. Entre novamente, abra Perfil e selecione Administração. Em `/admin/mfa`, cadastre o autenticador com QR ou chave, e valide um código.
4. Conserve a recuperação do autenticador em local controlado pelo administrador. Em caso de perda, a recuperação do acesso exige intervenção do proprietário do projeto no Supabase após validação da identidade.

## Gestão de acessos

Abra `/admin`. Pesquise a conta, filtre pelo estado e confira a data de confirmação. A aprovação exige e-mail confirmado. Autorize ou recuse solicitações, revogue uma conta autorizada ou restaure uma conta recusada/revogada. Confirme a ação e informe um motivo curto quando necessário. A página atualiza a lista e a trilha após o registro. A revogação exige novo login após restauração.

A trilha contém dados necessários à gestão. Evite incluir informações pessoais no campo de motivo. A revogação impede novos acessos, mas não recolhe arquivos ou informações já entregues ao titular.
