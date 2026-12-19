# Sincronizar entre dispositivos (Firebase)

El botón **Guardar datos** (abajo a la derecha) sube una copia completa de tus datos a Firebase.
Al abrir la app en otro equipo se baja la versión más nueva. Si los dos equipos tienen cambios
distintos, la app te pide elegir cuál conservar (no los mezcla).

## Configuración (una sola vez)

1. En https://console.firebase.google.com creá un proyecto (sin Analytics alcanza).
2. **Authentication** > Comenzar > método **Correo electrónico/contraseña** > Habilitar.
3. **Authentication** > Users > **Agregar usuario**: tu email y una contraseña larga.
4. **Authentication** > Settings > User actions: desactivá **Enable create (sign-up)**,
   así nadie más puede registrarse en tu proyecto.
5. **Firestore Database** > Crear base de datos (modo producción, la región más cercana).
6. Firestore > pestaña **Reglas**: pegá el contenido de `firestore.rules` y **Publicar**.
7. Configuración del proyecto > Tus apps > agregá una app **Web** (`</>`) y copiá su configuración.
8. Copiá `.env.example` como `.env.local` y completá las 4 claves. Después reiniciá
   `npm run tauri dev` o volvé a generar el instalador (`npm run tauri build`).

Las claves de la configuración web no son secretas: lo que protege tus datos son las reglas
del paso 6 y el inicio de sesión. Nunca dejes Firestore en "modo de prueba".

## Uso

- **Primer equipo:** iniciá sesión y tocá **Guardar datos**.
- **Otros equipos:** iniciá sesión; si no tienen datos propios, bajan los de la nube solos.
- **Antes de usar la app en un equipo,** abrila una vez para que traiga lo último; **al terminar,**
  tocá **Guardar datos**. El punto parpadeante indica cambios sin subir.
- Tocá el texto de estado (al lado del botón) para ver la cuenta, traer datos a mano o cerrar sesión.
