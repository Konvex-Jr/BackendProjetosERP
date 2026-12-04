# Sessão 36: certificado por projeto (desenho curto)

Aprovado pelo usuário em 04/12/2026.

## Intenção
Quem participou de um projeto encerrado gera o próprio certificado (PDF), com carga horária, período e um descritivo curto das tarefas, para ser assinado pelo presidente e pelo professor orientador. A assinatura acontece fora do sistema (à mão ou gov.br) por enquanto.

## Decisões do usuário (04/12)
- Configurações ganha a aba **Certificado** com o nome do presidente e o nome do professor orientador; o PDF sai com as duas linhas de assinatura e vai para assinatura fora do sistema.
- Carga horária = **soma automática** das `horas_estimadas` das tarefas concluídas em que a pessoa era responsável. Tarefa sem horas conta 0; a tela avisa quantas ficaram sem horas.

## Abordagens
1. **API calcula, navegador imprime (escolhida).** Back monta os dados e confere quem pode; front imprime pelo navegador como o PDF dos requisitos/cronograma (`useImprimirAoMontar`). Sem dependência nova; visual Konvex Jr.
2. Back gera o PDF (Chromium ou pdfkit na imagem): peso na VPS sem ganho, o PDF não é guardado.
3. Front calcula tudo: regra de horas e de acesso ficaria no navegador.

## Desenho
- **Migração 040:** `config_certificado` (id = 1, `presidente_nome`, `orientador_nome`, vazios por padrão).
- **Configuração:** `GET/PUT /config/certificado`; ler e gravar com `config.estrutura`. Nomes aparados, até 120 caracteres.
- **Quem gera:** a própria pessoa, para projeto com status `concluido`, não geral, em que esteve na equipe (atual ou antiga). (Decisão do Claude: a gestão não gera para outros nesta sessão.)
- **Rotas:** `GET /certificados` (projetos concluídos da pessoa, para o cartão do perfil) e `GET /certificados/projetos/:codigo` (dados do certificado). 404 para projeto inexistente ou de que a pessoa não participou; 400 `PROJETO_NAO_CONCLUIDO`; 400 `CERTIFICADO_SEM_CONFIGURACAO` se faltar um dos nomes.
- **Dados:** nome da pessoa, nome e classe do projeto, período de participação (menor entrada e maior saída da pessoa, limitados ao início e ao fim do projeto; sem saída = fim do projeto), carga horária (uma casa decimal), `tarefasSemHoras`, total de tarefas concluídas e até 5 títulos (as de mais horas; empate pelo título), nomes da configuração. Tarefas na lixeira ficam fora.
- **Front:** cartão **Certificados** em Meu perfil (lista + botão "PDF"; aviso de tarefas sem horas), aba Certificado em Configurações, `components/CertificadoImpressao.jsx` (A4 paisagem, logo, texto corrido, duas linhas de assinatura com nome e "Presidente"/"Professor orientador"). Sem "·" nos textos.

## Fora
Assinatura dentro do sistema, código de verificação, certificado guardado no banco, gestão gerando para outra pessoa.

## Para quem constrói
Texto exato do certificado, layout da impressão e nomes internos.
