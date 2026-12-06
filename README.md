# EMA — Ekiwa Music Academy · Versión B (alternativa)

Reescritura estática de la app Flask original
([TonyCabreraM/Ema-EkiwaMusicAcademy](https://github.com/TonyCabreraM/Ema-EkiwaMusicAcademy))
como SPA para **GitHub Pages + Firebase** (Authentication + Realtime Database).
**No toca el repo original ni la app de Render/Sheets: es una copia alterna,
solo para probar y decidir cuál versión usar.**

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Cascarón: navbar, banner de configuración, contenedor `#app` |
| `app.js` | Toda la app (vistas, rutas por hash, Auth, RTDB) — Firebase JS SDK v10 modular por CDN |
| `style.css` | Estilo original EMA (glassmorphism, acento rojo `#ff3b30`, fondo oscuro), con rutas relativas |
| `Logo.png`, `Background01.jpg`, `fonts/` | Recursos copiados del repo original |
| `firebase-rules.json` | Reglas de RTDB para subir a la consola |
| `README.md` | Este archivo |

## Qué hace (espejo de `app.py`)

- **Login / logout** por usuario (se acepta el usuario tal cual; por dentro
  es `usuario@ema.local`, ver abajo) y **cambio de contraseña** propio.
- **Primera vez:** `#/setup` crea la cuenta del director.
- **Director / admin:** dashboard con conteos y próximos horarios; maestros
  (crear con login, eliminar); alumnos (crear, asignar maestro, desasignar,
  eliminar); horarios (crear, eliminar); pagos del mes (pendiente / declarado /
  pagado, selector de mes); clases muestra (confirmar / rechazar / eliminar,
  agrupadas por mes); solicitudes de contraseña (aprobar / rechazar);
  usuarios administradores (crear admin/director, eliminar); diagnóstico
  (conteos por nodo, prueba de escritura).
- **Maestro:** mis alumnos, mis horarios, contadores de clases muestra,
  registrar clase muestra, historial agrupado por mes.
- **Alumno:** pago del mes (registrar pago), historial de pagos, mis maestros,
  mi horario.
- **Datos en vivo:** escucha `onValue` sobre `/ema`, como en Pendientes/ColabMuse.

## Datos en Firebase

Proyecto **nuevo e independiente** (a crear, p. ej. `ema-ekiwa-music-academy`,
Spark, RTDB en `us-central1`). Nodos bajo `/ema`, espejo de las 8 hojas de
Google Sheets: `users`, `teachers`, `students`, `teacherStudent`,
`schedules`, `passwordRequests`, `trialClasses`, `payments`. Las claves son
los id numéricos del original (como texto); `teacherStudent` usa
`<teacher_id>__<student_id>`. Campos extra propios de esta versión en `users`:
`email` (correo de Auth) y `firebaseUid`.

## Pasos para ponerla en vivo (cuando Tony lo decida)

1. Proyecto Firebase `ema-ekiwa-music-academy` creado 2026-12-06, **Authentication >
   Correo/contraseña** habilitado y **Realtime Database** en `us-central1` creada.
2. Reglas de `firebase-rules.json` publicadas en la consola (Realtime Database > Reglas) 2026-12-06.
3. App web `EMA Pages` registrada y su objeto `firebaseConfig` ya pegado en `app.js`,
   en la constante `FIREBASE_CONFIG`.
4. Abrir la página, ir a **Primera vez: crear cuenta de director** y crearla
   con un **correo real**. Inmediatamente después, **deshabilitar el registro
   (sign-up)** en la consola (Authentication > Configuración), para que nadie
   más pueda crearse una cuenta: las cuentas nuevas las crea el director
   desde Maestros / Usuarios / Alumnos.
5. Migrar los datos de Sheets a `/ema` (el script de la opción A,
   `../ema-firebase/migrate_sheets_to_firebase.py`, migra las 8 hojas a la
   misma estructura; los `password_hash` de Sheets se migran como `""`).
6. Publicar esta carpeta en GitHub Pages (repo nuevo, p. ej.
   `TonyMoronyMuse/Ema-EkiwaMusicAcademy-pages`).

## ⚠️ Contraseñas: las cuentas NO se migran, se recrean

**Las contraseñas actuales no se pueden pasar de Sheets a Firebase Auth.**
En Sheets están como hashes werkzeug (`password_hash`), que Firebase Auth no
acepta ni puede verificar. No hay forma de migrarlas: **cada usuario debe
tener una cuenta nueva** en Firebase Auth. El orden recomendado:

1. El director crea su cuenta nueva en `#/setup`.
2. El director recrea las cuentas de maestros y administradores desde la app
   (Maestros / Usuarios) con las mismas contraseñas que tenían, o con una
   temporal que cada uno cambia en "Mi cuenta".
3. Los alumnos reciben acceso desde Alumnos > "Crear acceso de alumno"
   (añadido de esta versión: en el Flask original los alumnos no tenían login).

## Diferencias honestas con el Flask original

- **Login por usuario, no por correo:** Firebase Auth exige un correo. Si al
  crear la cuenta no se anota un correo real, la app usa
  `<usuario>@ema.local` como correo interno. El login sigue pidiendo solo
  usuario y contraseña, igual que antes.
- **Recuperación de contraseña:** el director ya no puede fijar una contraseña
  temporal (eso requería el servidor). Al aprobar una solicitud, la app envía
  el correo de restablecimiento de Firebase **al correo real del usuario**.
  Si la cuenta usa `@ema.local`, no hay correo que enviar: la pantalla lo
  avisa y la solución es recrear la cuenta con un correo real.
- **Eliminar usuarios:** borrar un maestro/admin/alumno borra sus registros en
  la base, pero su cuenta de Firebase Auth **no** se puede borrar desde el
  navegador (el SDK de cliente no permite borrar cuentas ajenas): hay que
  borrarla en la consola de Firebase (Authentication). La app lo recuerda
  en cada borrado.
- **Permisos por rol en el cliente:** las reglas de RTDB piden sesión
  (`auth != null`), como en Pendientes/ColabMuse; el control de *qué rol ve
  qué* vive en la app. Un usuario autenticado técnicamente podría leer `/ema`
  con la API REST. Para endurecerlo harían falta *custom claims* o reglas por
  rol; para la academia, con pocos usuarios de confianza, es el mismo nivel
  que Pendientes/ColabMuse.
- **IDs numéricos:** se asignan como `máx + 1`, igual que en `sheets_db.py`.
  Con dos directores creando a la vez podría repetirse un id; en la práctica
  no es un problema para este uso.

## Verificación hecha (2026-12-06)

- `node --check app.js`: sintaxis OK.
- Servida localmente con `python3 -m http.server`: la página carga, muestra
  el banner de configuración pendiente y el login deshabilitado, sin errores
  de JS (el SDK de Firebase se carga por CDN; sin `FIREBASE_CONFIG` no se
  intenta ninguna conexión).
- La `apiKey` de `FIREBASE_CONFIG` es pública por diseño (va en la página, como en
  ColabMuse/Pendientes); lo que protege la base son las reglas de RTDB. No hay
  JSON de service account ni contraseñas en ningún archivo.
