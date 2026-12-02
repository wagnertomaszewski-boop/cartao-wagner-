package br.com.wagnertomaszewski.painelmandato;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

public final class PdfCompartilhadoProvider extends ContentProvider {
    private static final String AUTORIDADE = ".legislativa";

    static Uri uri(android.content.Context contexto, File arquivo) {
        return new Uri.Builder().scheme("content").authority(contexto.getPackageName() + AUTORIDADE)
            .appendPath(arquivo.getName()).build();
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "application/pdf"; }

    private File localizar(Uri uri) {
        if (getContext() == null || uri.getPathSegments().size() != 1 ||
            !(getContext().getPackageName() + AUTORIDADE).equals(uri.getAuthority())) return null;
        String nome = uri.getLastPathSegment();
        if (nome == null || !nome.matches("(recebido|assinado)-[0-9]+\\.pdf")) return null;
        File arquivo = new File(new File(getContext().getCacheDir(), "legislativa"), nome);
        return arquivo.isFile() ? arquivo : null;
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        File arquivo = localizar(uri);
        if (arquivo == null || !"r".equals(modo)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(arquivo, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] projecao, String selecao, String[] argumentos, String ordem) {
        File arquivo = localizar(uri);
        if (arquivo == null) return null;
        if (projecao == null) projecao = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor linhas = new MatrixCursor(projecao, 1);
        Object[] valores = new Object[projecao.length];
        for (int i = 0; i < projecao.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(projecao[i])) {
                valores[i] = arquivo.getName().startsWith("assinado-") ? "documento-assinado.pdf" : "documento-recebido.pdf";
            } else if (OpenableColumns.SIZE.equals(projecao[i])) valores[i] = arquivo.length();
        }
        linhas.addRow(valores);
        return linhas;
    }

    @Override public Uri insert(Uri uri, ContentValues valores) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selecao, String[] argumentos) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues valores, String selecao, String[] argumentos) { throw new UnsupportedOperationException(); }
}
