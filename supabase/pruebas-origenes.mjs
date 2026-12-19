// Prueba real de los orígenes, después de ejecutar origenes.sql:  node supabase/pruebas-origenes.mjs
// Solo intenta consultar, sin iniciar sesión: no lee ni cambia datos.
import https from 'node:https';
import { SUPABASE_CLAVE_PUBLICA, SUPABASE_URL } from '../public/js/configuracion-nube.js';

const CASOS = [
  ['https://edomgeteo.github.io', true],
  ['http://localhost:3000', true],
  ['http://127.0.0.1:3000', true],
  ['https://sitio-ajeno.example', false],
  ['http://edomgeteo.github.io', false], // sin cifrar
  ['https://edomgeteo.github.io.sitio-ajeno.example', false], // dominio parecido
  ['http://localhost:4000', false], // otro programa del laptop
  ['null', false], // archivos abiertos desde el disco
];

// fetch puede reemplazar la cabecera Origin; https la envía tal cual.
const consultar = (origen) => new Promise((listo, mal) => {
  https.get(`${SUPABASE_URL}/rest/v1/datos_usuario?select=version&limit=1`,
    { headers: { apikey: SUPABASE_CLAVE_PUBLICA, Origin: origen }, timeout: 15_000 }, async (r) => {
      let texto = '';
      for await (const parte of r) texto += parte;
      listo({ estado: r.statusCode, codigo: JSON.parse(texto).code });
    }).on('timeout', function cortar() { this.destroy(new Error('Supabase no respondió.')); }).on('error', mal);
});

const respuestas = await Promise.all(CASOS.map(([origen]) => consultar(origen)));
CASOS.forEach(([origen, permitido], i) => {
  const { estado, codigo } = respuestas[i];
  // Sin sesión, un origen permitido llega hasta la tabla, que niega el acceso con 42501.
  const bien = permitido ? codigo === '42501' : estado === 403 && codigo === 'origen_no_permitido';
  if (!bien) process.exitCode = 1;
  console.log(`${bien ? 'bien' : 'MAL '}  ${permitido ? 'permitido' : 'rechazado'}  ${origen}  (${estado} ${codigo})`);
});
