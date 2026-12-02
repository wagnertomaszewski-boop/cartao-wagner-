package br.com.wagnertomaszewski.painelmandato;

import com.tom_roush.pdfbox.cos.COSArray;
import com.tom_roush.pdfbox.cos.COSDictionary;
import com.tom_roush.pdfbox.cos.COSName;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.interactive.digitalsignature.PDSignature;
import com.tom_roush.pdfbox.pdmodel.interactive.digitalsignature.SignatureOptions;
import org.bouncycastle.asn1.ASN1ObjectIdentifier;
import org.bouncycastle.asn1.DERSet;
import org.bouncycastle.asn1.cms.Attribute;
import org.bouncycastle.asn1.cms.AttributeTable;
import org.bouncycastle.asn1.cms.CMSAttributes;
import org.bouncycastle.asn1.ess.ESSCertIDv2;
import org.bouncycastle.asn1.ess.SigningCertificateV2;
import org.bouncycastle.cert.jcajce.JcaCertStore;
import org.bouncycastle.cms.CMSProcessableByteArray;
import org.bouncycastle.cms.CMSSignedDataGenerator;
import org.bouncycastle.cms.DefaultSignedAttributeTableGenerator;
import org.bouncycastle.cms.jcajce.JcaSignerInfoGeneratorBuilder;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;
import com.tom_roush.pdfbox.pdmodel.PDPageContentStream;
import com.tom_roush.pdfbox.pdmodel.common.PDRectangle;
import com.tom_roush.pdfbox.pdmodel.font.PDType1Font;
import com.tom_roush.pdfbox.pdmodel.interactive.annotation.PDAppearanceDictionary;
import com.tom_roush.pdfbox.pdmodel.interactive.annotation.PDAppearanceStream;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x500.style.BCStyle;
import org.bouncycastle.asn1.x500.style.IETFUtils;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Provider;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Hashtable;
import java.util.List;

final class AssinaturaPades {
    private AssinaturaPades() {}

    static final class Posicao {
        final int pagina;
        final float x, y, largura, altura;

        Posicao(int pagina, float x, float y, float largura, float altura) {
            this.pagina = pagina;
            this.x = x;
            this.y = y;
            this.largura = largura;
            this.altura = altura;
        }
    }

