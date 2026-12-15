# Publicação

Como uma mudança chega à produção. O roteiro com os comandos do servidor fica no material interno, no próprio ERP (projeto "ERP Konvex", aba Biblioteca, de gerente para cima).

## Como a produção é montada

Três containers atrás de um proxy que cuida do HTTPS: banco, API e interface. O banco só atende a rede interna. Os arquivos anexados ficam numa pasta do servidor, fora dos containers. A definição está em [deploy/docker-compose.prod.yml](../../deploy/docker-compose.prod.yml), e os segredos ficam só no servidor.

## Passos

1. **Merge.** A publicação vem sempre depois do merge na `main`, com o CI verde.
2. **Backup.** Banco e pasta de anexos, no mesmo horário. É obrigatório quando há migração.
3. **Atualizar.** Backend e frontend juntos, porque um depende do outro.
4. **Subir.** A API aplica as migrações novas antes de atender.
5. **Conferir.** Ver a migração no log, testar uma rota nova e abrir o sistema no navegador.

## Voltar atrás

- **Sem migração:** voltar os dois repositórios para a versão anterior e subir de novo.
- **Com migração:** restaurar também o backup feito no passo 2. O banco novo não serve ao código antigo.

## Cuidados permanentes

- Testar a restauração de um backup a cada três meses.
- Conferir de vez em quando os anexos sem registro no banco (script `conferirAnexos`).
- Guardar uma cópia do roteiro do servidor fora do ERP. Se o servidor cair, o ERP cai junto.
