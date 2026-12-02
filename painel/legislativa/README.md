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

## Ensaio Android • PDF compartilhado e assinatura local

A variante `debug` do Painel contém a entrada nativa `ACTION_SEND` para um PDF. O Painel do cidadão e a variante de produção não registram essa entrada. Para o teste é necessário um APK dessa variante e o servidor isolado atualizado para o mesmo commit. A variante precisa da assinatura de teste correspondente ao pacote que será instalado. Preserve o aplicativo existente e a chave de distribuição.

1. Prepare uma minuta fictícia em **Aguardando PDF definitivo**. Abra um PDF fictício no WhatsApp, escolha **Compartilhar** e toque em **Painel do Mandato**.
2. Confira a prévia nativa e toque em **Escolher documento legislativo**. Entre com o código da homologação, abra a minuta correta, toque no seletor de arquivo e aceite **Selecionar PDF**.
3. Toque em **Comparar PDF antes de importar**. Confira as diferenças e o número sugerido. Cancele ou confirme a importação. A prévia não é gravada no banco. O token de confirmação é restrito à versão da minuta e aos bytes do PDF.
4. Registre a conferência, confira o número e marque **Aguardando assinatura**. Na tela aberta pelo APK, toque em **Assinar digitalmente**, visualize todas as páginas e confirme a operação. Selecione um PFX fictício no seletor nativo e digite a senha somente no diálogo do Android.
5. Salve a cópia em uma pasta escolhida pelo Android ou abra o compartilhamento. O original permanece preservado. Use `pdfsig -nocert` sobre o PDF de teste para conferir a assinatura criptográfica; um certificado autofirmado não pertence à cadeia ICP-Brasil. Para o uso oficial, conferir as regras e o resultado no [VALIDAR do ITI](https://validar.iti.gov.br/).

A implementação é incremental, usa PDFBox-Android (Apache 2.0) e Bouncy Castle (licença permissiva, sem tarifa por operação dessas bibliotecas). O protótipo aceita um PFX com uma identidade RSA ou EC e PDFs sem criptografia e sem assinatura anterior. Senha e PFX são lidos somente pelo código nativo, em memória, sem JavaScript ou envio ao servidor. A cópia fica no cache privado até ser exportada ou compartilhada. A verificação local do vínculo se limita à integridade criptográfica e à comparação do PDF com o original conferido. A política ICP-Brasil, a revogação, o carimbo de tempo e a certificação de longo prazo não são validados pelo Painel. A homologação continua autenticada pelo código próprio, sem ligação com solicitações reais. Qualquer nova implantação exige autorização.

### Devolução à assessoria

- No Chrome, após aprovar a revisão, toque em **Preparar Word para compartilhar** e depois em **Compartilhar Word**. Escolha o WhatsApp no seletor do telefone. A opção de baixar o Word continua disponível para compartilhar o arquivo pelo gerenciador.
- Na tela nativa, depois de assinar, salve a cópia no aparelho. Reabra a solicitação em **Aguardando assinatura**, escolha o PDF salvo e toque em **Vincular cópia assinada**. Se estiver na tela aberta a partir de um compartilhamento, use **Escolher outro PDF** no seletor para evitar selecionar o PDF original.
- O Painel valida a assinatura criptográfica e compara as páginas renderizadas. O PDF recebido e a atualização assinada têm arquivos separados e permanecem vinculados ao mesmo documento. A assinatura ICP-Brasil do PDF de teste de 02/12/2026 foi validada externamente no VALIDAR do ITI. O ambiente hospedado de homologação usa armazenamento temporário e um operador de teste.
- O botão nativo **Compartilhar cópia assinada** abre o seletor Android. Para o teste, escolha uma conversa própria ou autorizada que receba apenas dados fictícios.

### Assinatura visível no APK de homologação

Na prévia nativa do PDF conferido, abra a página da identificação do vereador. Toque em uma área branca perto da identificação ou em **Sugerir área livre nesta página**. O contorno da prévia indica a posição a confirmar. A assinatura com certificado requer um campo visível. Se a página tiver rotação ou espaço insuficiente, escolha outra página.

O PDF é gravado em revisão incremental. A aparência do campo é produzida antes de calcular a assinatura PAdES e contém o nome do titular e a hora local de Brasília informada pelo aparelho. A chave A1 e sua senha seguem o mesmo processamento local já utilizado pelo app. O Painel confere a integridade, o PDF original e a área visual do campo antes de vincular a cópia. O teste local das assinaturas visíveis requer Python com PyMuPDF (`python3-fitz` no contêiner de homologação).

Valide separadamente um PDF fictício assinado na nova versão com A1 real pelo VALIDAR do ITI. O certificado autofirmado dos testes verifica integridade criptográfica local, sem vínculo com a cadeia ICP-Brasil.

Na versão 1.1.3 de homologação, **Carregar imagem da minha assinatura** salva um PNG/JPEG na área privada sem backup do aplicativo. **Usar minha assinatura salva** mostra a prévia e grava uma cópia exportável do PDF com a imagem. Essa cópia não passa pelo vínculo reservado a PDFs com assinatura criptográfica. **Assinar com certificado digital** continua emitindo PAdES visível. A marca ICP-Brasil identifica a política declarada no certificado; a conferência oficial da cadeia é feita no VALIDAR.