    static void assinar(File original, InputStream pfx, char[] senha, OutputStream destino, Posicao posicao) throws Exception {
        Provider cripto = new BouncyCastleProvider();
        try {
            if (posicao == null) throw new IllegalArgumentException("Escolha a posição visível da assinatura.");
            KeyStore chaves = KeyStore.getInstance("PKCS12", cripto);
            chaves.load(pfx, senha);
            List<String> identidades = new ArrayList<>();
            for (var aliases = chaves.aliases(); aliases.hasMoreElements();) {
                String alias = aliases.nextElement();
                if (chaves.isKeyEntry(alias)) identidades.add(alias);
            }
            if (identidades.size() != 1) throw new IllegalArgumentException("O certificado deve ter uma identidade de assinatura.");
            String alias = identidades.get(0);
            Certificate[] cadeia = chaves.getCertificateChain(alias);
            if (cadeia == null || cadeia.length == 0 || !(cadeia[0] instanceof X509Certificate)) {
                throw new IllegalArgumentException("Certificado de assinatura indisponível.");
            }
            X509Certificate titular = (X509Certificate) cadeia[0];
            titular.checkValidity();
            boolean[] usos = titular.getKeyUsage();
            if (usos != null && !(usos[0] || usos[1])) throw new IllegalArgumentException("Uso de assinatura indisponível.");
            PrivateKey chave = (PrivateKey) chaves.getKey(alias, senha);
            String algoritmo;
            if ("RSA".equals(chave.getAlgorithm())) algoritmo = "SHA256withRSA";
            else if ("EC".equals(chave.getAlgorithm())) algoritmo = "SHA256withECDSA";
            else throw new IllegalArgumentException("Algoritmo do certificado incompatível.");

            byte[] hashCert = MessageDigest.getInstance("SHA-256").digest(titular.getEncoded());
            ASN1ObjectIdentifier oid = new ASN1ObjectIdentifier("1.2.840.113549.1.9.16.2.47");
            Hashtable<ASN1ObjectIdentifier, Attribute> atributos = new Hashtable<>();
            atributos.put(oid, new Attribute(oid, new DERSet(new SigningCertificateV2(new ESSCertIDv2(hashCert)))));
            CMSSignedDataGenerator cms = new CMSSignedDataGenerator();
            cms.addCertificates(new JcaCertStore(Arrays.asList(cadeia)));
            var atributosPadrao = new DefaultSignedAttributeTableGenerator(new AttributeTable(atributos));
            cms.addSignerInfoGenerator(new JcaSignerInfoGeneratorBuilder(new JcaDigestCalculatorProviderBuilder()
                .setProvider(cripto).build())
                .setSignedAttributeGenerator(parametros -> atributosPadrao.getAttributes(parametros).remove(CMSAttributes.signingTime))
                .build(new JcaContentSignerBuilder(algoritmo).setProvider(cripto).build(chave), titular));

            try (PDDocument pdf = PDDocument.load(original); SignatureOptions opcoes = new SignatureOptions()) {
                if (pdf.isEncrypted() || !pdf.getSignatureDictionaries().isEmpty()) {
                    throw new IllegalArgumentException("O ensaio aceita somente PDFs sem assinatura anterior ou criptografia.");
                }
                PDSignature assinatura = new PDSignature();
                assinatura.setFilter(PDSignature.FILTER_ADOBE_PPKLITE);
                assinatura.setSubFilter(PDSignature.SUBFILTER_ETSI_CADES_DETACHED);
                var instante = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone("America/Sao_Paulo"));
                assinatura.setSignDate(instante);
                opcoes.setPage(posicao.pagina);
                opcoes.setPreferredSignatureSize(32768);
                pdf.addSignature(assinatura, opcoes);
                aplicarAparencia(pdf, assinatura, titular, instante, posicao);
                var gravacao = pdf.saveIncrementalForExternalSigning(destino);
                try (InputStream conteudo = gravacao.getContent()) {
                    gravacao.setSignature(cms.generate(new CMSProcessableByteArray(lerConteudo(conteudo)), false).getEncoded());
                }
            }
        } finally {
            Arrays.fill(senha, '\0');
        }
    }

    private static void aplicarAparencia(PDDocument pdf, PDSignature assinatura, X509Certificate titular,
                                         java.util.Calendar instante, Posicao posicao) throws Exception {
        var pagina = pdf.getPage(posicao.pagina);
        if (pagina.getRotation() != 0) throw new IllegalArgumentException("Use uma página sem rotação.");
        var recorte = pagina.getCropBox();
        float largura = recorte.getWidth() * posicao.largura;
        float altura = recorte.getHeight() * posicao.altura;
        if (largura < 100 || altura < 28) throw new IllegalArgumentException("Área insuficiente para o campo visível.");
        var campo = pdf.getSignatureFields().stream()
            .filter(f -> f.getSignature() != null && f.getSignature().getCOSObject() == assinatura.getCOSObject())
            .findFirst().orElseThrow(() -> new IllegalStateException("Campo de assinatura indisponível."));
        var widget = campo.getWidgets().get(0);
        widget.setRectangle(new PDRectangle(recorte.getLowerLeftX() + recorte.getWidth() * posicao.x,
            recorte.getLowerLeftY() + recorte.getHeight() * (1 - posicao.y - posicao.altura), largura, altura));
        widget.setPrinted(true);
        widget.setHidden(false);
        widget.setNoView(false);
        var normal = new PDAppearanceStream(pdf);
        normal.setBBox(new PDRectangle(largura, altura));
        normal.setResources(new com.tom_roush.pdfbox.pdmodel.PDResources());
        var aparencia = new PDAppearanceDictionary();
        aparencia.setNormalAppearance(normal);
        widget.setAppearance(aparencia);
        widget.getCOSObject().setNeedToBeUpdated(true);
        vincularCampoNaPagina(pdf, pagina, widget);

        var nomes = X500Name.getInstance(titular.getSubjectX500Principal().getEncoded()).getRDNs(BCStyle.CN);
        if (nomes.length == 0) throw new IllegalArgumentException("Certificado sem nome de signatário.");
        String nome = IETFUtils.valueToString(nomes[0].getFirst().getValue())
            .replaceFirst(":\\s*[0-9]{11,14}\\s*$", "").trim();
        var formato = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm:ss XXX", java.util.Locale.ROOT);
        formato.setTimeZone(instante.getTimeZone());
        String data = formato.format(instante.getTime());
        var fonte = PDType1Font.HELVETICA;
        String[] linhas = {temPoliticaIcpBrasil(titular) ? "ASSINADO DIGITALMENTE · ICP-BRASIL" : "ASSINADO DIGITALMENTE",
            nome, data};
        try (var desenho = new PDPageContentStream(pdf, normal)) {
            desenho.setStrokingColor(29, 67, 105);
            desenho.setLineWidth(0.6f);
            desenho.addRect(0.6f, 0.6f, largura - 1.2f, altura - 1.2f);
            desenho.stroke();
            desenho.setNonStrokingColor(19, 46, 74);
            for (int i = 0; i < linhas.length; i++) {
                float fontePt = Math.min(10, Math.min(altura / 5, (largura - 12) * 1000 / fonte.getStringWidth(linhas[i])));
                if (fontePt < 5.5f) throw new IllegalArgumentException("Aumente o espaço para o nome do signatário.");
                desenho.beginText();
                desenho.setFont(fonte, fontePt);
                desenho.newLineAtOffset(6, altura * (0.73f - 0.25f * i));
                desenho.showText(linhas[i]);
                desenho.endText();
            }
        }
    }

    private static void vincularCampoNaPagina(PDDocument pdf, com.tom_roush.pdfbox.pdmodel.PDPage pagina,
            com.tom_roush.pdfbox.pdmodel.interactive.annotation.PDAnnotationWidget widget) throws java.io.IOException {
        var anotacoes = pagina.getAnnotations();
        if (anotacoes.stream().noneMatch(a -> a.getCOSObject() == widget.getCOSObject())) anotacoes.add(widget);
        widget.setPage(pagina);
        COSDictionary no = pagina.getCOSObject();
        if (no.getDictionaryObject(COSName.ANNOTS) instanceof COSArray) {
            ((COSArray) no.getDictionaryObject(COSName.ANNOTS)).setNeedToBeUpdated(true);
        }
        // O writer incremental percorre a árvore do catálogo; marque todo o caminho até a página.
        var vistos = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<COSDictionary, Boolean>());
        while (no != null && vistos.add(no)) {
            no.setNeedToBeUpdated(true);
            var filhos = no.getDictionaryObject(COSName.KIDS);
            if (filhos instanceof COSArray) ((COSArray) filhos).setNeedToBeUpdated(true);
            var pai = no.getDictionaryObject(COSName.PARENT);
            no = pai instanceof COSDictionary ? (COSDictionary) pai : null;
        }
        pdf.getDocumentCatalog().getCOSObject().setNeedToBeUpdated(true);
    }

    static void conferirCampoGravado(File arquivo, Posicao posicao) throws java.io.IOException {
        try (PDDocument pdf = PDDocument.load(arquivo)) {
            var assinaturas = pdf.getSignatureFields();
            if (assinaturas.size() != 1 || assinaturas.get(0).getSignature() == null) {
                throw new java.io.IOException("Campo de assinatura indisponível no PDF final.");
            }
            var campo = assinaturas.get(0).getWidgets().get(0);
            var anotacoes = pdf.getPage(posicao.pagina).getAnnotations();
            if (anotacoes.stream().noneMatch(a -> a.getCOSObject() == campo.getCOSObject()) ||
                    campo.getRectangle() == null || campo.getRectangle().getWidth() <= 0 ||
                    campo.getRectangle().getHeight() <= 0 || campo.getNormalAppearanceStream() == null) {
                throw new java.io.IOException("Campo visível ausente da página assinada.");
            }
        }
    }

    private static boolean temPoliticaIcpBrasil(X509Certificate titular) {
        byte[] extensao = titular.getExtensionValue("2.5.29.32");
        if (extensao == null) return false;
        try {
            var bytes = org.bouncycastle.asn1.ASN1OctetString.getInstance(extensao).getOctets();
            var politicas = org.bouncycastle.asn1.x509.CertificatePolicies.getInstance(bytes);
            for (var politica : politicas.getPolicyInformation()) {
                if (politica.getPolicyIdentifier().getId().startsWith("2.16.76.1.2.")) return true;
            }
        } catch (IllegalArgumentException erro) {
            return false;
        }
        return false;
    }

    private static byte[] lerConteudo(InputStream entrada) throws java.io.IOException {
        java.io.ByteArrayOutputStream dados = new java.io.ByteArrayOutputStream();
        byte[] bloco = new byte[8192];
        for (int lidos; (lidos = entrada.read(bloco)) != -1;) {
            if (lidos > 6 * 1024 * 1024 - dados.size()) throw new java.io.IOException("Documento acima do limite.");
            dados.write(bloco, 0, lidos);
        }
        return dados.toByteArray();
    }
}
