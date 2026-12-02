package br.com.wagnertomaszewski.painelmandato;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

public final class ReceberPdfActivity extends Activity {
    private static final String HOST = "intecapp-legislativa-hml.onrender.com";
    private static final int MAX_BYTES = 5 * 1024 * 1024;
    private final ExecutorService leitor = Executors.newSingleThreadExecutor();
    private File pendente;
    private WebView web;
    private ValueCallback<Uri[]> seletorPdf;
    private File originalAssinatura;
    private File assinado;
    private boolean assinando;
    private boolean modoImagem;
    private boolean resultadoImagem;
    private Bitmap assinaturaPropria;
    private boolean carregandoAssinatura;
    private final java.util.BitSet paginasVistas = new java.util.BitSet();
    private int pagina;
    private int total;
    private ImageView imagem;
    private TextView contador;
    private TextView orientacaoAssinatura;
    private Bitmap paginaOriginal;
    private AssinaturaPades.Posicao posicaoVisivel;

    @Override public void onCreate(Bundle estado) {
        super.onCreate(estado);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (BuildConfig.CIDADAO_HML || estado != null) { finish(); return; }
        Intent entrada = getIntent();
        if (Intent.ACTION_MAIN.equals(entrada.getAction())) {
            abrirPainel();
            return;
        }
        Uri uri = Build.VERSION.SDK_INT >= 33
            ? entrada.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
            : entrada.getParcelableExtra(Intent.EXTRA_STREAM);
        if (!Intent.ACTION_SEND.equals(entrada.getAction()) || !"application/pdf".equals(entrada.getType())
            || uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null
            || uri.getAuthority().equals(getPackageName() + ".legislativa")
            || checkUriPermission(uri, android.os.Process.myPid(), android.os.Process.myUid(),
                Intent.FLAG_GRANT_READ_URI_PERMISSION) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            falha("Selecione um único documento PDF para compartilhar.");
            return;
        }
        TextView carregando = new TextView(this);
        carregando.setText("Abrindo PDF compartilhado…");
        setContentView(carregando);
        leitor.execute(() -> {
            File arquivo = null;
            try {
                File pasta = new File(getCacheDir(), "legislativa");
                if (!pasta.isDirectory() && !pasta.mkdir()) throw new IOException();
                arquivo = File.createTempFile("recebido-", ".pdf", pasta);
                try (InputStream entradaPdf = getContentResolver().openInputStream(uri);
                     FileOutputStream saida = new FileOutputStream(arquivo)) {
                    if (entradaPdf == null) throw new IOException();
                    copiarPdf(entradaPdf, saida);
                }
                File recebido = arquivo;
                Bitmap primeira = renderizar(recebido, 0);
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) { recebido.delete(); primeira.recycle(); return; }
                    pendente = recebido;
                    mostrar(primeira);
                });
            } catch (IOException | RuntimeException erro) {
                if (arquivo != null) arquivo.delete();
                runOnUiThread(() -> falha("PDF inválido, protegido por senha ou acima do limite de 5 MB e 20 páginas."));
            }
        });
    }

    static void copiarPdf(InputStream entrada, FileOutputStream saida) throws IOException {
        byte[] assinatura = {'%', 'P', 'D', 'F', '-'};
        for (byte esperado : assinatura) {
            if (entrada.read() != esperado) throw new IOException("Cabeçalho PDF inválido");
        }
        saida.write(assinatura);
        int total = assinatura.length;
        byte[] bloco = new byte[8192];
        for (int lidos; (lidos = entrada.read(bloco)) != -1;) {
            total += lidos;
            if (total > MAX_BYTES) throw new IOException("Limite PDF");
            saida.write(bloco, 0, lidos);
        }
    }

    private Bitmap renderizar(File arquivo, int numero) throws IOException {
        try (ParcelFileDescriptor fd = ParcelFileDescriptor.open(arquivo, ParcelFileDescriptor.MODE_READ_ONLY);
             PdfRenderer render = new PdfRenderer(fd)) {
            int paginas = render.getPageCount();
            if (paginas < 1 || paginas > 20) throw new IOException();
            total = paginas;
            try (PdfRenderer.Page folha = render.openPage(numero)) {
                int largura = Math.max(1, Math.min(1200, folha.getWidth()));
                int altura = Math.max(1, Math.min(1600, (int) (largura * (double) folha.getHeight() / folha.getWidth())));
                Bitmap bitmap = Bitmap.createBitmap(largura, altura, Bitmap.Config.ARGB_8888);
                bitmap.eraseColor(android.graphics.Color.WHITE);
                folha.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                return bitmap;
            }
        }
    }

    private void mostrar(Bitmap primeira) {
        ScrollView rolagem = new ScrollView(this);
        LinearLayout coluna = new LinearLayout(this);
        coluna.setOrientation(LinearLayout.VERTICAL);
        int margem = Math.round(16 * getResources().getDisplayMetrics().density);
        coluna.setPadding(margem, margem, margem, margem);
        coluna.setFitsSystemWindows(true);
        rolagem.setFitsSystemWindows(true);
        rolagem.addView(coluna);
        contador = new TextView(this);
        coluna.addView(contador);
        imagem = new ImageView(this);
        imagem.setAdjustViewBounds(true);
        coluna.addView(imagem, new LinearLayout.LayoutParams(-1, -2));
        exibir(primeira);
        botao(coluna, "Página anterior", () -> navegar(-1));
        botao(coluna, "Próxima página", () -> navegar(1));
        if (originalAssinatura != null) {
            orientacaoAssinatura = new TextView(this);
            coluna.addView(orientacaoAssinatura);
            imagem.setContentDescription("Prévia do PDF. Toque em uma área livre para posicionar a assinatura.");
            imagem.setOnTouchListener((view, evento) -> {
                if (evento.getAction() != android.view.MotionEvent.ACTION_UP || paginaOriginal == null) return true;
                var inversa = new android.graphics.Matrix();
                if (!imagem.getImageMatrix().invert(inversa)) return true;
                float[] ponto = {evento.getX() - imagem.getPaddingLeft(), evento.getY() - imagem.getPaddingTop()};
                inversa.mapPoints(ponto);
                selecionarPosicao(ponto[0] / imagem.getDrawable().getIntrinsicWidth(),
                    ponto[1] / imagem.getDrawable().getIntrinsicHeight());
                return true;
            });
            botao(coluna, "Sugerir área livre nesta página", this::sugerirPosicao);
            desenharPosicao();
            botao(coluna, "Carregar imagem da minha assinatura", () -> {
                Intent seletor = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                startActivityForResult(seletor, 3104);
            });
            botao(coluna, "Usar minha assinatura salva", this::usarAssinaturaPropria);
            botao(coluna, "Assinar com certificado digital", () -> {
                modoImagem = false;
                desenharPosicao();
                if (posicaoVisivel == null) {
                    sugerirPosicao();
                    if (posicaoVisivel != null) {
                        aviso("Confira o retângulo azul e toque novamente em Assinar com certificado digital.");
                    }
                    return;
                }
                if (paginasVistas.cardinality() != total) {
                    android.widget.Toast.makeText(this, "Visualize todas as páginas antes de assinar.", android.widget.Toast.LENGTH_LONG).show();
                    return;
                }
                new AlertDialog.Builder(this).setTitle("Autorizar assinatura digital?")
                    .setMessage("Campo visível na página " + (posicaoVisivel.pagina + 1)
                          + ". O nome virá do certificado e a data será a do momento da assinatura.")
                    .setNegativeButton("Cancelar", null)
                    .setPositiveButton("Confirmar e escolher certificado", (d, w) -> {
                        Intent seletor = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                        startActivityForResult(seletor, 3101);
                    }).show();
            });
        } else {
            botao(coluna, "Escolher documento legislativo", this::abrirPainel);
        }
        botao(coluna, "Cancelar", this::finish);
        setContentView(rolagem);
    }

    private void botao(LinearLayout coluna, String nome, Runnable acao) {
        Button botao = new Button(this);
        botao.setText(nome);
        botao.setOnClickListener(v -> acao.run());
        coluna.addView(botao);
    }

    private void navegar(int deslocamento) {
        int alvo = pagina + deslocamento;
        if (alvo < 0 || alvo >= total) return;
        File arquivo = originalAssinatura != null ? originalAssinatura : pendente;
        leitor.execute(() -> {
            try {
                Bitmap bitmap = renderizar(arquivo, alvo);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || (web != null && originalAssinatura == null)) { bitmap.recycle(); return; }
                    pagina = alvo;
                    exibir(bitmap);
                });
            } catch (IOException | RuntimeException erro) { runOnUiThread(() -> falha("Não foi possível abrir a página.")); }
        });
    }

    private void exibir(Bitmap bitmap) {
        paginasVistas.set(pagina);
        contador.setText("Página " + (pagina + 1) + " de " + total);
        paginaOriginal = bitmap;
        desenharPosicao();
    }

    private void selecionarPosicao(float centroX, float centroY) {
        if (centroX < 0 || centroX > 1 || centroY < 0 || centroY > 1) return;
        var posicao = candidata(centroX, centroY);
        if (!areaLivre(posicao)) {
            aviso("Essa área tem conteúdo. Toque em outro espaço livre.");
            return;
        }
        posicaoVisivel = posicao;
        desenharPosicao();
    }

    private AssinaturaPades.Posicao candidata(float centroX, float centroY) {
        float largura = 0.56f;
        float altura = Math.max(0.065f, 0.105f * paginaOriginal.getWidth() / paginaOriginal.getHeight());
        return new AssinaturaPades.Posicao(pagina,
            Math.max(0.02f, Math.min(0.98f - largura, centroX - largura / 2)),
            Math.max(0.02f, Math.min(0.98f - altura, centroY - altura / 2)), largura, altura);
    }

    private boolean areaLivre(AssinaturaPades.Posicao posicao) {
        int largura = paginaOriginal.getWidth(), altura = paginaOriginal.getHeight();
        if (posicao.x < 0 || posicao.y < 0 || posicao.x + posicao.largura > 1 || posicao.y + posicao.altura > 1) return false;
        int x0 = Math.max(0, (int) (posicao.x * largura) - 2), y0 = Math.max(0, (int) (posicao.y * altura) - 2);
        int x1 = Math.min(largura, (int) Math.ceil((posicao.x + posicao.largura) * largura) + 2);
        int y1 = Math.min(altura, (int) Math.ceil((posicao.y + posicao.altura) * altura) + 2);
        int[] linha = new int[x1 - x0];
        for (int y = y0; y < y1; y++) {
            paginaOriginal.getPixels(linha, 0, linha.length, x0, y, linha.length, 1);
            for (int cor : linha) if ((cor & 0xffffff) != 0xffffff) return false;
        }
        return true;
    }

    private void sugerirPosicao() {
        for (float y = 0.78f; y <= 0.95f; y += 0.035f) {
            for (float x : new float[]{0.66f, 0.50f, 0.33f}) {
                var posicao = candidata(x, y);
                if (areaLivre(posicao)) {
                    posicaoVisivel = posicao;
                    desenharPosicao();
                    return;
                }
            }
        }
        aviso("Não há espaço livre suficiente nessa região da página. Toque em outra área livre ou escolha outra página.");
    }

    private void desenharPosicao() {
        var posicao = posicaoVisivel;
        if (orientacaoAssinatura != null) orientacaoAssinatura.setText(posicao == null
            ? "Escolha uma área livre para mostrar a assinatura no PDF."
            : "Campo visível na página " + (posicao.pagina + 1) + ". Confira a posição antes de assinar.");
        if (posicao == null || posicao.pagina != pagina) {
            imagem.setImageBitmap(paginaOriginal);
            return;
        }
        Bitmap previa = paginaOriginal.copy(Bitmap.Config.ARGB_8888, true);
        var desenho = new android.graphics.Canvas(previa);
        var tinta = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        tinta.setColor(android.graphics.Color.rgb(29, 67, 105));
        tinta.setStyle(android.graphics.Paint.Style.STROKE);
        tinta.setStrokeWidth(1);
        float x = posicao.x * previa.getWidth(), y = posicao.y * previa.getHeight();
        float largura = posicao.largura * previa.getWidth(), altura = posicao.altura * previa.getHeight();
        desenho.drawRect(x, y, x + largura, y + altura, tinta);
        tinta.setStyle(android.graphics.Paint.Style.FILL);
        tinta.setTextSize(Math.min(altura / 5, largura / 28));
        if (modoImagem && assinaturaPropria != null) {
            float escala = Math.min((largura - 10) / assinaturaPropria.getWidth(),
                (altura - 6) / assinaturaPropria.getHeight());
            float w = assinaturaPropria.getWidth() * escala, h = assinaturaPropria.getHeight() * escala;
            var area = new android.graphics.RectF(x + (largura - w) / 2, y + (altura - h) / 2,
                x + (largura + w) / 2, y + (altura + h) / 2);
            desenho.drawBitmap(assinaturaPropria, null, area, new android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG));
            imagem.setImageBitmap(previa);
            return;
        }
        desenho.drawText("ASSINADO DIGITALMENTE", x + 5, y + altura * 0.27f, tinta);
        desenho.drawText("Nome do titular do certificado", x + 5, y + altura * 0.52f, tinta);
        desenho.drawText("Data e hora da assinatura", x + 5, y + altura * 0.77f, tinta);
        imagem.setImageBitmap(previa);
    }

    private static boolean origem(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority());
    }

    private void abrirPainel() {
        if (web != null) return;
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setUserAgentString(web.getSettings().getUserAgentString() + " MandatoLegislativaAndroid/1");
        web.getSettings().setAllowFileAccess(false);
        // Necessário apenas para a URI devolvida pelo seletor privado do WebView.
        web.getSettings().setAllowContentAccess(true);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!origem(uri)) return true;
                if (req.isForMainFrame() && req.hasGesture() && uri.getQuery() == null
                        && uri.getPath() != null && uri.getPath().matches("/api/documentos/[a-f0-9-]{36}/pdf-para-assinar")) {
                    receberParaAssinar(uri);
                    return true;
                }
                return false;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> retorno, FileChooserParams params) {
                if (!origem(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) {
                    retorno.onReceiveValue(null);
                    return true;
                }
                if (pendente == null) {
                    abrirSeletorPdf(retorno);
                    return true;
                }
                new AlertDialog.Builder(ReceberPdfActivity.this)
                    .setTitle("Selecionar PDF compartilhado")
                    .setMessage("Usar o PDF que você acabou de visualizar neste documento de homologação?")
                    .setPositiveButton("Selecionar PDF", (d, w) ->
                        retorno.onReceiveValue(new Uri[]{PdfCompartilhadoProvider.uri(ReceberPdfActivity.this, pendente)}))
                    .setNeutralButton("Escolher outro PDF", (d, w) -> abrirSeletorPdf(retorno))
                    .setNegativeButton("Cancelar", (d, w) -> retorno.onReceiveValue(null))
                    .setOnCancelListener(d -> retorno.onReceiveValue(null)).show();
                return true;
            }
        });
        web.setFitsSystemWindows(true);
        setContentView(web);
        web.loadUrl("https://" + HOST + "/painel/");
    }

    private void receberParaAssinar(Uri uri) {
        if (carregandoAssinatura || originalAssinatura != null) return;
        carregandoAssinatura = true;
        String cookie = android.webkit.CookieManager.getInstance().getCookie(uri.toString());
        leitor.execute(() -> {
            File arquivo = null;
            javax.net.ssl.HttpsURLConnection conexao = null;
            try {
                conexao = (javax.net.ssl.HttpsURLConnection) new java.net.URL(uri.toString()).openConnection();
                conexao.setInstanceFollowRedirects(false);
                conexao.setConnectTimeout(10000);
                conexao.setReadTimeout(15000);
                if (cookie != null) conexao.setRequestProperty("Cookie", cookie);
                if (conexao.getResponseCode() != 200 || !"application/pdf".equals(conexao.getContentType())) throw new IOException();
                File pasta = new File(getCacheDir(), "legislativa");
                if (!pasta.isDirectory() && !pasta.mkdir()) throw new IOException();
                arquivo = File.createTempFile("conferido-", ".pdf", pasta);
                try (InputStream entrada = conexao.getInputStream(); FileOutputStream saida = new FileOutputStream(arquivo)) {
                    copiarPdf(entrada, saida);
                }
                Bitmap primeira = renderizar(arquivo, 0);
                File pronto = arquivo;
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) { pronto.delete(); primeira.recycle(); return; }
                    originalAssinatura = pronto;
                    pagina = 0;
                    paginasVistas.clear();
                    mostrar(primeira);
                });
            } catch (IOException | RuntimeException erro) {
                if (arquivo != null) arquivo.delete();
                runOnUiThread(() -> falha("Não foi possível abrir o PDF conferido. Entre na homologação novamente."));
            } finally {
                if (conexao != null) conexao.disconnect();
                runOnUiThread(() -> carregandoAssinatura = false);
            }
        });
    }

    private void abrirSeletorPdf(ValueCallback<Uri[]> retorno) {
        if (seletorPdf != null) seletorPdf.onReceiveValue(null);
        seletorPdf = retorno;
        try {
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/pdf"), 3103);
        } catch (android.content.ActivityNotFoundException falha) {
            seletorPdf = null;
            retorno.onReceiveValue(null);
        }
    }

    @Override public void onActivityResult(int pedido, int resultado, Intent dados) {
        super.onActivityResult(pedido, resultado, dados);
        if (pedido == 3103) {
            if (seletorPdf != null) {
                Uri selecionado = resultado == RESULT_OK && dados != null ? dados.getData() : null;
                seletorPdf.onReceiveValue(selecionado != null && "content".equals(selecionado.getScheme())
                    ? new Uri[]{selecionado} : null);
                seletorPdf = null;
            }
            return;
        }
        if (resultado != RESULT_OK || dados == null || dados.getData() == null) return;
        Uri uri = dados.getData();
        if (!"content".equals(uri.getScheme())) return;
        if (pedido == 3104 && originalAssinatura != null) carregarAssinaturaPropria(uri);
        if (pedido == 3101 && originalAssinatura != null && !assinando) {
            android.widget.EditText senha = new android.widget.EditText(this);
            senha.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
            if (Build.VERSION.SDK_INT >= 26) {
                senha.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            }
            senha.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
            new AlertDialog.Builder(this).setTitle("Senha do certificado · uso local")
                .setView(senha).setNegativeButton("Cancelar", (d, w) -> senha.getText().clear())
                .setPositiveButton("Assinar agora", (d, w) -> {
                    char[] caracteres = new char[senha.length()];
                    senha.getText().getChars(0, senha.length(), caracteres, 0);
                    senha.getText().clear();
                    assinar(uri, caracteres);
                }).setOnCancelListener(d -> senha.getText().clear()).show();
        }
        if (pedido == 3102 && assinado != null) {
            File fonte = assinado;
            leitor.execute(() -> {
                try (java.io.OutputStream destino = getContentResolver().openOutputStream(uri, "w");
                     InputStream entrada = new java.io.FileInputStream(fonte)) {
                    if (destino == null) throw new IOException();
                    byte[] bloco = new byte[8192];
                    for (int n; (n = entrada.read(bloco)) != -1;) destino.write(bloco, 0, n);
                    runOnUiThread(() -> aviso("Cópia assinada exportada."));
                } catch (IOException | RuntimeException e) {
                    runOnUiThread(() -> aviso("Não foi possível exportar a cópia assinada."));
                }
            });
        }
    }

    private void assinar(Uri certificado, char[] senha) {
        assinando = true;
        File original = originalAssinatura;
        AssinaturaPades.Posicao posicao = posicaoVisivel;
        leitor.execute(() -> {
            File copia = null;
            try (InputStream origem = getContentResolver().openInputStream(certificado)) {
                if (origem == null) throw new IOException();
                byte[] bytes = new byte[1024 * 1024];
                try {
                    int total = 0;
                    while (total < bytes.length) {
                        int n = origem.read(bytes, total, bytes.length - total);
                        if (n < 0) break;
                        total += n;
                    }
                    if (total == bytes.length && origem.read() != -1) throw new IOException();
                    copia = File.createTempFile("assinado-", ".pdf", original.getParentFile());
                    com.tom_roush.pdfbox.android.PDFBoxResourceLoader.init(getApplicationContext());
                    try (FileOutputStream saida = new FileOutputStream(copia)) {
                        AssinaturaPades.assinar(original, new java.io.ByteArrayInputStream(bytes, 0, total), senha, saida, posicao);
                    }
                    AssinaturaPades.conferirCampoGravado(copia, posicao);
                } finally { java.util.Arrays.fill(bytes, (byte) 0); }
                File pronto = copia;
                runOnUiThread(() -> {
                    assinando = false;
                    if (isDestroyed() || isFinishing()) { pronto.delete(); return; }
                    if (assinado != null) assinado.delete();
                    assinado = pronto;
                    resultadoImagem = false;
                    mostrarAssinado();
                });
            } catch (Exception e) {
                if (copia != null) copia.delete();
                runOnUiThread(() -> {
                    assinando = false;
                    aviso("Falha ao assinar. Confira o certificado, a senha e o espaço do campo visível.");
                });
            } finally { java.util.Arrays.fill(senha, '\0'); }
        });
    }

    private android.util.AtomicFile assinaturaSalva() {
        return new android.util.AtomicFile(new File(getNoBackupFilesDir(), "assinatura-personalizada.png"));
    }

    private void carregarAssinaturaPropria(Uri uri) {
        leitor.execute(() -> {
            try (InputStream entrada = getContentResolver().openInputStream(uri)) {
                if (entrada == null) throw new IOException();
                var dados = new java.io.ByteArrayOutputStream();
                byte[] bloco = new byte[8192];
                for (int n; (n = entrada.read(bloco)) != -1;) {
                    if (n > 3 * 1024 * 1024 - dados.size()) throw new IOException();
                    dados.write(bloco, 0, n);
                }
                byte[] bytes = dados.toByteArray();
                var opcoes = new android.graphics.BitmapFactory.Options();
                opcoes.inJustDecodeBounds = true;
                android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opcoes);
                if (opcoes.outWidth < 1 || opcoes.outHeight < 1 || opcoes.outWidth > 4096 || opcoes.outHeight > 4096 ||
                    !("image/png".equals(opcoes.outMimeType) || "image/jpeg".equals(opcoes.outMimeType))) throw new IOException();
                opcoes.inJustDecodeBounds = false;
                opcoes.inSampleSize = Math.max(opcoes.outWidth, opcoes.outHeight) > 2048 ? 4 : 2;
                Bitmap bitmap = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opcoes);
                if (bitmap == null) throw new IOException();
                var arquivo = assinaturaSalva();
                var saida = arquivo.startWrite();
                try {
                    if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, saida)) throw new IOException();
                    arquivo.finishWrite(saida);
                } catch (IOException | RuntimeException erro) {
                    arquivo.failWrite(saida);
                    throw erro;
                }
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    assinaturaPropria = bitmap;
                    modoImagem = true;
                    if (posicaoVisivel == null) sugerirPosicao();
                    else desenharPosicao();
                    aviso("Imagem salva neste aparelho. Confira a posição e toque em Usar minha assinatura salva.");
                });
            } catch (IOException | RuntimeException erro) {
                runOnUiThread(() -> aviso("Selecione uma imagem PNG ou JPEG válida de até 3 MB e 4096 px por lado."));
            }
        });
    }

    private void usarAssinaturaPropria() {
        if (assinaturaPropria == null) {
            try (InputStream arquivo = assinaturaSalva().openRead()) {
                assinaturaPropria = android.graphics.BitmapFactory.decodeStream(arquivo);
            } catch (IOException erro) {
                aviso("Carregue primeiro a imagem da sua assinatura.");
                return;
            }
        }
        if (assinaturaPropria == null) {
            aviso("Carregue novamente a imagem da sua assinatura.");
            return;
        }
        boolean primeiraPrevia = !modoImagem;
        modoImagem = true;
        if (posicaoVisivel == null) {
            sugerirPosicao();
            return;
        }
        desenharPosicao();
        if (primeiraPrevia) {
            aviso("Confira a posição da imagem e toque novamente em Usar minha assinatura salva.");
            return;
        }
        if (paginasVistas.cardinality() != total) {
            aviso("Visualize todas as páginas antes de confirmar.");
            return;
        }
        new AlertDialog.Builder(this).setTitle("Aplicar assinatura personalizada?")
            .setMessage("A imagem será inserida na página " + (posicaoVisivel.pagina + 1)
                + ". A cópia ficará sem assinatura digital por certificado.")
            .setNegativeButton("Cancelar", null)
            .setPositiveButton("Aplicar imagem", (d, w) -> aplicarAssinaturaPropria()).show();
    }

    private void aplicarAssinaturaPropria() {
        if (assinando || posicaoVisivel == null || assinaturaPropria == null) return;
        assinando = true;
        File original = originalAssinatura;
        var posicao = posicaoVisivel;
        Bitmap bitmap = assinaturaPropria;
        leitor.execute(() -> {
            File copia = null;
            try {
                com.tom_roush.pdfbox.android.PDFBoxResourceLoader.init(getApplicationContext());
                copia = File.createTempFile("assinado-", ".pdf", original.getParentFile());
                try (var pdf = com.tom_roush.pdfbox.pdmodel.PDDocument.load(original)) {
                    if (pdf.isEncrypted() || !pdf.getSignatureDictionaries().isEmpty()) throw new IOException();
                    var paginaPdf = pdf.getPage(posicao.pagina);
                    if (paginaPdf.getRotation() != 0) throw new IOException();
                    var recorte = paginaPdf.getCropBox();
                    float largura = recorte.getWidth() * posicao.largura, altura = recorte.getHeight() * posicao.altura;
                    float escala = Math.min((largura - 10) / bitmap.getWidth(), (altura - 6) / bitmap.getHeight());
                    if (escala <= 0) throw new IOException();
                    float w = bitmap.getWidth() * escala, h = bitmap.getHeight() * escala;
                    float x = recorte.getLowerLeftX() + recorte.getWidth() * posicao.x + (largura - w) / 2;
                    float y = recorte.getLowerLeftY() + recorte.getHeight() * (1 - posicao.y - posicao.altura) + (altura - h) / 2;
                    var imagemPdf = com.tom_roush.pdfbox.pdmodel.graphics.image.LosslessFactory.createFromImage(pdf, bitmap);
                    try (var quadro = new com.tom_roush.pdfbox.pdmodel.PDPageContentStream(pdf, paginaPdf,
                        com.tom_roush.pdfbox.pdmodel.PDPageContentStream.AppendMode.APPEND, true, true)) {
                        quadro.drawImage(imagemPdf, x, y, w, h);
                    }
                    pdf.save(copia);
                }
                File pronto = copia;
                runOnUiThread(() -> {
                    assinando = false;
                    if (isDestroyed() || isFinishing()) { pronto.delete(); return; }
                    if (assinado != null) assinado.delete();
                    assinado = pronto;
                    resultadoImagem = true;
                    mostrarAssinado();
                });
            } catch (IOException | RuntimeException erro) {
                if (copia != null) copia.delete();
                runOnUiThread(() -> { assinando = false; aviso("Não foi possível aplicar a imagem. Tente uma página sem rotação."); });
            }
        });
    }

    private void mostrarAssinado() {
        LinearLayout coluna = new LinearLayout(this);
        coluna.setOrientation(LinearLayout.VERTICAL);
        coluna.setFitsSystemWindows(true);
        TextView texto = new TextView(this);
        texto.setText(resultadoImagem ? "Cópia com a sua imagem. Sem assinatura digital por certificado."
            : "Cópia assinada no dispositivo. Verifique a cadeia ICP-Brasil no VALIDAR do ITI (validar.iti.gov.br).");
        coluna.addView(texto);
        botao(coluna, "Salvar cópia", () -> {
            Intent criar = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/pdf").putExtra(Intent.EXTRA_TITLE, resultadoImagem ? "documento-assinatura-personalizada.pdf" : "documento-assinado.pdf");
            startActivityForResult(criar, 3102);
        });
        botao(coluna, "Compartilhar cópia", () -> {
            Uri arquivo = PdfCompartilhadoProvider.uri(this, assinado);
            Intent compartilhar = new Intent(Intent.ACTION_SEND).setType("application/pdf")
                .putExtra(Intent.EXTRA_STREAM, arquivo).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            compartilhar.setClipData(android.content.ClipData.newRawUri("PDF assinado", arquivo));
            startActivity(Intent.createChooser(compartilhar, "Compartilhar PDF"));
        });
        botao(coluna, "Fechar", this::finish);
        setContentView(coluna);
    }

    private void aviso(String mensagem) {
        if (!isDestroyed() && !isFinishing()) android.widget.Toast.makeText(this, mensagem, android.widget.Toast.LENGTH_LONG).show();
    }

    private void falha(String mensagem) {
        if (!isFinishing() && !isDestroyed()) {
            new AlertDialog.Builder(this).setMessage(mensagem)
                .setPositiveButton("Fechar", (d, w) -> finish()).setOnCancelListener(d -> finish()).show();
        }
    }

    @Override protected void onDestroy() {
        leitor.shutdownNow();
        if (web != null) {
            setContentView(new LinearLayout(this));
            web.destroy();
        }
        if (pendente != null) pendente.delete();
        if (originalAssinatura != null) originalAssinatura.delete();
        if (assinado != null) assinado.delete();
        super.onDestroy();
    }
}
