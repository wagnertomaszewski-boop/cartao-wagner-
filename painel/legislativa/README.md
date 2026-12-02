# Intecapp IA Legislativa

Demonstração local do fluxo legislativo do Painel do Mandato. A API só reconhece a solicitação fictícia `DEMO-001`. O código de acesso é gerado a cada inicialização. A aplicação escuta exclusivamente em `127.0.0.1` e usa uma base SQLite isolada do ecossistema Mandato em Ação.

## Executar

Requer Node.js 22.13 ou superior, npm e Poppler com `pdfinfo`, `pdftotext` e `pdftoppm` disponíveis no PATH.

```sh
cd painel/legislativa
npm install
npm start
npm test
```

O servidor imprime o endereço e o código de acesso. Para manter os rascunhos entre inicializações, use `INTECAPP_DEMO_DADOS` apontando para um diretório privado. Para conferir no Chrome de um Android em desenvolvimento, inicie com `INTECAPP_DEMO_PORTA=8787` e aplique `adb reverse tcp:8787 tcp:8787` pelo USB. Abra `http://127.0.0.1:8787` no celular e informe o código exibido no computador.

No modo padrão a minuta vem de um modelo textual fixo para cada tipo. Para testar instruções livres e melhorias com IA, habilite `INTECAPP_MODELO_LOCAL` com o identificador de um modelo já instalado no Ollama local na porta 11434. Configure o Ollama para impedir o uso de modelos remotos. Use apenas conteúdo fictício. A revisão humana continua obrigatória e a geração não cadastra número oficial ou fundamentação automática.

## Fluxo

1. Abra a demanda fictícia e use **Gerar documento com IA**.
2. Escolha o tipo, revise a sugestão, confira a prévia e registre a versão aprovada. Baixe o DOCX editável.
3. Registre o envio externo à assessoria e avance para **Aguardando PDF definitivo**.
4. Importe um PDF fictício de até 5 MB e 20 páginas. Visualize todas as páginas, confira os trechos adicionados ou removidos e registre a conferência. PDFs sem camada de texto exigem conferência visual.
5. Localize o documento por tipo, data, assunto, solicitação ou número oficial informado. Cada alteração de estado aparece no histórico do documento.

O seletor de arquivos aceita PDFs que o Android disponibilize no armazenamento local. Receber um PDF diretamente pela opção Compartilhar do WhatsApp exigirá uma entrada Android específica, que pode usar a URI concedida pelo sistema para o arquivo escolhido. O envio do DOCX é manual.

## Integração com o Painel

A aplicação web existente usa `painel/index.html` para as fichas administrativas. O código da candidata com MFA e sessão Android vive em `homologacao/api-neon/producao/web` e a API privada é inicializada em `producao/api-mandato/servidor.mjs`. A demonstração não carrega essa configuração, JWTs, APIs nem bancos existentes.

Antes de disponibilizar o módulo em homologação, ligar a ficha ao endpoint autenticado do módulo, com autorização de operador e escopo por mandato. O servidor deve obter a solicitação pelo identificador canônico, aplicar a política de uso dos campos antes de enviar a minuta ao modelo e autorizar todas as operações sobre o PDF e seus derivados. O armazenamento SQLite desta demonstração é de operador único. A homologação precisa de armazenamento privado e auditoria associados à identidade do operador e a cada mandato.

O cabeçalho do Word segue a estrutura do Pedido de Providência nº 38/2026. A inclusão automática de artigos depende de confirmação do Regimento promulgado e publicado e da consolidação vigente da Lei Orgânica.

## Assinatura digital

Etapa posterior. Investigar um módulo Android usando seletor de documentos para o PDF e o A1, biblioteca PAdES com assinaturas incrementais e suporte ao padrão ICP-Brasil, e senha usada apenas durante a assinatura no aparelho. Vincular a confirmação explícita ao conteúdo exato do PDF. Validar o resultado fora do fluxo de geração de minutas, no serviço VALIDAR do ITI. A alternativa, se a implementação própria for inviável, é exportar o PDF conferido para assinatura externa compatível e importar o PDF assinado posteriormente. O estado **Assinado** depende da implementação e validação dessa etapa.

## Homologação hospedada

O Dockerfile usa Node.js e Poppler, com execução sem privilégios de administrador. A homologação tem uma ficha fictícia protegida por código próprio e sessão HTTPS. O botão na ficha abre o módulo com a solicitação de exemplo já vinculada. A página de importação inclui um PDF fictício para download. Use o código definido para a homologação, sem reutilizar o login do Painel existente.

O serviço deve usar apenas esta branch, sem copiar configurações dos serviços do Mandato. Defina `INTECAPP_HML_CODIGO` no ambiente privado e use a origem HTTPS fornecida em `RENDER_EXTERNAL_URL`. O contêiner utiliza a porta `PORT`, quando definida. A rota de saúde é `/saude`.

Em um serviço gratuito, os documentos fictícios podem desaparecer quando a instância reiniciar. O modo hospedado não conecta um modelo de IA. A candidatura ainda não recebe solicitações do Painel existente.
