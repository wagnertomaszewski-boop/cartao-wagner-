"""Confere que a aparência de uma assinatura só ocupa área branca do original."""
import sys

import fitz


def conferir(original, assinado):
    if len(original) != len(assinado):
        return False
    campos = [(pagina.number, fitz.Rect(campo.rect)) for pagina in assinado
              for campo in (pagina.widgets() or ())
              if campo.field_type == fitz.PDF_WIDGET_TYPE_SIGNATURE]
    if len(campos) != 1:
        return False
    numero, area = campos[0]
    for antes, depois in zip(original, assinado):
        if antes.rect != depois.rect or antes.rotation != depois.rotation:
            return False
        escala = 1300 / max(antes.rect.width, antes.rect.height)
        matriz = fitz.Matrix(escala, escala)
        a = antes.get_pixmap(matrix=matriz, colorspace=fitz.csRGB)
        b = depois.get_pixmap(matrix=matriz, colorspace=fitz.csRGB)
        if antes.number != numero:
            if a.samples != b.samples:
                return False
            continue
        if antes.rotation != 0 or not antes.rect.contains(area) or area.is_empty:
            return False
        if area.get_area() > antes.rect.get_area() * 0.20:
            return False
        # A margem cobre a antisserrilha nos limites do campo.
        re = (area * matriz).irect
        x0, y0 = max(0, re.x0 - 1), max(0, re.y0 - 1)
        x1, y1 = min(a.width, re.x1 + 1), min(a.height, re.y1 + 1)
        amostra_a, amostra_b = a.samples, b.samples
        mudou = False
        branco = bytes([255]) * ((x1 - x0) * 3)
        for y in range(a.height):
            inicio, fim = y * a.stride, (y + 1) * a.stride
            linha_a, linha_b = amostra_a[inicio:fim], amostra_b[inicio:fim]
            if y < y0 or y >= y1:
                if linha_a != linha_b:
                    return False
            else:
                i, j = x0 * 3, x1 * 3
                if linha_a[:i] != linha_b[:i] or linha_a[j:] != linha_b[j:] or linha_a[i:j] != branco:
                    return False
                mudou = mudou or linha_a[i:j] != linha_b[i:j]
        if not mudou:
            return False
    return True


if __name__ == '__main__':
    try:
        with fitz.open(sys.argv[1]) as original, fitz.open(sys.argv[2]) as assinado:
            sys.exit(0 if conferir(original, assinado) else 2)
    except Exception:
        sys.exit(2)
