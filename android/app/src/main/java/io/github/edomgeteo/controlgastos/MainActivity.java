package io.github.edomgeteo.controlgastos;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;

/** Muestra la aplicación publicada en su propia ventana. */
public class MainActivity extends Activity {
    private static final int GUARDAR = 1;

    private WebView web;
    private View aviso;
    private boolean fallo;
    private byte[] pendiente; // archivo que espera a que se elija dónde guardarlo

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        FrameLayout raiz = new FrameLayout(this);
        web = crearWeb();
        aviso = crearAviso();
        raiz.addView(web);
        raiz.addView(aviso);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // Deja libres la barra de estado, la de navegación y el teclado.
            raiz.setOnApplyWindowInsetsListener((vista, margenes) -> {
                Insets m = margenes.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                vista.setPadding(m.left, m.top, m.right, m.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(raiz);
        if (estado == null || web.restoreState(estado) == null) web.loadUrl(Reglas.INICIO);
    }

    @SuppressLint("SetJavaScriptEnabled") // la página es propia y no se puede salir de ella
    private WebView crearWeb() {
        WebView vista = new WebView(this);
        vista.setBackgroundColor(getColor(R.color.fondo));
        WebSettings ajustes = vista.getSettings();
        ajustes.setJavaScriptEnabled(true);
        ajustes.setDomStorageEnabled(true);
        ajustes.setAllowFileAccess(false);
        ajustes.setAllowContentAccess(false);
        ajustes.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        vista.addJavascriptInterface(new Puente(), "AppAndroid");
        vista.setWebChromeClient(new WebChromeClient());
        vista.setWebViewClient(new Cliente());
        return vista;
    }

    private View crearAviso() {
        TextView texto = new TextView(this);
        texto.setText(R.string.sin_conexion);
        texto.setTextSize(18);
        texto.setGravity(Gravity.CENTER);
        Button boton = new Button(this);
        boton.setText(R.string.reintentar);
        boton.setOnClickListener(v -> {
            fallo = false;
            web.loadUrl(Reglas.INICIO);
        });
        LinearLayout caja = new LinearLayout(this);
        caja.setOrientation(LinearLayout.VERTICAL);
        caja.setGravity(Gravity.CENTER);
        caja.setBackgroundColor(getColor(R.color.fondo));
        caja.addView(texto);
        caja.addView(boton, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        caja.setVisibility(View.GONE);
        return caja;
    }

    private void mostrarFallo() {
        fallo = true;
        aviso.setVisibility(View.VISIBLE);
    }

    private final class Cliente extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView vista, WebResourceRequest pedido) {
            String direccion = pedido.getUrl().toString();
            if (Reglas.esPropia(direccion)) return false;
            if (pedido.isForMainFrame() && Reglas.abreFuera(direccion)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, pedido.getUrl()).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException e) {
                    // No hay navegador: la página ajena simplemente no se abre.
                }
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView vista, WebResourceRequest pedido, WebResourceError error) {
            if (pedido.isForMainFrame()) mostrarFallo();
        }

        @Override
        public void onReceivedSslError(WebView vista, SslErrorHandler manejador, SslError error) {
            manejador.cancel(); // nunca se acepta una conexión que no sea segura
            if (Reglas.esPropia(error.getUrl())) mostrarFallo();
        }

        @Override
        public void onPageFinished(WebView vista, String direccion) {
            if (!fallo) aviso.setVisibility(View.GONE);
        }

        @Override
        public boolean onRenderProcessGone(WebView vista, RenderProcessGoneDetail detalle) {
            // Android cerró el visor, por ejemplo por falta de memoria: se abre de nuevo.
            finish();
            startActivity(new Intent(MainActivity.this, MainActivity.class).addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
            return true;
        }
    }

    /** Lo único que la página puede pedirle al celular: guardar un PDF o una copia. */
    private final class Puente {
        @JavascriptInterface
        public void guardar(String nombre, String tipo, String base64) {
            runOnUiThread(() -> elegirDestino(nombre, tipo, base64));
        }
    }

    private void elegirDestino(String nombre, String tipo, String base64) {
        if (!Reglas.esPropia(web.getUrl()) || !Reglas.archivoValido(nombre, tipo, base64)) {
            avisar(R.string.no_guardado);
            return;
        }
        try {
            pendiente = Base64.decode(base64, Base64.DEFAULT);
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(tipo)
                    .putExtra(Intent.EXTRA_TITLE, nombre), GUARDAR);
        } catch (IllegalArgumentException | ActivityNotFoundException e) {
            pendiente = null;
            avisar(R.string.no_guardado);
        }
    }

    @Override
    protected void onActivityResult(int codigo, int resultado, Intent datos) {
        super.onActivityResult(codigo, resultado, datos);
        if (codigo != GUARDAR) return;
        byte[] contenido = pendiente;
        pendiente = null;
        if (resultado != RESULT_OK || datos == null || datos.getData() == null) return; // se canceló
        Uri destino = datos.getData();
        if (contenido != null && escribir(destino, contenido)) {
            avisar(R.string.guardado);
            return;
        }
        try {
            DocumentsContract.deleteDocument(getContentResolver(), destino); // no deja un archivo vacío
        } catch (FileNotFoundException | RuntimeException e) {
            // Ese lugar no permite borrar; el aviso ya dice que no se guardó.
        }
        avisar(R.string.no_guardado);
    }

    private boolean escribir(Uri destino, byte[] contenido) {
        try (OutputStream salida = getContentResolver().openOutputStream(destino, "wt")) {
            if (salida == null) return false;
            salida.write(contenido);
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    private void avisar(int texto) {
        Toast.makeText(this, texto, Toast.LENGTH_LONG).show();
    }

    @Override
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle estado) {
        super.onSaveInstanceState(estado);
        web.saveState(estado);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
