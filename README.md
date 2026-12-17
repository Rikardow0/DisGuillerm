# Diseños Guillermo — Tienda Virtual y Panel de Inventario

Tienda boutique de marroquinería y calzado artesanal de **Diseños Guillermo** (Av. 15 Oe. #8-46, Comuna 1, Cali, Colombia), preparada para operar tanto en **GitHub Pages** como con servidor Node.js completo.

## Publicar gratis en GitHub Pages

Este repositorio ya incluye el flujo automático `.github/workflows/deploy-pages.yml` y soporte de rutas relativas para funcionar sin servidor en `https://<tu-usuario>.github.io/<tu-repositorio>/`:

1. Sube este proyecto a tu repositorio en GitHub (en la rama `main`).
2. En GitHub, entra a **Settings → Pages**.
3. En **Build and deployment → Source**, elige **GitHub Actions**.
4. Cada cambio enviado a `main` compilará y publicará la tienda automáticamente.

> En GitHub Pages la tienda, el catálogo, el carrito, el buzón de sugerencias, las cotizaciones, el enlace con Shopify y el modo administrador (acceso oculto haciendo clic 3 veces sobre el logo **DG**) funcionan de forma autónoma guardando los cambios en el navegador.

## Ejecutar con servidor completo (Node.js + Análisis IA)

Si deseas sincronizar el inventario entre varios dispositivos y activar el análisis de movimientos en vivo con Gemini, despliega el repositorio en un servicio Node.js (como Cloud Run, Render o Railway) o ejecútalo localmente:

```bash
npm install
npm run build
NODE_ENV=production npm start
```

Variables de entorno recomendadas (`.env.example`):

- `GEMINI_API_KEY`: clave para el análisis de movimientos con inteligencia artificial.
- `ADMIN_PASSCODE`: clave fija opcional para el modo administrador.
- `SHOPIFY_STORE_DOMAIN` y `SHOPIFY_STOREFRONT_TOKEN`: conexión con tu tienda Shopify.
