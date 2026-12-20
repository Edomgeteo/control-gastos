package io.github.edomgeteo.controlgastos;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ReglasTest {
    @Test
    public void aceptaSoloLaPaginaPublicada() {
        assertTrue(Reglas.esPropia(Reglas.INICIO));
        assertTrue(Reglas.esPropia(Reglas.INICIO + "#configuracion"));
        for (String ajena : new String[] {
            null, "", "no es una dirección",
            "http://edomgeteo.github.io/control-gastos/",
            "https://edomgeteo.github.io/otra-cosa/",
            "https://edomgeteo.github.io/control-gastos/../otra-cosa/",
            "https://edomgeteo.github.io.sitio-ajeno.example/control-gastos/",
            "https://edomgeteo.github.io@sitio-ajeno.example/control-gastos/",
            "https://alguien@edomgeteo.github.io/control-gastos/",
            "https://edomgeteo.github.io:8443/control-gastos/",
            "javascript:alert(1)", "file:///control-gastos/", "intent://edomgeteo.github.io/control-gastos/",
        }) assertFalse(ajena, Reglas.esPropia(ajena));
    }

    @Test
    public void soloPaginasSegurasSeAbrenFuera() {
        assertTrue(Reglas.abreFuera("https://supabase.com/"));
        for (String no : new String[] {
            null, Reglas.INICIO, "http://supabase.com/", "javascript:alert(1)", "file:///etc/hosts", "intent://x", "https:///x",
        }) assertFalse(no, Reglas.abreFuera(no));
    }

    @Test
    public void guardaSoloPdfYCopias() {
        assertTrue(Reglas.archivoValido("informe-mes-2026-12.pdf", "application/pdf", "JVBERg=="));
        assertTrue(Reglas.archivoValido("control-gastos-copia-2026-12-19.json", "application/json", "e30="));
        assertFalse(Reglas.archivoValido("programa.apk", "application/vnd.android.package-archive", "AA=="));
        assertFalse(Reglas.archivoValido("programa.apk", "application/pdf", "AA=="));
        assertFalse(Reglas.archivoValido("../informe.pdf", "application/pdf", "AA=="));
        assertFalse(Reglas.archivoValido("informe.pdf", "application/pdf", ""));
        assertFalse(Reglas.archivoValido("informe.pdf", "application/pdf", null));
        assertFalse(Reglas.archivoValido("informe.pdf", "application/pdf", "A".repeat(Reglas.MAXIMO_BASE64 + 1)));
    }
}
