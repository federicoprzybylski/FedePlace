# FedePlace en el celular (PWA)

La app web es la misma que la de escritorio: mismos datos, mismo inicio de sesión y la misma
sincronización con Firebase. Se instala en el celular como una app (ícono propio, pantalla
completa) y abre sin conexión.

## Publicarla (una sola vez)

Usa el mismo proyecto de Firebase que ya tenés (`docs/FIREBASE.md`), con Firebase Hosting:

```
npm install -g firebase-tools
firebase login
firebase use --add        # elegí tu proyecto de Firebase
npm run build
firebase deploy --only hosting
```

Te da una dirección como `https://TU-PROYECTO.web.app`. Si preferís GitHub Pages u otro hosting
estático, subí la carpeta `dist/` (si va en una subcarpeta: `VITE_BASE=/FedePlace/ npm run build`).
Tiene que ser HTTPS (el celular no instala ni cachea la app por HTTP).

## Instalarla

- **Android (Chrome):** abrí la dirección > menú ⋮ > *Instalar app* (o *Agregar a pantalla principal*).
- **iPhone (Safari):** abrí la dirección > botón Compartir > *Agregar a pantalla de inicio*.

## Iniciar sesión y sincronizar

Igual que en escritorio: tocá el estado de la nube (abajo a la derecha) > *Iniciar sesión* con el
mismo email y contraseña. Los datos se guardan primero en el celular (sin conexión funciona todo) y
se suben/bajan con *Guardar datos*. Si los dos dispositivos tienen cambios distintos, la app te
pide elegir cuál conservar.

## En pantalla táctil

- **Mover tarjetas** (Kanban, Calendario, Ítems): mantené el dedo apretado un instante sobre la
  tarjeta; vibra y ya podés arrastrarla. Deslizar sin mantener = scroll normal.
- **Barra inferior:** se desliza hacia los costados para ver todas las pestañas.

## Nota sobre los datos

Los datos del celular y los de la PC son copias separadas hasta que sincronizás. Los datos viven en
el navegador/app instalada: si borrás los datos del sitio, se pierden los que no subiste. Guardá
a la nube antes de desinstalar o limpiar el navegador.
