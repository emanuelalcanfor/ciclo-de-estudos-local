# SMTP para publicação

## Escolha

Resend é a opção preferida para o volume esperado. Seu plano gratuito lista 100 mensagens por dia e a integração SMTP aceita STARTTLS na porta 587. O envio a caixas externas requer domínio verificado e uma chave de envio. [Preços](https://resend.com/pricing) · [Configuração SMTP](https://resend.com/docs/send-with-smtp)

Brevo é uma alternativa com até 300 envios diários no plano gratuito. Verifique o remetente e autentique o domínio. Endereços de provedores gratuitos podem ser reescritos pelo Brevo, o que diminui o controle sobre a identidade do remetente. [Limites](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) · [Autenticação de domínio](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication)

MailerSend também oferece relay SMTP. Antes de adotá-lo, confirme elegibilidade, limites e verificação do remetente. O limite diário do Resend já atende ao cenário previsto. [Preços do MailerSend](https://www.mailersend.com/pricing)

## Configuração

1. Use um subdomínio de envio sob controle do proprietário. Cadastre-o no Resend e aplique no DNS os registros indicados pelo provedor até que o domínio apareça como verificado.
2. Gere chaves de envio distintas. Em cada projeto Supabase privado, abra **Authentication → Emails → SMTP Settings**. Use `smtp.resend.com`, porta `587`, usuário `resend`, a chave daquele ambiente como senha e um remetente no domínio verificado. Guarde a chave diretamente no Supabase.
3. Desative rastreamento de links nas mensagens transacionais de autenticação. Confira o **Site URL** e o callback exato `/auth/callback`. Faça o primeiro piloto na homologação, com caixas sob controle do proprietário.
4. Instale os modelos versionados de confirmação e recuperação. Eles incluem link e código. Abra o link no mesmo navegador que iniciou a solicitação no aplicativo ou digite o código na tela correspondente.
5. Registre entrega, pasta de destino, renderização, retorno ao ambiente correto, uso único, expiração e resposta após falha. Teste cadastro, confirmação, recuperação e login com a senha nova. Registre somente assunto, horários, provedor e resultados. Exclua códigos e URLs completas das evidências.

## Ativação do administrador

Após validar SMTP, prepare uma janela controlada com Deployment Protection para ativar a primeira conta na infraestrutura de produção. Use uma origem exata autorizada no Auth. O proprietário cadastra a conta indicada e confirma a própria mensagem. O operador confirma no projeto de produção que a conta está verificada e executa o comando em [Administração](administracao.md). O proprietário registra o TOTP, e a validação confirma a negativa com AAL1 e as operações autorizadas com AAL2. A autorização de publicação é uma etapa posterior.

## Piloto sem domínio próprio

O proprietário configurou um Gmail dedicado no Supabase de homologação com verificação em duas etapas e senha de app. A interface de homologação mostrava a porta `465` no piloto. O titular confirmou o recebimento da primeira mensagem de cadastro, enviada com o modelo anterior. O modelo anterior não incluía código. Os modelos de confirmação e recuperação em português foram instalados na homologação e conferidos após recarregar o painel. A validação com código e a redefinição completa precisam de confirmação do titular. [Servidor SMTP do Gmail](https://support.google.com/a/answer/176600) · [Senhas de app do Google](https://support.google.com/accounts/answer/185833)
