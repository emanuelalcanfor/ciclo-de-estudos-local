const statusCopy = {
  pending: ['Acesso em análise', 'Seu e-mail foi confirmado. Você poderá acessar os estudos após a aprovação.'],
  rejected: ['Solicitação recusada', 'A solicitação de acesso a esta conta foi recusada.'],
  suspended: ['Acesso suspenso', 'O acesso está temporariamente suspenso. Seus registros permanecem guardados.'],
  revoked: ['Acesso revogado', 'O acesso desta conta foi revogado. Seus registros serão recuperados se o acesso for restaurado.'],
  forbidden: ['Área administrativa', 'Sua conta não tem permissão para acessar esta área.'],
};
const [heading, copy] = statusCopy[model.status] || statusCopy.forbidden;
document.querySelector('#statusHeading').textContent = heading;
document.querySelector('#statusCopy').textContent = copy;
document.querySelector('.cloud-access-symbol').hidden = model.status !== 'pending';
document.querySelector('#cloudLogout').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await requestJson('/api/auth/logout', {});
    location.replace('/');
  } catch {
    document.querySelector('#cloudFeedback').textContent = 'Não foi possível encerrar a sessão. Tente novamente.';
    button.disabled = false;
  }
});
