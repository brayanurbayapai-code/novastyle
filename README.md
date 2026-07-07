# NovaStyle — Proyecto final con Express

Aplicación web de moda desarrollada con HTML, CSS, JavaScript, Bootstrap y un back-end en Node.js con Express.

## Funciones principales

- Catálogo responsivo para Caballero, Dama y Niños.
- Búsqueda, filtros, ordenamiento y favoritos.
- Carrito persistente en el navegador.
- Registro e inicio de sesión procesados por el servidor Express.
- Contraseñas almacenadas mediante hash `scrypt`.
- Registro de pedidos en el servidor.
- Libro de Reclamaciones con código de seguimiento.
- Suscripción al boletín mediante API.
- Alineación uniforme de imágenes, títulos, precios y botones de productos.

## Cómo ejecutar

1. Instala Node.js 18 o superior.
2. Abre una terminal dentro de esta carpeta.
3. Ejecuta:

```bash
npm install
npm start
```

4. Abre en el navegador:

```text
http://localhost:3000
```

No abras `index.html` directamente, porque las funciones de login, registro, pedidos y reclamaciones necesitan el servidor Express.

## Estructura

```text
ProyectoFinal_PW/
├── server.js
├── package.json
├── data/
│   └── db.json
├── index.html
├── pages/
│   ├── login.html
│   ├── registro.html
│   ├── carrito.html
│   └── libro-reclamaciones.html
├── css/style.css
├── js/javascript.js
├── img/
└── vendor/
```

## Almacenamiento

- Usuarios, pedidos, reclamaciones y suscripciones: `data/db.json`.
- Carrito y favoritos: `localStorage` del navegador.
- Sesiones: cookie HTTP y memoria temporal del servidor.

El Libro de Reclamaciones incluido es una implementación académica de demostración y no sustituye una validación legal para producción.
