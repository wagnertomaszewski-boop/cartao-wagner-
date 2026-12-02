package br.com.wagnertomaszewski.painelmandato;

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

    static void assinar(File original, InputStream pfx, char[] senha, OutputStream destino) throws Exception {
        Provider cripto = new BouncyCastleProvider();
        try {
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
                assinatura.setSignDate(java.util.Calendar.getInstance());
                opcoes.setPreferredSignatureSize(32768);
                pdf.addSignature(assinatura, opcoes);
                var gravacao = pdf.saveIncrementalForExternalSigning(destino);
                try (InputStream conteudo = gravacao.getContent()) {
                    gravacao.setSignature(cms.generate(new CMSProcessableByteArray(lerConteudo(conteudo)), false).getEncoded());
                }
            }
        } finally {
            Arrays.fill(senha, '\0');
        }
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
