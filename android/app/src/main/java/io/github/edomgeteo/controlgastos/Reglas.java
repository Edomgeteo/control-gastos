package io.github.edomgeteo.controlgastos;

import java.net.URI;
import java.net.URISyntaxException;

/** Qué páginas y archivos acepta la aplicación. */
final class Reglas {
    static final String INICIO = "https://edomgeteo.github.io/control-gastos/";
    static final int MAXIMO_BASE64 = 20_000_000;

    private static final URI PROPIA = URI.create(INICIO);

    private Reglas() {}

    /** Solo la página publicada: mismo protocolo, dominio y carpeta. */
    static boolean esPropia(String direccion) {
        URI uri = leer(direccion);
        return uri != null
                && PROPIA.getScheme().equalsIgnoreCase(uri.getScheme())
                && PROPIA.getHost().equalsIgnoreCase(uri.getHost())
                && uri.getPort() == -1
                && uri.getRawUserInfo() == null
                && uri.normalize().getPath().startsWith(PROPIA.getPath());
    }

    /** Lo demás se abre en el navegador, y solo si es una página segura. */
    static boolean abreFuera(String direccion) {
        URI uri = leer(direccion);
        return uri != null && "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && !esPropia(direccion);
    }

    static boolean archivoValido(String nombre, String tipo, String base64) {
        if (nombre == null || tipo == null || base64 == null) return false;
        if (base64.isEmpty() || base64.length() > MAXIMO_BASE64) return false;
        return (tipo.equals("application/pdf") && nombre.matches("[a-z0-9-]{1,80}\\.pdf"))
                || (tipo.equals("application/json") && nombre.matches("[a-z0-9-]{1,80}\\.json"));
    }

    private static URI leer(String direccion) {
        if (direccion == null) return null;
        try {
            return new URI(direccion);
        } catch (URISyntaxException e) {
            return null;
        }
    }
}
