# LUVA Presupuestos - PRD

## Problema original (usuario)
Web app interna para LUVA (Argentina) para gestionar presupuestos. Permite cargar clientes (empresa, CUIT, dirección, teléfono), generar presupuestos con ítems, agregar descuentos (motivo + %), calcular subtotal/total, imprimir en PDF con logo LUVA, registrar estado, editar y ver historial. Login con claves locales, admin puede dar de alta nuevos usuarios. Se hosteará en servidor personal.

## Arquitectura
- Backend: FastAPI + MongoDB (motor async), JWT (bcrypt) en cookies httpOnly, SameSite=None.
- Frontend: React 19 + Tailwind + shadcn/ui + react-router + axios (withCredentials) + sonner (toasts).
- PDF: html2canvas + jsPDF (descarga directa) + window.print() como fallback.
- Numeración de presupuestos: `counters` collection (atomic `$inc` + upsert) → PRES-XXXX.
- IDs: UUID string (nunca expone `_id` de Mongo).
- Link público: `public_token` UUID por presupuesto (unique sparse index).

## Usuarios (personas)
- Admin LUVA: gestiona clientes, presupuestos y usuarios del equipo.
- Equipo LUVA: crea y consulta presupuestos, gestiona clientes; no puede crear usuarios.
- Cliente final (sin login): accede a `/p/{token}` para ver el presupuesto y aceptar/rechazar.

## Implementado (2026-04-21)
### Iteración 1 - MVP
- Auth JWT cookie-based (login, logout, me, refresh). Admin seed automático en startup.
- Gestión de clientes (CRUD con diálogo + búsqueda).
- Creación/edición de presupuestos con líneas de ítems dinámicas, descuento con motivo, subtotal y total en vivo.
- Vista previa de presupuesto (hoja A4 con logo LUVA, datos empresa, cliente, ítems, totales y notas).
- Descarga directa de PDF (jsPDF + html2canvas) con nombre `PRES-XXXX_<cliente>.pdf`.
- Impresión via window.print() con CSS `@media print`.
- Historial con filtros, búsqueda, cambio de estado inline (pendiente, aceptado, rechazado, no_realizado), edición y borrado.
- Gestión de usuarios (admin-only): alta con rol, no puede auto-eliminarse.
- Endpoint `/api/company` sirve datos LUVA reales (configurables vía `.env`).
- Accesibilidad: `DialogDescription` en diálogos.

### Iteración 2 - Crecimiento (2026-04-21)
- **Duplicar presupuesto**: `POST /api/quotes/{id}/duplicate` genera nuevo número PRES-XXXX y resetea estado. Botón en la lista.
- **Exportar CSV** del historial filtrado (BOM UTF-8 + separador `;` para Excel-es).
- **Link público de aprobación** (`/p/:token`, sin auth): el cliente ve el presupuesto online y lo acepta/rechaza con opcional nombre. El estado del presupuesto se actualiza automáticamente. Respuesta única (segundo intento devuelve 400).
- Botón **Copiar link cliente** en la vista previa.
- AuthProvider evita llamar `/auth/me` en rutas `/p/*` para no generar 401 innecesarios.

## Tests
- `backend_test.py` (9) + `test_new_features.py` (8) → 17/17 pytest verde.
- E2E Playwright verde para login, clientes CRUD, creación de presupuesto con descuento, preview (PDF, print, copiar link), duplicar, exportar CSV, link público completo (accept + banner + status reflejado en authenticated).

## Backlog P1 (próximas iteraciones)
- Envío del PDF por email al cliente (Resend) — pendiente API key.
- Validez del presupuesto configurable por presupuesto (hoy fijo en 15 días).
- Notificación al admin cuando un cliente acepta/rechaza (email/Webhook).
- Logo uploadable desde UI.
- Dashboard con métricas mensuales y tasa de aceptación.
- Moneda USD opcional + tipo de cambio.
- Rate limit / lockout en `/auth/login` (hoy sin brute force protection).
- Integración del link público en luva.ar (sitio PHP): basta con `window.location = "https://quote-manager-74.preview.emergentagent.com/p/<token>"` o un iframe.

## Datos reales de la empresa
- Nombre: LUVA
- CUIT: 20-35202356-7
- Dirección: Av. Roosevelt 5621
- Teléfono: +54 9 11 6686-1309
- Email: hablemos@luva.ar

## Credenciales de admin (seed)
- admin@luva.com.ar / Admin1234!

## Endpoints clave
### Autenticados (cookies httpOnly)
- POST /api/auth/login · /logout · GET /auth/me · POST /auth/refresh
- GET/POST/PUT/DELETE /api/clients
- GET/POST /api/quotes, GET /api/quotes/{id}, PUT /api/quotes/{id}, PATCH /api/quotes/{id}/status, DELETE /api/quotes/{id}
- POST /api/quotes/{id}/duplicate
- GET/POST/DELETE /api/users (admin only)
- GET /api/company

### Públicos (sin auth)
- GET /api/public/quotes/{token}
- POST /api/public/quotes/{token}/respond · body `{action:"accept"|"reject", responder_name?}`

### Ruta frontend pública
- `/p/:token` → página de aprobación para el cliente
