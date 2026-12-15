# Segurança

## Relatar uma falha

Não abra issue pública: ela expõe a falha antes da correção. Use **Security → Report a vulnerability** neste repositório, que é privado, ou fale direto com a diretoria da Konvex Jr.

Conte o que acontece, como repetir e o que alguém conseguiria fazer com isso. Não teste em produção nem acesse dados de outras pessoas: use o ambiente local com dados fictícios.

## Versão atendida

Só a versão em produção, que é a `main` dos dois repositórios.

## Como o sistema se protege

- **Senhas:** guardadas com bcrypt. Só a própria pessoa cria a sua, por um link de uso único enviado por e-mail.
- **Sessão:** token de 15 minutos assinado com RS256, renovado por um token guardado só como hash. Cinco senhas erradas bloqueiam o e-mail naquela rede por 15 minutos.
- **Acesso:** conferido na API a cada requisição, pelo cargo e pela relação da pessoa com o item. A tela só esconde o que a API já nega.
- **Dados que a pessoa não pode ver:** respondem como inexistentes (404).
- **Chaves do Google:** cifradas no banco.
- **Segredos:** só em variáveis de ambiente, fora do repositório.

Detalhes em [Visão geral da arquitetura](docs/arquitetura/visao-geral.md#segurança).
